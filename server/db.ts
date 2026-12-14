import { Database } from "bun:sqlite"
import { mkdirSync } from "node:fs"
import type { ServerSpec, User } from "../shared/types.ts"

const file = process.env.DB_FILE ?? "data/blockhost.sqlite"
if (file !== ":memory:") mkdirSync(new URL("../data", import.meta.url), { recursive: true })

export const db = new Database(file, { create: true, strict: true })
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'user'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS servers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES users(id),
    name TEXT NOT NULL UNIQUE,
    spec TEXT NOT NULL,
    vmid INTEGER,
    state TEXT NOT NULL DEFAULT 'installing' CHECK (state IN ('installing', 'ready', 'error')),
    error TEXT
  );
`)

// An install cannot survive a restart of the panel.
db.exec(`UPDATE servers SET state = 'error', error = 'The panel restarted during the install. Delete this server and create it again.' WHERE state = 'installing'`)

export interface ServerRow {
  id: number
  ownerId: number
  owner: string
  spec: ServerSpec
  vmid: number | null
  state: "installing" | "ready" | "error"
  error: string | null
}

type RawRow = Omit<ServerRow, "spec"> & { spec: string }
const parse = (row: RawRow): ServerRow => ({ ...row, spec: JSON.parse(row.spec) })
const SELECT = `SELECT s.id, s.owner_id AS ownerId, u.username AS owner, s.spec, s.vmid, s.state, s.error
  FROM servers s JOIN users u ON u.id = s.owner_id`

export const servers = {
  all: () => db.query<RawRow, []>(`${SELECT} ORDER BY s.id`).all().map(parse),
  get(id: number) {
    const row = db.query<RawRow, [number]>(`${SELECT} WHERE s.id = ?`).get(id)
    return row ? parse(row) : null
  },
  create(ownerId: number, spec: ServerSpec) {
    const result = db
      .query("INSERT INTO servers (owner_id, name, spec) VALUES (?, ?, ?)")
      .run(ownerId, spec.name, JSON.stringify(spec))
    return Number(result.lastInsertRowid)
  },
  setVmid: (id: number, vmid: number) => db.query("UPDATE servers SET vmid = ? WHERE id = ?").run(vmid, id),
  setState: (id: number, state: ServerRow["state"], error: string | null = null) =>
    db.query("UPDATE servers SET state = ?, error = ? WHERE id = ?").run(state, error, id),
  remove: (id: number) => db.query("DELETE FROM servers WHERE id = ?").run(id),
  countFor: (ownerId: number) =>
    db.query<{ n: number }, [number]>("SELECT count(*) AS n FROM servers WHERE owner_id = ?").get(ownerId)!.n,
}

export const users = {
  all: () => db.query<User, []>("SELECT id, username, role FROM users ORDER BY id").all(),
  count: () => db.query<{ n: number }, []>("SELECT count(*) AS n FROM users").get()!.n,
  withHash: (username: string) =>
    db
      .query<User & { hash: string }, [string]>(
        "SELECT id, username, role, password_hash AS hash FROM users WHERE username = ?",
      )
      .get(username),
  create: (username: string, hash: string, role: User["role"]) =>
    Number(
      db.query("INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)").run(username, hash, role)
        .lastInsertRowid,
    ),
  remove: (id: number) => db.query("DELETE FROM users WHERE id = ?").run(id),
}

import type { GameServer, ServerList, ServerSpec, User, Whitelist } from "../shared/types.ts"
import { DIFFICULTIES, GAMEMODES, LIMITS, PLAYER_NAME, SERVER_NAME, SOFTWARE } from "../shared/types.ts"
import { type ServerRow, servers } from "./db.ts"
import { createDemoHost } from "./demo.ts"
import type { Live } from "./host.ts"
import { HttpError } from "./http.ts"
import { createProxmoxHost } from "./proxmox.ts"
import { listVersions } from "./versions.ts"

type Listener = (line: string) => void

const mode = process.env.HOST_MODE ?? "demo"
if (mode !== "demo" && mode !== "proxmox") throw new Error(`HOST_MODE must be "demo" or "proxmox", not "${mode}".`)
export const host = mode === "proxmox" ? await createProxmoxHost() : createDemoHost()

const MAX_PER_USER = Number(process.env.MAX_SERVERS_PER_USER ?? 3)
const POLL_MS = 5000

let live = new Map<number, Live>()
let hostRam: ServerList["hostRam"] = null
let hostError: string | null = null

async function refresh() {
  const vmids = servers.all().flatMap((s) => s.vmid ?? [])
  try {
    const snapshot = await host.snapshot(vmids)
    live = snapshot.containers
    hostRam = snapshot.ram
    hostError = null
  } catch (error) {
    if (!hostError) console.error("Cannot reach the host:", error)
    live = new Map()
    hostRam = null
    hostError = "Proxmox is not reachable, so live data is missing."
  }
}

export async function pollForever() {
  while (true) {
    await refresh()
    await Bun.sleep(POLL_MS)
  }
}

function present(row: ServerRow): GameServer {
  const now = row.vmid === null ? undefined : live.get(row.vmid)
  const status = row.state !== "ready" ? row.state : !now ? "unknown" : now.running ? "running" : "stopped"
  return {
    ...row.spec,
    id: row.id,
    owner: row.owner,
    status,
    error: row.error,
    ip: now?.ip ?? null,
    uptime: now?.uptime ?? 0,
    cpuUsed: now?.cpuUsed ?? 0,
    ramUsed: now?.ramUsed ?? 0,
    diskUsed: now?.diskUsed ?? 0,
    players: now?.players ?? null,
  }
}

export function listFor(user: User): ServerList {
  const rows = servers.all().filter((row) => user.role === "admin" || row.ownerId === user.id)
  return { servers: rows.map(present), hostRam, hostError }
}

/** Finds a server the user may see. Others' servers look the same as missing ones. */
export function getFor(user: User, id: number): ServerRow {
  const row = servers.get(id)
  if (!row || (user.role !== "admin" && row.ownerId !== user.id)) throw new HttpError(404, "Server not found.")
  return row
}

function oneOf<T extends string>(options: readonly T[], value: unknown, label: string): T {
  if (!options.includes(value as T)) throw new HttpError(400, `Pick a valid ${label}.`)
  return value as T
}

function within({ min, max }: { min: number; max: number }, value: unknown, label: string): number {
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max)
    throw new HttpError(400, `${label} must be a whole number from ${min} to ${max}.`)
  return value as number
}

export async function parseSpec(body: Record<string, unknown>): Promise<ServerSpec> {
  if (typeof body.name !== "string" || !SERVER_NAME.test(body.name))
    throw new HttpError(400, "Server names are 2 to 32 lowercase letters, numbers and dashes.")
  const spec: ServerSpec = {
    name: body.name,
    software: oneOf(SOFTWARE, body.software, "server software"),
    version: String(body.version),
    maxPlayers: within(LIMITS.maxPlayers, body.maxPlayers, "Max players"),
    gamemode: oneOf(GAMEMODES, body.gamemode, "gamemode"),
    difficulty: oneOf(DIFFICULTIES, body.difficulty, "difficulty"),
    cpu: within(LIMITS.cpu, body.cpu, "CPU cores"),
    ramGb: within(LIMITS.ramGb, body.ramGb, "RAM"),
    diskGb: within(LIMITS.diskGb, body.diskGb, "Disk"),
  }
  if (!(await listVersions(spec.software)).includes(spec.version))
    throw new HttpError(400, "That Minecraft version is not available for this server software.")
  return spec
}

const installLogs = new Map<number, { lines: string[]; listeners: Set<Listener> }>()

export function create(user: User, spec: ServerSpec) {
  if (user.role !== "admin" && servers.countFor(user.id) >= MAX_PER_USER)
    throw new HttpError(403, `You can have ${MAX_PER_USER} servers. Delete one to make room.`)
  if (servers.all().some((s) => s.spec.name === spec.name)) throw new HttpError(409, "That server name is taken.")
  const id = servers.create(user.id, spec)
  void install(servers.get(id)!)
  return id
}

async function install(row: ServerRow) {
  const output = { lines: [] as string[], listeners: new Set<Listener>() }
  installLogs.set(row.id, output)
  const log = (text: string) => {
    if (!text.trim()) return
    const line = `[${new Date().toTimeString().slice(0, 8)}] ${text}`
    output.lines = [...output.lines.slice(-499), line]
    for (const listener of output.listeners) listener(line)
  }
  try {
    await host.provision(row, log, (vmid) => servers.setVmid(row.id, vmid))
    await refresh()
    servers.setState(row.id, "ready")
    installLogs.delete(row.id)
  } catch (error) {
    console.error(`Install of ${row.spec.name} failed:`, error)
    const message = error instanceof Error ? error.message : String(error)
    log(`ERROR: ${message}`)
    servers.setState(row.id, "error", message)
  }
}

const busy = new Set<number>()

/** Keeps two power or delete requests for one server from overlapping. */
async function exclusively(id: number, work: () => Promise<void>) {
  if (busy.has(id)) throw new HttpError(409, "This server is already changing state.")
  busy.add(id)
  try {
    await work()
    await refresh()
  } finally {
    busy.delete(id)
  }
}

function readyVmid(row: ServerRow) {
  if (row.state !== "ready" || row.vmid === null) throw new HttpError(409, "This server is not installed.")
  return row.vmid
}

export function power(row: ServerRow, action: unknown) {
  const vmid = readyVmid(row)
  const valid = oneOf(["start", "stop", "restart"] as const, action, "action")
  return exclusively(row.id, () => host.power(vmid, valid))
}

export function remove(row: ServerRow) {
  if (row.state === "installing") throw new HttpError(409, "Wait for the install to finish first.")
  return exclusively(row.id, async () => {
    if (row.vmid !== null) await host.destroy(row.vmid, row.id)
    servers.remove(row.id)
    installLogs.delete(row.id)
  })
}

export function sendCommand(row: ServerRow, command: unknown) {
  const vmid = readyVmid(row)
  // One command is one line; control characters could smuggle in more.
  const clean = typeof command === "string" ? command.replace(/[\x00-\x1f\x7f]/g, "").trim() : ""
  if (!clean || clean.length > 256) throw new HttpError(400, "Commands are 1 to 256 characters.")
  return host.sendCommand(vmid, clean)
}

function runningVmid(row: ServerRow) {
  const vmid = readyVmid(row)
  if (!live.get(vmid)?.running) throw new HttpError(409, "Start the server to see or change its whitelist.")
  return vmid
}

export const readWhitelist = async (row: ServerRow) => host.readWhitelist(runningVmid(row))

const CONFIRM_MS = 10_000

/** Changes the whitelist through the game's console, then waits until the game has saved the change. */
export async function changeWhitelist(row: ServerRow, body: Record<string, unknown>): Promise<Whitelist> {
  const vmid = runningVmid(row)
  const action = oneOf(["on", "off", "add", "remove"] as const, body.action, "action")
  const aboutPlayer = action === "add" || action === "remove"
  const name = typeof body.name === "string" ? body.name.trim() : ""
  if (aboutPlayer && !PLAYER_NAME.test(name))
    throw new HttpError(400, "Minecraft usernames are 2 to 16 letters, numbers and underscores.")

  const isDone = (list: Whitelist) =>
    aboutPlayer
      ? list.players.some((player) => player.toLowerCase() === name.toLowerCase()) === (action === "add")
      : list.enabled === (action === "on")

  await host.sendCommand(vmid, aboutPlayer ? `whitelist ${action} ${name}` : `whitelist ${action}`)
  const deadline = Date.now() + CONFIRM_MS
  while (Date.now() < deadline) {
    await Bun.sleep(400)
    // A read can land while the game is writing the file.
    const list = await host.readWhitelist(vmid).catch(() => null)
    if (list && isDone(list)) return list
  }
  throw new HttpError(
    409,
    action === "add"
      ? `The server did not add ${name}. Check the spelling of their Minecraft username.`
      : "The server did not confirm the change. The console may show why.",
  )
}

/** Streams the install output while installing, and the game's log after that. */
export function follow(row: ServerRow, onLine: Listener, signal: AbortSignal): Promise<void> {
  if (row.state === "ready" && row.vmid !== null) return host.followLog(row.vmid, onLine, signal)
  const output = installLogs.get(row.id)
  if (output) {
    output.lines.forEach((line) => onLine(line))
    output.listeners.add(onLine)
  } else {
    onLine(`ERROR: ${row.error ?? "There is no install output."}`)
  }
  return new Promise((resolve) =>
    signal.addEventListener("abort", () => {
      output?.listeners.delete(onLine)
      resolve()
    }),
  )
}

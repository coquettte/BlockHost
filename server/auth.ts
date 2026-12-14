import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import type { User } from "../shared/types.ts"
import { db, users } from "./db.ts"
import { HttpError } from "./http.ts"

const COOKIE = "blockhost_session"
const SESSION_SECONDS = 60 * 60 * 24 * 14
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex")

/** Printed to the terminal on first start, so only whoever runs the panel can claim the admin account. */
export const setupCode = randomBytes(4).toString("hex")

const cookie = (value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${process.env.COOKIE_SECURE === "1" ? "; Secure" : ""}`

function sessionToken(req: Request) {
  const match = req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`))
  return match?.[1] ?? null
}

export function currentUser(req: Request): User | null {
  const token = sessionToken(req)
  if (!token) return null
  return db
    .query<User, [string, number]>(
      `SELECT u.id, u.username, u.role FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(sha256(token), Date.now())
}

export function requireUser(req: Request): User {
  const user = currentUser(req)
  if (!user) throw new HttpError(401, "Log in to continue.")
  return user
}

export function requireAdmin(req: Request): User {
  const user = requireUser(req)
  if (user.role !== "admin") throw new HttpError(403, "Only admins can do that.")
  return user
}

function startSession(userId: number) {
  const token = randomBytes(32).toString("hex")
  db.query("DELETE FROM sessions WHERE expires_at < ?").run(Date.now())
  db.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
    sha256(token),
    userId,
    Date.now() + SESSION_SECONDS * 1000,
  )
  return cookie(token, SESSION_SECONDS)
}

export function endSession(req: Request) {
  const token = sessionToken(req)
  if (token) db.query("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token))
  return cookie("", 0)
}

export async function createUser(body: Record<string, unknown>, role: User["role"]) {
  const { username, password } = body
  if (typeof username !== "string" || !/^[A-Za-z0-9_-]{3,24}$/.test(username))
    throw new HttpError(400, "Usernames are 3 to 24 letters, numbers, dashes or underscores.")
  if (typeof password !== "string" || password.length < 10 || password.length > 200)
    throw new HttpError(400, "Passwords need at least 10 characters.")
  const hash = await Bun.password.hash(password)
  if (users.withHash(username)) throw new HttpError(409, "That username is taken.")
  return users.create(username, hash, role)
}

// One counter for setup and login, per username, so guessing is slow from any number of addresses.
const failures = new Map<string, { count: number; until: number }>()
const MAX_FAILURES = 8
const LOCK_MS = 5 * 60_000

function checkThrottle(key: string) {
  const entry = failures.get(key)
  if (entry && entry.until < Date.now()) failures.delete(key)
  else if (entry && entry.count >= MAX_FAILURES)
    throw new HttpError(429, "Too many failed attempts. Try again in a few minutes.")
}

function recordFailure(key: string) {
  if (failures.size > 10_000) failures.clear()
  failures.set(key, { count: (failures.get(key)?.count ?? 0) + 1, until: Date.now() + LOCK_MS })
}

export async function setup(body: Record<string, unknown>) {
  checkThrottle("setup:")
  const code = Buffer.from(String(body.code ?? "").trim())
  const expected = Buffer.from(setupCode)
  if (code.length !== expected.length || !timingSafeEqual(code, expected)) {
    recordFailure("setup:")
    throw new HttpError(403, "That setup code is not right. It is printed where the panel is running.")
  }
  if (users.count() > 0) throw new HttpError(409, "The panel is already set up.")
  return startSession(await createUser(body, "admin"))
}

const dummyHash = Bun.password.hash(randomBytes(16).toString("hex"))

export async function login(body: Record<string, unknown>) {
  const username = String(body.username ?? "").slice(0, 24)
  const key = `login:${username.toLowerCase()}`
  checkThrottle(key)
  // Counted before the slow check, so parallel guesses cannot slip past the limit.
  recordFailure(key)
  const user = users.withHash(username)
  // Verify against something even for unknown names, so timing does not reveal which exist.
  const ok = await Bun.password.verify(String(body.password ?? "").slice(0, 200) || "-", user?.hash ?? (await dummyHash))
  if (!user || !ok) throw new HttpError(401, "Wrong username or password.")
  failures.delete(key)
  return startSession(user.id)
}

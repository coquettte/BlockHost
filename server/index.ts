import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Session } from "../shared/types.ts"
import { SOFTWARE } from "../shared/types.ts"
import * as auth from "./auth.ts"
import { servers, users } from "./db.ts"
import { HttpError, readBody } from "./http.ts"
import * as service from "./service.ts"
import { listVersions } from "./versions.ts"

type Server = Bun.Server<undefined>
type Handler<P extends string> = (req: Bun.BunRequest<P>, server: Server) => Response | Promise<Response>

/** Turns thrown errors into JSON, and refuses changes sent from another site. */
function route<P extends string>(handler: Handler<P>): Handler<P> {
  return async (req, server) => {
    try {
      const origin = req.headers.get("origin")
      if (req.method !== "GET" && origin && URL.parse(origin)?.host !== req.headers.get("host"))
        throw new HttpError(403, "Cross-site request refused.")
      return await handler(req, server)
    } catch (error) {
      if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status })
      console.error(error)
      return Response.json({ error: "Something went wrong. The panel's log has the details." }, { status: 500 })
    }
  }
}

const ok = (cookie?: string) => Response.json({ ok: true }, cookie ? { headers: { "Set-Cookie": cookie } } : undefined)

const findServer = (req: Request & { params: { id: string } }) =>
  service.getFor(auth.requireUser(req), Number(req.params.id))

function consoleStream(req: Bun.BunRequest<"/api/servers/:id/console">, server: Server) {
  const row = findServer(req)
  server.timeout(req, 0)
  const stop = new AbortController()
  const encoder = new TextEncoder()
  req.signal.addEventListener("abort", () => stop.abort())
  const body = new ReadableStream({
    start(controller) {
      const send = (text: string) => {
        if (!stop.signal.aborted) controller.enqueue(encoder.encode(text))
      }
      const heartbeat = setInterval(() => send(": keep-alive\n\n"), 20_000)
      // A reconnect replays recent lines, so the page clears its copy first.
      send("event: reset\ndata: 1\n\n")
      service
        .follow(row, (line) => send(`data: ${JSON.stringify(line)}\n\n`), stop.signal)
        .catch((error) => console.error("Console stream failed:", error))
        .finally(() => {
          clearInterval(heartbeat)
          if (stop.signal.aborted) return
          stop.abort()
          controller.close()
        })
    },
    cancel: () => stop.abort(),
  })
  return new Response(body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } })
}

const DIST = fileURLToPath(new URL("../dist", import.meta.url))

async function staticFile(req: Request) {
  // URL parsing has already resolved any "..", and encoded ones stay encoded.
  const file = Bun.file(join(DIST, new URL(req.url).pathname))
  if (await file.exists()) return new Response(file)
  const index = Bun.file(join(DIST, "index.html"))
  if (await index.exists()) return new Response(index)
  return new Response("The site is not built. Run `npm run build`, or use `npm run dev`.", { status: 404 })
}

const app = Bun.serve({
  hostname: process.env.PANEL_HOST ?? "127.0.0.1",
  port: Number(process.env.PANEL_PORT ?? 3000),
  routes: {
    "/api/session": {
      GET: route((req) =>
        Response.json({
          user: auth.currentUser(req),
          needsSetup: users.count() === 0,
          mode: service.host.mode,
        } satisfies Session),
      ),
      POST: route(async (req) => ok(await auth.login(await readBody(req)))),
      DELETE: route((req) => ok(auth.endSession(req))),
    },
    "/api/setup": { POST: route(async (req) => ok(await auth.setup(await readBody(req)))) },
    "/api/users": {
      GET: route((req) => {
        auth.requireAdmin(req)
        return Response.json(users.all())
      }),
      POST: route(async (req) => {
        auth.requireAdmin(req)
        const body = await readBody(req)
        await auth.createUser(body, body.role === "admin" ? "admin" : "user")
        return ok()
      }),
    },
    "/api/users/:id": {
      DELETE: route<"/api/users/:id">((req) => {
        const admin = auth.requireAdmin(req)
        const id = Number(req.params.id)
        if (id === admin.id) throw new HttpError(409, "You cannot remove your own account.")
        if (servers.countFor(id) > 0) throw new HttpError(409, "Delete this user's servers first.")
        users.remove(id)
        return ok()
      }),
    },
    "/api/versions/:software": {
      GET: route<"/api/versions/:software">(async (req) => {
        auth.requireUser(req)
        const software = SOFTWARE.find((s) => s === req.params.software)
        if (!software) throw new HttpError(404, "Unknown server software.")
        return Response.json(await listVersions(software))
      }),
    },
    "/api/servers": {
      GET: route((req) => Response.json(service.listFor(auth.requireUser(req)))),
      POST: route(async (req) => {
        const user = auth.requireUser(req)
        const spec = await service.parseSpec(await readBody(req))
        return Response.json({ id: service.create(user, spec) }, { status: 201 })
      }),
    },
    "/api/servers/:id": {
      DELETE: route<"/api/servers/:id">(async (req, server) => {
        const row = findServer(req)
        server.timeout(req, 120)
        await service.remove(row)
        return ok()
      }),
    },
    "/api/servers/:id/power": {
      POST: route<"/api/servers/:id/power">(async (req, server) => {
        const row = findServer(req)
        server.timeout(req, 120)
        await service.power(row, (await readBody(req)).action)
        return ok()
      }),
    },
    "/api/servers/:id/command": {
      POST: route<"/api/servers/:id/command">(async (req, server) => {
        const row = findServer(req)
        server.timeout(req, 30)
        await service.sendCommand(row, (await readBody(req)).command)
        return ok()
      }),
    },
    "/api/servers/:id/whitelist": {
      GET: route<"/api/servers/:id/whitelist">(async (req, server) => {
        const row = findServer(req)
        server.timeout(req, 30)
        return Response.json(await service.readWhitelist(row))
      }),
      POST: route<"/api/servers/:id/whitelist">(async (req, server) => {
        const row = findServer(req)
        server.timeout(req, 60)
        return Response.json(await service.changeWhitelist(row, await readBody(req)))
      }),
    },
    "/api/servers/:id/console": { GET: route<"/api/servers/:id/console">(consoleStream) },
    "/api/*": () => Response.json({ error: "Not found." }, { status: 404 }),
  },
  fetch: staticFile,
})

void service.pollForever()
console.log(`BlockHost is listening on ${app.url} (${service.host.mode} mode)`)
if (users.count() === 0) console.log(`\n  First start. Create the admin account with setup code: ${auth.setupCode}\n`)

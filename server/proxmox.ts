import type { Host, Live } from "./host.ts"
import { HttpError } from "./http.ts"
import { CONSOLE_PIPE, installScript, LOG_FILE, quote } from "./install-script.ts"
import { pingMinecraft } from "./ping.ts"
import { resolveDownload } from "./versions.ts"
import { parseWhitelist, READ_WHITELIST } from "./whitelist.ts"

function required(name: string) {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is missing. HOST_MODE=proxmox needs it, see .env.example.`)
  return value
}

const marker = (serverId: number) => `blockhost:${serverId}`

async function eachLine(stream: ReadableStream<Uint8Array>, onLine: (line: string) => void) {
  const decoder = new TextDecoder()
  let rest = ""
  for await (const chunk of stream) {
    rest += decoder.decode(chunk, { stream: true })
    const lines = rest.split(/\r?\n/)
    rest = lines.pop()!
    for (const line of lines) onLine(line)
  }
  if (rest) onLine(rest)
}

export async function createProxmoxHost(): Promise<Host> {
  const base = `${required("PVE_URL").replace(/\/$/, "")}/api2/json`
  const node = required("PVE_NODE")
  const authorization = `PVEAPIToken=${required("PVE_TOKEN_ID")}=${required("PVE_TOKEN_SECRET")}`
  const storage = required("PVE_STORAGE")
  const bridge = required("PVE_BRIDGE")
  const template = required("PVE_TEMPLATE")
  const sshTarget = required("PVE_SSH")
  const sshKey = process.env.PVE_SSH_KEY
  const pool = process.env.PVE_POOL
  const ca = process.env.PVE_CA_FILE ? await Bun.file(process.env.PVE_CA_FILE).text() : undefined

  async function api<T>(method: string, path: string, params: Record<string, string | number> = {}): Promise<T> {
    const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))
    const inUrl = method === "GET" || method === "DELETE"
    const res = await fetch(`${base}${path}${inUrl && query.size ? `?${query}` : ""}`, {
      method,
      headers: { Authorization: authorization },
      body: inUrl ? undefined : query,
      signal: AbortSignal.timeout(20_000),
      tls: ca ? { ca } : undefined,
    })
    const text = await res.text()
    if (!res.ok) {
      let detail = res.statusText
      try {
        const body = JSON.parse(text)
        const parts = [body.message?.trim(), ...Object.entries(body.errors ?? {}).map(([k, v]) => `${k}: ${v}`)]
        detail = parts.filter(Boolean).join(" ") || detail
      } catch {}
      throw new Error(`Proxmox answered ${res.status}: ${detail}`)
    }
    return JSON.parse(text).data as T
  }

  /** Waits for a Proxmox background task and throws if it failed. */
  async function task(upid: string, timeoutMs = 5 * 60_000) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const { status, exitstatus } = await api<{ status: string; exitstatus?: string }>(
        "GET",
        `/nodes/${node}/tasks/${encodeURIComponent(upid)}/status`,
      )
      if (status === "stopped") {
        if (exitstatus === "OK" || exitstatus?.startsWith("WARNINGS")) return
        throw new Error(`Proxmox task failed: ${exitstatus}`)
      }
      await Bun.sleep(1000)
    }
    throw new Error("Proxmox took too long to finish the task.")
  }

  /** Runs a command inside a container. SSH joins its arguments into one shell line, so each is quoted. */
  function exec(vmid: number, command: string[], signal?: AbortSignal) {
    const remote = ["pct", "exec", String(vmid), "--", ...command].map(quote).join(" ")
    return Bun.spawn(
      [
        "ssh",
        ...["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=15"],
        ...(sshKey ? ["-i", sshKey] : []),
        sshTarget,
        remote,
      ],
      { stdin: "pipe", stdout: "pipe", stderr: "pipe", signal },
    )
  }

  const lxc = (vmid: number) => `/nodes/${node}/lxc/${vmid}`

  async function findIp(vmid: number) {
    const interfaces = await api<{ name: string; inet?: string }[] | null>("GET", `${lxc(vmid)}/interfaces`).catch(
      () => null,
    )
    return interfaces?.find((i) => i.name === "eth0")?.inet?.split("/")[0] ?? null
  }

  // Two creations at once could be handed the same free VM id.
  let creating: Promise<unknown> = Promise.resolve()
  function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
    const run = creating.then(work)
    creating = run.catch(() => {})
    return run
  }

  return {
    mode: "proxmox",

    async snapshot(vmids) {
      const [status, list] = await Promise.all([
        api<{ memory: { used: number; total: number } }>("GET", `/nodes/${node}/status`),
        api<{ vmid: number | string; status: string; uptime?: number; cpu?: number; mem?: number; disk?: number }[]>(
          "GET",
          `/nodes/${node}/lxc`,
        ),
      ])
      const wanted = new Set(vmids)
      const entries = await Promise.all(
        list
          .filter((c) => wanted.has(Number(c.vmid)))
          .map(async (c): Promise<[number, Live]> => {
            const vmid = Number(c.vmid)
            const running = c.status === "running"
            const ip = running ? await findIp(vmid) : null
            const live: Live = {
              running,
              uptime: c.uptime ?? 0,
              cpuUsed: c.cpu ?? 0,
              ramUsed: running ? (c.mem ?? 0) : 0,
              diskUsed: c.disk ?? 0,
              ip,
              players: ip ? await pingMinecraft(ip) : null,
            }
            return [vmid, live]
          }),
      )
      return { ram: { used: status.memory.used, total: status.memory.total }, containers: new Map(entries) }
    },

    async provision(server, log, onVmid) {
      const { spec } = server
      const download = await resolveDownload(spec.software, spec.version)
      const vmid = await oneAtATime(async () => {
        const id = Number(await api<string>("GET", "/cluster/nextid"))
        log(`Creating container ${id}`)
        const upid = await api<string>("POST", `/nodes/${node}/lxc`, {
          vmid: id,
          hostname: spec.name,
          ostemplate: template,
          unprivileged: 1,
          cores: spec.cpu,
          memory: spec.ramGb * 1024,
          swap: 512,
          rootfs: `${storage}:${spec.diskGb}`,
          net0: `name=eth0,bridge=${bridge},ip=dhcp`,
          onboot: 1,
          description: marker(server.id),
          ...(pool ? { pool } : {}),
        })
        await task(upid)
        onVmid(id)
        return id
      })
      log("Starting container")
      await task(await api<string>("POST", `${lxc(vmid)}/status/start`))

      const proc = exec(vmid, ["sh", "-s"], AbortSignal.timeout(20 * 60_000))
      proc.stdin.write(installScript(spec, download))
      await proc.stdin.end()
      await Promise.all([eachLine(proc.stdout, log), eachLine(proc.stderr, log)])
      const code = await proc.exited
      if (code !== 0) throw new Error(`The install stopped with exit code ${code}.`)
    },

    async power(vmid, action) {
      const path = `${lxc(vmid)}/status`
      if (action === "start") return task(await api<string>("POST", `${path}/start`))
      // The service needs up to 45 seconds to save the world.
      if (action === "stop") return task(await api<string>("POST", `${path}/shutdown`, { timeout: 70, forceStop: 1 }))
      return task(await api<string>("POST", `${path}/reboot`, { timeout: 70 }))
    },

    async destroy(vmid, serverId) {
      const list = await api<{ vmid: number | string }[]>("GET", `/nodes/${node}/lxc`)
      if (!list.some((c) => Number(c.vmid) === vmid)) return
      // Proxmox reuses ids, so make sure this is still the container the panel made.
      const config = await api<{ description?: string }>("GET", `${lxc(vmid)}/config`)
      if (config.description?.trim() !== marker(serverId))
        throw new HttpError(409, `Container ${vmid} was not created for this server, so it was left alone.`)
      await task(await api<string>("DELETE", lxc(vmid), { force: 1, purge: 1 }))
    },

    async sendCommand(vmid, command) {
      // The timeout covers the case where the game is down and nothing reads the pipe.
      const proc = exec(vmid, ["timeout", "3", "sh", "-c", `cat > ${CONSOLE_PIPE}`], AbortSignal.timeout(15_000))
      proc.stdin.write(`${command}\n`)
      await proc.stdin.end()
      if ((await proc.exited) !== 0) throw new HttpError(409, "The game is not accepting commands right now.")
    },

    async readWhitelist(vmid) {
      const proc = exec(vmid, ["sh", "-c", READ_WHITELIST], AbortSignal.timeout(15_000))
      proc.stdin.end()
      const output = await new Response(proc.stdout).text()
      if ((await proc.exited) !== 0) throw new HttpError(409, "The whitelist could not be read from the server.")
      return parseWhitelist(output)
    },

    async followLog(vmid, onLine, signal) {
      // A quiet server never notices that the viewer left, so the tail ends itself. The browser reconnects.
      const proc = exec(vmid, ["timeout", "900", "tail", "-n", "200", "-F", LOG_FILE], signal)
      proc.stdin.end()
      await Promise.all([eachLine(proc.stdout, onLine), new Response(proc.stderr).text()])
    },
  }
}

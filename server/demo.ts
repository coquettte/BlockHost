import type { Whitelist } from "../shared/types.ts"
import { servers } from "./db.ts"
import type { Host, Live } from "./host.ts"
import { resolveDownload } from "./versions.ts"

const GB = 1024 ** 3
const NAMES = ["Steve", "Alex", "Notch_fan"]

interface Container {
  running: boolean
  startedAt: number
  lines: string[]
  listeners: Set<(line: string) => void>
  timers: Timer[]
  whitelist: Whitelist
}

/** Simulated containers, so the site can be used and developed without Proxmox. */
export function createDemoHost(): Host {
  const containers = new Map<number, Container>()
  const known = servers.all()
  let nextVmid = Math.max(101, ...known.map((s) => s.vmid ?? 0)) + 1

  function find(vmid: number): Container {
    let container = containers.get(vmid)
    if (!container) {
      container = {
        running: false,
        startedAt: 0,
        lines: [],
        listeners: new Set(),
        timers: [],
        whitelist: { enabled: true, players: [] },
      }
      containers.set(vmid, container)
    }
    return container
  }

  function write(container: Container, text: string, level = "INFO") {
    const line = `[${new Date().toTimeString().slice(0, 8)}] [Server thread/${level}]: ${text}`
    container.lines = [...container.lines.slice(-199), line]
    for (const listener of container.listeners) listener(line)
  }

  const specOf = (vmid: number) => servers.all().find((s) => s.vmid === vmid)?.spec

  function start(vmid: number) {
    const container = find(vmid)
    if (container.running) return
    Object.assign(container, { running: true, startedAt: Date.now() })
    const script: [number, string, string?][] = [
      [0, `Starting minecraft server version ${specOf(vmid)?.version}`],
      [600, "Loading properties"],
      [1500, 'Preparing level "world"'],
      [3000, 'Done (2.4s)! For help, type "help"'],
      [6000, "Steve joined the game"],
      [8000, "Alex joined the game"],
      [10_000, "<Steve> anyone got spare iron?"],
      [12_000, "Notch_fan joined the game"],
      [14_000, "Can't keep up! Is the server overloaded? Running 2041ms or 40 ticks behind", "WARN"],
    ]
    container.timers = script.map(([delay, text, level]) => setTimeout(() => write(container, text, level), delay))
  }

  function stop(vmid: number) {
    const container = find(vmid)
    if (!container.running) return
    container.timers.forEach(clearTimeout)
    write(container, "Stopping server")
    container.running = false
  }

  function changeWhitelist(list: Whitelist, action: string, name = "") {
    if (action === "on" || action === "off") {
      list.enabled = action === "on"
      return `Whitelist is now turned ${action}`
    }
    // Stands in for Mojang not knowing the name.
    if (name.length < 3) return "That player does not exist"
    list.players = list.players.filter((player) => player !== name)
    if (action === "add") list.players.push(name)
    return action === "add" ? `Added ${name} to the whitelist` : `Removed ${name} from the whitelist`
  }

  for (const server of known) if (server.vmid && server.state === "ready") start(server.vmid)

  return {
    mode: "demo",

    async snapshot(vmids) {
      const entries = vmids.map((vmid): [number, Live] => {
        const container = find(vmid)
        const spec = specOf(vmid)
        const uptime = container.running ? (Date.now() - container.startedAt) / 1000 : 0
        const online = [6, 8, 12].filter((joined) => uptime > joined).length
        return [
          vmid,
          {
            running: container.running,
            uptime,
            cpuUsed: container.running ? 0.3 + Math.random() * 0.1 : 0,
            ramUsed: container.running ? (spec?.ramGb ?? 2) * 0.78 * GB : 0,
            diskUsed: (spec?.diskGb ?? 10) * 0.3 * GB,
            ip: container.running ? `192.168.1.${vmid - 60}` : null,
            players: uptime > 3 ? { online, max: spec?.maxPlayers ?? 20, names: NAMES.slice(0, online) } : null,
          },
        ]
      })
      return { ram: { used: 8.2 * GB, total: 32 * GB }, containers: new Map(entries) }
    },

    async provision({ spec }, log, onVmid) {
      const download = await resolveDownload(spec.software, spec.version)
      const vmid = nextVmid++
      const steps = [
        `Creating container ${vmid}`,
        "Starting container",
        "Waiting for the network",
        `Installing Java ${download.java}`,
        `Downloading ${spec.software} ${spec.version}`,
        "Writing settings",
        "Starting the server",
      ]
      for (const step of steps) {
        log(step)
        await Bun.sleep(1500)
      }
      onVmid(vmid)
      start(vmid)
    },

    async power(vmid, action) {
      await Bun.sleep(600)
      if (action !== "start") stop(vmid)
      if (action !== "stop") start(vmid)
    },

    async destroy(vmid) {
      stop(vmid)
      containers.delete(vmid)
    },

    async sendCommand(vmid, command) {
      const [, action, name] = /^whitelist (on|off|add|remove)(?: (\w+))?$/.exec(command) ?? []
      if (action) return write(find(vmid), changeWhitelist(find(vmid).whitelist, action, name))
      const text = command.startsWith("say ")
        ? `[Server] ${command.slice(4)}`
        : `Demo mode does not run commands: ${command}`
      write(find(vmid), text)
    },

    readWhitelist: async (vmid) => structuredClone(find(vmid).whitelist),

    followLog(vmid, onLine, signal) {
      const container = find(vmid)
      container.lines.forEach((line) => onLine(line))
      container.listeners.add(onLine)
      return new Promise((resolve) =>
        signal.addEventListener("abort", () => {
          container.listeners.delete(onLine)
          resolve()
        }),
      )
    },
  }
}

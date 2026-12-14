import type { Players, Whitelist } from "../shared/types.ts"
import type { ServerRow } from "./db.ts"

export interface Live {
  running: boolean
  uptime: number
  cpuUsed: number
  ramUsed: number
  diskUsed: number
  ip: string | null
  players: Players | null
}

/** Where containers live. Proxmox in production, a simulation in demo mode. */
export interface Host {
  mode: "demo" | "proxmox"
  snapshot(vmids: number[]): Promise<{ ram: { used: number; total: number }; containers: Map<number, Live> }>
  /** Creates the container and installs the game. Calls onVmid as soon as the container exists. */
  provision(server: ServerRow, log: (line: string) => void, onVmid: (vmid: number) => void): Promise<void>
  power(vmid: number, action: "start" | "stop" | "restart"): Promise<void>
  destroy(vmid: number, serverId: number): Promise<void>
  sendCommand(vmid: number, command: string): Promise<void>
  readWhitelist(vmid: number): Promise<Whitelist>
  /** Sends recent log lines, then new ones, until the signal aborts or the stream ends. */
  followLog(vmid: number, onLine: (line: string) => void, signal: AbortSignal): Promise<void>
}

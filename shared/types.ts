export const SOFTWARE = ["paper", "vanilla", "fabric", "forge"] as const
export type Software = (typeof SOFTWARE)[number]

export const GAMEMODES = ["survival", "creative", "adventure", "spectator"] as const
export const DIFFICULTIES = ["peaceful", "easy", "normal", "hard"] as const

/** Slider limits, also enforced by the API. */
export const LIMITS = {
  cpu: { min: 1, max: 6, step: 1 },
  ramGb: { min: 2, max: 16, step: 1 },
  diskGb: { min: 5, max: 100, step: 5 },
  maxPlayers: { min: 1, max: 200 },
} as const

export const SERVER_NAME = /^[a-z0-9](?:[a-z0-9\-]{0,30}[a-z0-9])$/
export const GAME_PORT = 25565
export const PLAYER_NAME = /^[A-Za-z0-9_]{2,16}$/

export interface ServerSpec {
  name: string
  software: Software
  version: string
  maxPlayers: number
  gamemode: (typeof GAMEMODES)[number]
  difficulty: (typeof DIFFICULTIES)[number]
  cpu: number
  ramGb: number
  diskGb: number
}

export type ServerStatus = "installing" | "running" | "stopped" | "error" | "unknown"

export interface Players {
  online: number
  max: number
  names: string[]
}

export interface Whitelist {
  enabled: boolean
  players: string[]
}

export interface GameServer extends ServerSpec {
  id: number
  owner: string
  status: ServerStatus
  error: string | null
  ip: string | null
  /** Seconds since the container started. */
  uptime: number
  /** Fraction of the allotted cores, 0 to 1. */
  cpuUsed: number
  ramUsed: number
  diskUsed: number
  /** Null while the game is not answering. */
  players: Players | null
}

export interface ServerList {
  servers: GameServer[]
  /** Bytes. Null when the host cannot be reached. */
  hostRam: { used: number; total: number } | null
  hostError: string | null
}

export interface User {
  id: number
  username: string
  role: "admin" | "user"
}

export interface Session {
  user: User | null
  needsSetup: boolean
  mode: "demo" | "proxmox"
}

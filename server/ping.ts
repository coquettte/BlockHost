import { connect } from "node:net"
import type { Players } from "../shared/types.ts"
import { GAME_PORT } from "../shared/types.ts"

function varint(value: number) {
  const bytes: number[] = []
  let rest = value >>> 0
  do {
    bytes.push((rest & 0x7f) | (rest > 0x7f ? 0x80 : 0))
    rest >>>= 7
  } while (rest)
  return Buffer.from(bytes)
}

/** Returns the value and the offset after it, or null when more bytes are needed. */
function readVarint(buffer: Buffer, offset: number): [number, number] | null {
  let value = 0
  for (let i = 0; i < 5; i++) {
    const byte = buffer[offset + i]
    if (byte === undefined) return null
    value |= (byte & 0x7f) << (7 * i)
    if (!(byte & 0x80)) return [value, offset + i + 1]
  }
  throw new Error("Malformed varint")
}

const packet = (body: Buffer) => Buffer.concat([varint(body.length), body])

function parseStatus(buffer: Buffer): Players | null {
  const length = readVarint(buffer, 0)
  if (!length || buffer.length < length[1] + length[0]) return null
  const id = readVarint(buffer, length[1])!
  const text = readVarint(buffer, id[1])!
  const status = JSON.parse(buffer.toString("utf8", text[1], text[1] + text[0]))
  const sample: unknown[] = Array.isArray(status.players?.sample) ? status.players.sample : []
  return {
    online: Number(status.players?.online ?? 0),
    max: Number(status.players?.max ?? 0),
    names: sample
      .map((p) => String((p as { name?: unknown }).name ?? ""))
      .filter(Boolean)
      .slice(0, 50),
  }
}

/** Asks a Minecraft Java server who is online, the way the game's server list does. */
export function pingMinecraft(ip: string, port = GAME_PORT): Promise<Players | null> {
  return new Promise((resolve) => {
    const socket = connect(port, ip)
    let received = Buffer.alloc(0)
    const finish = (result: Players | null) => {
      clearTimeout(timer)
      socket.destroy()
      resolve(result)
    }
    const timer = setTimeout(() => finish(null), 2000)
    socket.on("error", () => finish(null))
    socket.on("close", () => finish(null))
    socket.on("connect", () => {
      const host = Buffer.from(ip)
      const portBytes = Buffer.alloc(2)
      portBytes.writeUInt16BE(port)
      socket.write(
        Buffer.concat([
          packet(Buffer.concat([varint(0), varint(-1), varint(host.length), host, portBytes, varint(1)])),
          packet(varint(0)),
        ]),
      )
    })
    socket.on("data", (chunk) => {
      received = Buffer.concat([received, chunk as Buffer])
      if (received.length > 1_000_000) return finish(null)
      try {
        const players = parseStatus(received)
        if (players) finish(players)
      } catch {
        finish(null)
      }
    })
  })
}

import { expect, test } from "bun:test"
import { createServer } from "node:net"
import type { ServerSpec } from "../shared/types.ts"
import { installScript, quote } from "./install-script.ts"
import { pingMinecraft } from "./ping.ts"
import { type Download, isSupported } from "./versions.ts"
import { parseWhitelist } from "./whitelist.ts"

const spec: ServerSpec = {
  name: "survival-smp",
  software: "paper",
  version: "1.21.4",
  maxPlayers: 20,
  gamemode: "survival",
  difficulty: "normal",
  cpu: 2,
  ramGb: 4,
  diskGb: 20,
}
const paper: Download = {
  java: 21,
  url: "https://example.test/p.jar",
  checksum: { type: "sha256", value: "abc" },
  forge: null,
}
const forge: Download = { java: 21, url: "https://example.test/f.jar", checksum: null, forge: "1.21.4-54.1.0" }

async function sh(script: string, args: string[] = []) {
  const proc = Bun.spawn(["sh", ...args], { stdin: new Blob([script]), stdout: "pipe", stderr: "pipe" })
  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()])
  return { out, err, code: await proc.exited }
}

test("quote survives a real shell", async () => {
  const nasty = `it's $HOME; "rm" \`x\` \\ done`
  expect((await sh(`printf %s ${quote(nasty)}`)).out).toBe(nasty)
})

test("install scripts are valid shell", async () => {
  for (const download of [paper, forge]) {
    const { err, code } = await sh(installScript(spec, download), ["-n"])
    expect(err).toBe("")
    expect(code).toBe(0)
  }
})

test("install script checks the download and launches the right jar", () => {
  const script = installScript(spec, paper)
  expect(script).toContain("'abc  download.jar' | sha256sum -c -")
  expect(script).toContain("-Xmx3072M")
  expect(script).toContain("-jar server.jar nogui")
  expect(installScript(spec, forge)).toContain("forge/1.21.4-54.1.0/unix_args.txt nogui")
})

test("only versions the installer handles are supported", () => {
  expect(["1.17", "1.21.4", "26.4", "26.1.2"].every(isSupported)).toBe(true)
  expect(["1.16.5", "1.8.8", "1.21.11-rc3", "26.4.1-rc-1"].some(isSupported)).toBe(false)
})

test("whitelist is read from the game's files", () => {
  const list = JSON.stringify([{ uuid: "2", name: "Steve" }, { uuid: "1", name: "Alex" }], null, 2)
  expect(parseWhitelist(`white-list=true\n${list}`)).toEqual({ enabled: true, players: ["Alex", "Steve"] })
  expect(parseWhitelist("white-list=false\n[]\n")).toEqual({ enabled: false, players: [] })
  expect(() => parseWhitelist(`white-list=true\n${list.slice(0, 20)}`)).toThrow()
})

test("ping reads the status reply even when it arrives in pieces", async () => {
  const status = { players: { online: 2, max: 20, sample: [{ name: "Steve" }] }, pad: "x".repeat(200) }
  const json = Buffer.from(JSON.stringify(status))
  const varint = (n: number) => Buffer.from([(n & 0x7f) | 0x80, n >> 7])
  const body = Buffer.concat([Buffer.from([0]), varint(json.length), json])
  const reply = Buffer.concat([varint(body.length), body])
  const server = createServer((socket) => {
    socket.on("error", () => {})
    socket.once("data", () => {
      socket.write(reply.subarray(0, 50))
      setTimeout(() => socket.write(reply.subarray(50)), 30)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as { port: number }
  expect(await pingMinecraft("127.0.0.1", port)).toEqual({ online: 2, max: 20, names: ["Steve"] })
  server.close()
})

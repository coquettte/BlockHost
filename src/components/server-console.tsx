import { type FormEvent, useEffect, useRef, useState } from "react"
import type { GameServer } from "@shared/types"
import { Input } from "@/components/ui/input"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"

const MAX_LINES = 500

/** Covers the log formats of vanilla, Paper, Fabric and Forge, and the panel's own install output. */
const LINE = /^\[(?:\S+ )?(\d\d:\d\d:\d\d)(?:\.\d+)?\]\s*(?:\[[^\]]*\/([A-Z]+)\]:?\s*)?(?:\[[^\]]*\]:\s*)?(.*)$/

function parseLine(raw: string) {
  const [, time = null, level = "", text = raw] = raw.match(LINE) ?? []
  let color = "text-muted-foreground"
  if (/ERROR|FATAL/.test(level) || text.startsWith("ERROR:")) color = "text-destructive"
  else if (level === "WARN" || text.includes("lost connection")) color = "text-warning"
  else if (text.startsWith("Done (")) color = "text-primary"
  else if (/^(\[Not Secure\] )?(<[^>]+>|\[Server\])/.test(text)) color = "text-foreground"
  return { time, text, color }
}

function useConsole(serverId: number, source: "install" | "game" | null) {
  const [lines, setLines] = useState<{ id: number; raw: string }[]>([])
  useEffect(() => {
    if (!source) return
    let nextId = 0
    const stream = new EventSource(`/api/servers/${serverId}/console`)
    stream.addEventListener("reset", () => setLines([]))
    stream.onmessage = (event) => {
      const line = { id: nextId++, raw: JSON.parse(event.data) as string }
      setLines((previous) => [...previous.slice(1 - MAX_LINES), line])
    }
    return () => stream.close()
  }, [serverId, source])
  return lines
}

export function ServerConsole({ server }: { server: GameServer }) {
  const { status } = server
  const source = status === "running" ? "game" : status === "installing" || status === "error" ? "install" : null
  const lines = useConsole(server.id, source)
  const [command, setCommand] = useState("")
  const [error, setError] = useState<string | null>(null)

  const box = useRef<HTMLDivElement>(null)
  const followsEnd = useRef(true)
  useEffect(() => {
    if (followsEnd.current && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [lines])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!command.trim()) return
    setError(null)
    try {
      await api(`/servers/${server.id}/command`, "POST", { command })
      setCommand("")
    } catch (failure) {
      setError((failure as Error).message)
    }
  }

  return (
    <div>
      <div
        ref={box}
        role="log"
        aria-label="Console output"
        tabIndex={0}
        onScroll={({ currentTarget: el }) => {
          followsEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        }}
        className="flex h-[430px] flex-col gap-0.5 overflow-y-auto rounded-xl border bg-console p-5 font-mono text-[13px] leading-[1.8]"
      >
        {lines.length === 0 && (
          <p className="text-muted-foreground">
            {source ? "Waiting for output…" : "Start the server to see its console."}
          </p>
        )}
        {lines.map(({ id, raw }) => {
          const { time, text, color } = parseLine(raw)
          return (
            <div key={id} className="break-words whitespace-pre-wrap">
              {time && <span className="text-console-time">[{time}] </span>}
              <span className={color}>{text}</span>
            </div>
          )
        })}
      </div>
      <form onSubmit={onSubmit}>
        <Input
          className={cn("mt-3 font-mono", error && "border-destructive")}
          aria-label="Console command"
          placeholder="Type a command, e.g. say hello"
          value={command}
          onChange={(event) => setCommand(event.target.value)}
          disabled={status !== "running"}
          maxLength={256}
          autoComplete="off"
        />
      </form>
      {error && (
        <p role="alert" className="mt-2 text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

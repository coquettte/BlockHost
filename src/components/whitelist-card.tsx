import { useMutation, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { type GameServer, PLAYER_NAME, type Whitelist } from "@shared/types"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { api, useWhitelist } from "@/lib/api"

type Change = { action: "on" | "off" } | { action: "add" | "remove"; name: string }

export function WhitelistCard({ server }: { server: GameServer }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState("")
  // The game itself makes the changes, so it has to be up and answering.
  const ready = server.status === "running" && server.players !== null
  const whitelist = useWhitelist(server.id, ready)
  const change = useMutation({
    mutationFn: (body: Change) => api<Whitelist>(`/servers/${server.id}/whitelist`, "POST", body),
    onSuccess: (list, body) => {
      queryClient.setQueryData(["whitelist", server.id], list)
      if (body.action === "add") setName("")
    },
  })
  const pending = change.isPending ? change.variables : null
  const list = ready ? whitelist.data : undefined
  const problem = ready ? (change.error ?? whitelist.error) : null

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    change.mutate({ action: "add", name: name.trim() })
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 id="whitelist" className="font-bold">
            Whitelist
          </h2>
          <p className="mt-1 text-muted-foreground">When this is on, only the players listed here can join.</p>
        </div>
        <Switch
          aria-labelledby="whitelist"
          checked={pending?.action === "on" || (pending?.action !== "off" && !!list?.enabled)}
          disabled={!list || !!pending}
          onCheckedChange={(on) => change.mutate({ action: on ? "on" : "off" })}
        />
      </div>

      {!ready && (
        <p className="mt-4 text-muted-foreground">
          {server.status === "running"
            ? "The game is still starting. The whitelist shows up here once it is ready."
            : "Start the server to see or change its whitelist."}
        </p>
      )}
      {ready && whitelist.isPending && <p className="mt-4 text-muted-foreground">Loading…</p>}
      {problem && (
        <p role="alert" className="mt-4 text-destructive">
          {problem.message}
        </p>
      )}

      {list && (
        <>
          <form className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end" onSubmit={onSubmit}>
            <div className="flex-1">
              <Label htmlFor="player">Minecraft username</Label>
              <Input
                id="player"
                value={name}
                onChange={(event) => setName(event.target.value)}
                pattern={PLAYER_NAME.source.slice(1, -1)}
                title="2 to 16 letters, numbers and underscores"
                maxLength={16}
                autoComplete="off"
                spellCheck={false}
                required
              />
            </div>
            <Button type="submit" disabled={!!pending}>
              {pending?.action === "add" ? "Adding…" : "Add player"}
            </Button>
          </form>
          <ul className="mt-4">
            {list.players.map((player) => (
              <li key={player} className="flex items-center justify-between gap-4 border-t py-2.5">
                {player}
                <Button
                  variant="destructive"
                  aria-label={`Remove ${player}`}
                  disabled={!!pending}
                  onClick={() => change.mutate({ action: "remove", name: player })}
                >
                  {pending?.action === "remove" && pending.name === player ? "Removing…" : "Remove"}
                </Button>
              </li>
            ))}
          </ul>
          {list.players.length === 0 && (
            <p className="text-muted-foreground">
              {list.enabled ? "Nobody is on the list, so nobody can join yet." : "Nobody is on the list."}
            </p>
          )}
        </>
      )}
    </Card>
  )
}

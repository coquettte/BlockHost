import { Link } from "react-router-dom"
import { GAME_PORT, type GameServer } from "@shared/types"
import { PageHeader } from "@/components/app-shell"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Table, TableCell, TableHead } from "@/components/ui/table"
import { useServers } from "@/lib/api"
import { gb } from "@/lib/utils"

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card className="flex-1">
      <h2 className="caption">{label}</h2>
      <p className="mt-1.5 text-[30px] font-bold">{value}</p>
      <p className="mt-1 text-muted-foreground">{note}</p>
    </Card>
  )
}

function ServerRow({ server }: { server: GameServer }) {
  const hasStats = server.status === "running" || server.status === "stopped"
  return (
    <tr>
      <TableCell className="font-bold">{server.name}</TableCell>
      <TableCell>Minecraft Java {server.version}</TableCell>
      <TableCell>
        <StatusBadge status={server.status} />
      </TableCell>
      <TableCell className="font-mono">{server.ip ? `${server.ip}:${GAME_PORT}` : "–"}</TableCell>
      <TableCell>{hasStats ? `${server.players?.online ?? 0} / ${server.maxPlayers}` : "–"}</TableCell>
      <TableCell>{hasStats ? `${gb(server.ramUsed)} / ${server.ramGb} GB` : "–"}</TableCell>
      <TableCell className="text-right">
        <Button variant="secondary" asChild>
          <Link to={`/servers/${server.id}`} aria-label={`Manage ${server.name}`}>
            Manage
          </Link>
        </Button>
      </TableCell>
    </tr>
  )
}

export function ServersPage() {
  const { data, error } = useServers()
  const servers = data?.servers ?? []
  const running = servers.filter((s) => s.status === "running")
  const count = (status: GameServer["status"]) => servers.filter((s) => s.status === status).length
  const runningNote =
    [count("installing") && `${count("installing")} installing`, count("error") && `${count("error")} failed`]
      .filter(Boolean)
      .join(", ") || "none installing"
  const ram = data?.hostRam
  const problem = data?.hostError ?? (data ? null : error?.message)

  return (
    <>
      <PageHeader title="Servers" subtitle="Manage your game servers running on Proxmox.">
        <Button asChild>
          <Link to="/create">+ New server</Link>
        </Button>
      </PageHeader>

      {problem && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}

      {data && (
        <>
          <div className="flex flex-col gap-4 md:flex-row">
            <Stat label="Running" value={`${running.length} of ${servers.length}`} note={runningNote} />
            <Stat
              label="Players online"
              value={String(running.reduce((sum, s) => sum + (s.players?.online ?? 0), 0))}
              note={`across ${running.length} ${running.length === 1 ? "server" : "servers"}`}
            />
            <Stat
              label="Host RAM"
              value={ram ? `${gb(ram.used)} / ${gb(ram.total)} GB` : "–"}
              note={ram ? `${Math.round((ram.used / ram.total) * 100)}% used` : "no data"}
            />
          </div>

          <Card>
            {servers.length === 0 ? (
              <p className="text-muted-foreground">No servers yet. Create one to get started.</p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    {["Name", "Game", "Status", "Address", "Players", "RAM"].map((heading) => (
                      <TableHead key={heading}>{heading}</TableHead>
                    ))}
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </tr>
                </thead>
                <tbody>
                  {servers.map((server) => (
                    <ServerRow key={server.id} server={server} />
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      )}
    </>
  )
}

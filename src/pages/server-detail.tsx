import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { GAME_PORT, type GameServer } from "@shared/types"
import { PageHeader, PageTitle } from "@/components/app-shell"
import { ServerConsole } from "@/components/server-console"
import { StatusBadge } from "@/components/status-badge"
import { WhitelistCard } from "@/components/whitelist-card"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api, useServers } from "@/lib/api"
import { capitalize, formatUptime, gb } from "@/lib/utils"
import { NotBuilt } from "@/pages/placeholder"

const GB = 1024 ** 3

function AddressCard({ ip }: { ip: string | null }) {
  const [result, setResult] = useState<string | null>(null)
  const address = ip && `${ip}:${GAME_PORT}`

  async function copy() {
    try {
      // Browsers only allow this over HTTPS or on localhost.
      await navigator.clipboard.writeText(address!)
      setResult("Copied")
    } catch {
      setResult("Select the address to copy it")
    }
    setTimeout(() => setResult(null), 2000)
  }

  return (
    <Card>
      <h2 className="caption">Connect with</h2>
      <p className="mt-2 mb-3 font-mono text-[18px]">{address ?? "–"}</p>
      <Button variant="secondary" className="w-full" onClick={copy} disabled={!address}>
        {result ?? "Copy address"}
      </Button>
    </Card>
  )
}

function UsageCard({ server }: { server: GameServer }) {
  return (
    <Card>
      <h2 className="caption">CPU</h2>
      <Progress aria-label="CPU" value={server.cpuUsed * 100} />
      <h2 className="caption mt-[18px]">
        RAM &middot; {gb(server.ramUsed)} / {server.ramGb} GB
      </h2>
      <Progress aria-label="RAM" value={(server.ramUsed / (server.ramGb * GB)) * 100} />
      <h2 className="caption mt-[18px]">
        Disk &middot; {gb(server.diskUsed)} / {server.diskGb} GB
      </h2>
      <Progress aria-label="Disk" value={(server.diskUsed / (server.diskGb * GB)) * 100} />
    </Card>
  )
}

function PlayersCard({ server }: { server: GameServer }) {
  const names = server.players?.names ?? []
  const online = server.players?.online ?? 0
  return (
    <Card>
      <h2 className="caption mb-1.5">
        Players &middot; {online} / {server.maxPlayers}
      </h2>
      <ul>
        {names.map((name) => (
          <li key={name} className="flex items-center justify-between border-t py-2.5">
            {name}
            <Badge variant="success">Online</Badge>
          </li>
        ))}
      </ul>
      {online === 0 && <p className="text-muted-foreground">Nobody is online.</p>}
      {online > names.length && (
        <p className="border-t pt-2.5 text-muted-foreground">and {online - names.length} more</p>
      )}
    </Card>
  )
}

function DeleteCard({ server }: { server: GameServer }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const remove = useMutation({
    mutationFn: () => api(`/servers/${server.id}`, "DELETE"),
    onSuccess: async () => {
      navigate("/")
      await queryClient.invalidateQueries({ queryKey: ["servers"] })
    },
  })
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 className="font-bold">Delete server</h2>
        <p className="mt-1 text-muted-foreground">Removes the container, the world and every file in it.</p>
        {remove.error && (
          <p role="alert" className="mt-2 text-destructive">
            {remove.error.message}
          </p>
        )}
      </div>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="destructive" disabled={remove.isPending || server.status === "installing"}>
            {remove.isPending ? "Deleting…" : "Delete server"}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogTitle>Delete {server.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            The container and its world are erased from Proxmox. This cannot be undone.
          </AlertDialogDescription>
          <div className="mt-2 flex justify-end gap-2.5">
            <AlertDialogCancel asChild>
              <Button variant="secondary">Cancel</Button>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button variant="destructive" onClick={() => remove.mutate()}>
                Delete server
              </Button>
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

function PowerButtons({ server }: { server: GameServer }) {
  const queryClient = useQueryClient()
  const power = useMutation({
    mutationFn: (action: "start" | "stop" | "restart") => api(`/servers/${server.id}/power`, "POST", { action }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["servers"] }),
  })
  const pending = power.isPending ? power.variables : null
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {power.error && (
        <p role="alert" className="text-destructive">
          {power.error.message}
        </p>
      )}
      {server.status === "running" && (
        <>
          <Button variant="secondary" disabled={!!pending} onClick={() => power.mutate("restart")}>
            {pending === "restart" ? "Restarting…" : "Restart"}
          </Button>
          <Button variant="destructive" disabled={!!pending} onClick={() => power.mutate("stop")}>
            {pending === "stop" ? "Stopping…" : "Stop"}
          </Button>
        </>
      )}
      {server.status === "stopped" && (
        <Button disabled={!!pending} onClick={() => power.mutate("start")}>
          {pending === "start" ? "Starting…" : "Start"}
        </Button>
      )}
    </div>
  )
}

export function ServerDetailPage() {
  const { id } = useParams()
  const { data, error } = useServers()
  const server = data?.servers.find((s) => s.id === Number(id))

  if (!server) {
    if (!data) return error ? <p role="alert">{error.message}</p> : null
    return (
      <PageHeader title="Server not found" subtitle="It may have been deleted.">
        <Button variant="secondary" asChild>
          <Link to="/">All servers</Link>
        </Button>
      </PageHeader>
    )
  }

  const facts = ["Minecraft Java", `${capitalize(server.software)} ${server.version}`]
  if (server.status === "running") facts.push(`up ${formatUptime(server.uptime)}`)
  const problem = server.error ?? data?.hostError

  return (
    <>
      <PageHeader
        title={
          <>
            <PageTitle>{server.name}</PageTitle>
            <StatusBadge status={server.status} />
          </>
        }
        subtitle={facts.join(" · ")}
      >
        <PowerButtons server={server} />
      </PageHeader>

      {problem && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}

      <Tabs defaultValue="console">
        <TabsList>
          <TabsTrigger value="console">Console</TabsTrigger>
          <TabsTrigger value="players">Players</TabsTrigger>
          <TabsTrigger value="files">Files</TabsTrigger>
          <TabsTrigger value="backups">Backups</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
        <TabsContent value="console" className="flex flex-col items-start gap-6 xl:flex-row">
          <div className="w-full min-w-0 flex-1">
            <ServerConsole server={server} />
          </div>
          <div className="flex w-full flex-none flex-col gap-4 xl:w-[340px]">
            <AddressCard ip={server.ip} />
            <UsageCard server={server} />
            <PlayersCard server={server} />
          </div>
        </TabsContent>
        <TabsContent value="players">
          <PlayersCard server={server} />
        </TabsContent>
        <TabsContent value="files">
          <NotBuilt title="The file browser" />
        </TabsContent>
        <TabsContent value="backups">
          <NotBuilt title="Backups" />
        </TabsContent>
        <TabsContent value="settings" className="flex flex-col gap-4">
          <WhitelistCard server={server} />
          <DeleteCard server={server} />
        </TabsContent>
      </Tabs>
    </>
  )
}

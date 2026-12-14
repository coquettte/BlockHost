import { useMutation, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, type ReactNode, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import {
  DIFFICULTIES,
  GAME_PORT,
  GAMEMODES,
  LIMITS,
  SERVER_NAME,
  type ServerSpec,
  SOFTWARE,
  type Software,
} from "@shared/types"
import { PageHeader } from "@/components/app-shell"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api, useVersions } from "@/lib/api"
import { capitalize, cn } from "@/lib/utils"

const GAMES = [
  { name: "Minecraft", note: "Java & Bedrock", available: true },
  { name: "Terraria", note: "Coming soon", available: false },
  { name: "Valheim", note: "Coming soon", available: false },
]

function OptionSelect<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  placeholder,
}: {
  id: string
  label: string
  value: T
  options: readonly T[]
  onChange: (value: T) => void
  placeholder?: string
}) {
  return (
    <div className="flex-1">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={(next) => onChange(next as T)} disabled={options.length === 0}>
        <SelectTrigger id={id}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {capitalize(option)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function ResourceSlider({
  label,
  unit = "",
  value,
  limits,
  onChange,
}: {
  label: string
  unit?: string
  value: number
  limits: { min: number; max: number; step: number }
  onChange: (value: number) => void
}) {
  return (
    <div className="flex-1">
      <div className="mb-3 flex justify-between">
        <span className="caption">{label}</span>
        <b>
          {value}
          {unit}
        </b>
      </div>
      {/* The track starts at zero so the bar shows the share of the limit. */}
      <Slider
        aria-label={label}
        min={0}
        max={limits.max}
        step={limits.step}
        value={[value]}
        onValueChange={([next = value]) => onChange(Math.max(limits.min, next))}
      />
    </div>
  )
}

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="mt-1 text-muted-foreground">{label}</span>
      <b className="text-right">{children}</b>
    </div>
  )
}

export function CreateServerPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [name, setName] = useState("")
  const [software, setSoftware] = useState<Software>("paper")
  const [pickedVersion, setPickedVersion] = useState("")
  const [maxPlayers, setMaxPlayers] = useState("20")
  const [gamemode, setGamemode] = useState<ServerSpec["gamemode"]>("survival")
  const [difficulty, setDifficulty] = useState<ServerSpec["difficulty"]>("normal")
  const [cpu, setCpu] = useState(2)
  const [ramGb, setRamGb] = useState(4)
  const [diskGb, setDiskGb] = useState(20)

  const versions = useVersions(software)
  const options = versions.data ?? []
  // Keep the picked version when switching software, unless the new one lacks it.
  const version = options.includes(pickedVersion) ? pickedVersion : (options[0] ?? "")

  const create = useMutation({
    mutationFn: (spec: ServerSpec) => api<{ id: number }>("/servers", "POST", spec),
    onSuccess: async ({ id }) => {
      await queryClient.invalidateQueries({ queryKey: ["servers"] })
      navigate(`/servers/${id}`)
    },
  })

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    create.mutate({
      name,
      software,
      version,
      maxPlayers: Number(maxPlayers),
      gamemode,
      difficulty,
      cpu,
      ramGb,
      diskGb,
    })
  }

  const problem = create.error?.message ?? versions.error?.message

  return (
    <>
      <PageHeader
        title="Create server"
        subtitle="Pick a game, tweak the settings, and BlockHost builds the container for you."
      />
      <form className="flex flex-col items-start gap-6 xl:flex-row" onSubmit={onSubmit}>
        <div className="flex w-full min-w-0 flex-1 flex-col gap-5">
          <section>
            <h2 className="caption mb-2.5">1 &middot; Game</h2>
            <div className="flex flex-col gap-4 sm:flex-row">
              {GAMES.map((game) => (
                <Card key={game.name} className={cn("flex-1", game.available ? "border-primary" : "opacity-60")}>
                  <div className={cn("size-11 rounded-[10px]", game.available ? "bg-primary-muted" : "bg-accent")} />
                  <h3 className="mt-3 font-bold">{game.name}</h3>
                  <p className="mt-1 text-muted-foreground">{game.note}</p>
                </Card>
              ))}
            </div>
          </section>

          <Card>
            <h2 className="caption">2 &middot; Minecraft settings</h2>
            <div className="mt-4 flex flex-col gap-4 sm:flex-row">
              <div className="flex-[2]">
                <Label htmlFor="name">Server name</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(event) => setName(event.target.value.toLowerCase().replace(/\s/g, "-"))}
                  placeholder="survival-smp"
                  pattern={SERVER_NAME.source.slice(1, -1)}
                  title="2 to 32 lowercase letters, numbers and dashes"
                  maxLength={32}
                  autoComplete="off"
                  required
                />
              </div>
              <OptionSelect
                id="version"
                label="Version"
                value={version}
                options={options}
                onChange={setPickedVersion}
                placeholder={versions.isPending ? "Loading…" : "Unavailable"}
              />
            </div>
            <div className="mt-4">
              <h3 id="software" className="caption mb-2">
                Server software
              </h3>
              <ToggleGroup
                type="single"
                aria-labelledby="software"
                value={software}
                onValueChange={(next) => next && setSoftware(next as Software)}
              >
                {SOFTWARE.map((option) => (
                  <ToggleGroupItem key={option} value={option}>
                    {capitalize(option)}
                  </ToggleGroupItem>
                ))}
                {/* Mojang's Bedrock server needs glibc, which Alpine does not have. */}
                <span title="Bedrock does not run on Alpine Linux yet">
                  <ToggleGroupItem value="bedrock" disabled>
                    Bedrock
                  </ToggleGroupItem>
                </span>
              </ToggleGroup>
            </div>
            <div className="mt-4 flex flex-col gap-4 sm:flex-row">
              <div className="flex-1">
                <Label htmlFor="max-players">Max players</Label>
                <Input
                  id="max-players"
                  inputMode="numeric"
                  pattern="[0-9]+"
                  title={`A number from ${LIMITS.maxPlayers.min} to ${LIMITS.maxPlayers.max}`}
                  value={maxPlayers}
                  onChange={(event) => setMaxPlayers(event.target.value)}
                  required
                />
              </div>
              <OptionSelect id="gamemode" label="Gamemode" value={gamemode} options={GAMEMODES} onChange={setGamemode} />
              <OptionSelect
                id="difficulty"
                label="Difficulty"
                value={difficulty}
                options={DIFFICULTIES}
                onChange={setDifficulty}
              />
            </div>
          </Card>

          <Card>
            <h2 className="caption">3 &middot; Resources</h2>
            <div className="mt-4 flex flex-col gap-7 sm:flex-row">
              <ResourceSlider label="CPU cores" value={cpu} limits={LIMITS.cpu} onChange={setCpu} />
              <ResourceSlider label="RAM" unit=" GB" value={ramGb} limits={LIMITS.ramGb} onChange={setRamGb} />
              <ResourceSlider label="Disk" unit=" GB" value={diskGb} limits={LIMITS.diskGb} onChange={setDiskGb} />
            </div>
          </Card>
        </div>

        <Card className="flex w-full flex-none flex-col gap-3.5 xl:w-[340px]">
          <h2 className="caption">Summary</h2>
          <SummaryRow label="Game">
            Minecraft ({capitalize(software)} {version || "…"})
          </SummaryRow>
          <SummaryRow label="Resources">
            {cpu} CPU &middot; {ramGb} GB &middot; {diskGb} GB
          </SummaryRow>
          <SummaryRow label="Port">
            <span className="font-mono">{GAME_PORT}</span>
          </SummaryRow>
          <p className="mt-1 border-t pt-3.5 text-muted-foreground">
            Installs Java, downloads the server jar, accepts the EULA and starts it automatically.
          </p>
          {problem && (
            <p role="alert" className="text-destructive">
              {problem}
            </p>
          )}
          <Button type="submit" disabled={create.isPending || !version}>
            {create.isPending ? "Creating…" : "Create server"}
          </Button>
          <Button variant="secondary" asChild>
            <Link to="/">Cancel</Link>
          </Button>
        </Card>
      </form>
    </>
  )
}

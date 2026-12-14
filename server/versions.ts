import type { Software } from "../shared/types.ts"
import { HttpError } from "./http.ts"

const PAPER = "https://fill.papermc.io/v3/projects/paper"
const FABRIC = "https://meta.fabricmc.net/v2/versions"
const FORGE_PROMOS = "https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json"
const FORGE_MAVEN = "https://maven.minecraftforge.net/net/minecraftforge/forge"
const MOJANG = "https://launchermeta.mojang.com/mc/game/version_manifest_v2.json"

const CACHE_MS = 30 * 60_000
const cache = new Map<string, { at: number; value: Promise<unknown> }>()

function getJson<T>(url: string): Promise<T> {
  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as Promise<T>
  const value = fetch(url, { headers: { "User-Agent": "BlockHost/0.1" }, signal: AbortSignal.timeout(15_000) }).then(
    (res) => {
      if (!res.ok) throw new HttpError(502, `${new URL(url).host} answered ${res.status}. Try again later.`)
      return res.json()
    },
  )
  cache.set(url, { at: Date.now(), value })
  value.catch(() => cache.delete(url))
  return value as Promise<T>
}

interface Manifest {
  versions: { id: string; type: string; url: string }[]
}

/** 1.17 is the oldest version whose Forge and Java setup the installer handles. */
export function isSupported(version: string) {
  const match = version.match(/^(\d+)\.(\d+)(\.\d+)?$/)
  return !!match && (Number(match[1]) > 1 || Number(match[2]) >= 17)
}

/** Versions that can be installed, newest first. */
export async function listVersions(software: Software): Promise<string[]> {
  const manifest = await getJson<Manifest>(MOJANG)
  const releases = manifest.versions.filter((v) => v.type === "release" && isSupported(v.id)).map((v) => v.id)
  if (software === "vanilla") return releases

  let available: Set<string>
  if (software === "paper") {
    const { versions } = await getJson<{ versions: Record<string, string[]> }>(PAPER)
    available = new Set(Object.values(versions).flat())
  } else if (software === "fabric") {
    const games = await getJson<{ version: string; stable: boolean }[]>(`${FABRIC}/game`)
    available = new Set(games.filter((g) => g.stable).map((g) => g.version))
  } else {
    const { promos } = await getJson<{ promos: Record<string, string> }>(FORGE_PROMOS)
    available = new Set(Object.keys(promos).map((key) => key.replace(/-(latest|recommended)$/, "")))
  }
  return releases.filter((v) => available.has(v))
}

export interface Download {
  java: number
  url: string
  checksum: { type: "sha1" | "sha256"; value: string } | null
  /** Set for Forge, whose download is an installer rather than the server itself. */
  forge: string | null
}

const javaPackage = (major: number) => (major <= 17 ? 17 : major <= 21 ? 21 : major)

export async function resolveDownload(software: Software, version: string): Promise<Download> {
  const manifest = await getJson<Manifest>(MOJANG)
  const entry = manifest.versions.find((v) => v.id === version)
  if (!entry) throw new HttpError(400, `Minecraft ${version} does not exist.`)
  const details = await getJson<{
    javaVersion: { majorVersion: number }
    downloads: { server: { url: string; sha1: string } }
  }>(entry.url)
  const java = javaPackage(details.javaVersion.majorVersion)

  if (software === "vanilla") {
    const { url, sha1 } = details.downloads.server
    return { java, url, checksum: { type: "sha1", value: sha1 }, forge: null }
  }
  if (software === "paper") {
    const build = await getJson<{ downloads: Record<string, { url: string; checksums: { sha256: string } }> }>(
      `${PAPER}/versions/${version}/builds/latest`,
    )
    const jar = build.downloads["server:default"]
    if (!jar) throw new HttpError(502, `Paper has no download for ${version}.`)
    return { java, url: jar.url, checksum: { type: "sha256", value: jar.checksums.sha256 }, forge: null }
  }
  if (software === "fabric") {
    const [loaders, installers] = await Promise.all([
      getJson<{ version: string; stable: boolean }[]>(`${FABRIC}/loader`),
      getJson<{ version: string; stable: boolean }[]>(`${FABRIC}/installer`),
    ])
    const loader = loaders.find((l) => l.stable)
    const installer = installers.find((i) => i.stable)
    if (!loader || !installer) throw new HttpError(502, "Fabric has no stable loader right now.")
    const url = `${FABRIC}/loader/${version}/${loader.version}/${installer.version}/server/jar`
    return { java, url, checksum: null, forge: null }
  }
  const { promos } = await getJson<{ promos: Record<string, string> }>(FORGE_PROMOS)
  const build = promos[`${version}-recommended`] ?? promos[`${version}-latest`]
  if (!build) throw new HttpError(400, `Forge has no build for ${version}.`)
  const forge = `${version}-${build}`
  return { java, url: `${FORGE_MAVEN}/${forge}/forge-${forge}-installer.jar`, checksum: null, forge }
}

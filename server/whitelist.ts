import type { Whitelist } from "../shared/types.ts"
import { GAME_DIR } from "./install-script.ts"

/** Prints the setting, then the list. The list does not exist until the game first starts. */
export const READ_WHITELIST = `cd ${GAME_DIR} && { grep '^white-list=' server.properties; cat whitelist.json 2>/dev/null || echo '[]'; }`

/** Throws when the game was in the middle of writing the file. */
export function parseWhitelist(output: string): Whitelist {
  const entries = JSON.parse(output.slice(output.indexOf("["))) as { name: string }[]
  return {
    enabled: /^white-list=true\s*$/m.test(output),
    players: entries.map((entry) => entry.name).sort((a, b) => a.localeCompare(b)),
  }
}

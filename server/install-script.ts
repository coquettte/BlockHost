import type { ServerSpec } from "../shared/types.ts"
import { GAME_PORT } from "../shared/types.ts"
import type { Download } from "./versions.ts"

export const GAME_DIR = "/opt/minecraft"
export const CONSOLE_PIPE = `${GAME_DIR}/console.in`
export const LOG_FILE = `${GAME_DIR}/logs/latest.log`

/** Quotes a value for sh. */
export const quote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`

/** Java gets three quarters of the container; the JVM itself and Alpine need the rest. */
export const heapMb = (ramGb: number) => Math.floor(ramGb * 1024 * 0.75)

const SERVICE = `#!/sbin/openrc-run
name="Minecraft server"
command="${GAME_DIR}/start.sh"
command_user="minecraft:minecraft"
command_background=true
directory="${GAME_DIR}"
pidfile="/run/minecraft.pid"
output_log="${GAME_DIR}/stdout.log"
error_log="${GAME_DIR}/stdout.log"

depend() { need net; }

# Ask the game to save and quit before falling back to killing it.
stop() {
  ebegin "Stopping Minecraft server"
  pid=$(cat "$pidfile" 2>/dev/null)
  timeout 3 sh -c 'echo stop > ${CONSOLE_PIPE}'
  i=0
  while [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && [ $i -lt 45 ]; do sleep 1; i=$((i + 1)); done
  start-stop-daemon --stop --quiet --oknodo --retry 5 --pidfile "$pidfile"
  eend $?
}
`

/** The script that runs inside a fresh Alpine container. */
export function installScript(spec: ServerSpec, download: Download) {
  const properties = [
    `server-port=${GAME_PORT}`,
    `motd=${spec.name}`,
    `max-players=${spec.maxPlayers}`,
    `gamemode=${spec.gamemode}`,
    `difficulty=${spec.difficulty}`,
  ].join("\n")

  const launch = download.forge
    ? `@user_jvm_args.txt @libraries/net/minecraftforge/forge/${download.forge}/unix_args.txt nogui`
    : "@user_jvm_args.txt -jar server.jar nogui"
  // Opening the pipe for reading and writing keeps it from closing between commands.
  const start = `#!/bin/sh
cd ${GAME_DIR} || exit 1
exec 3<>${CONSOLE_PIPE}
exec java ${launch} <&3
`

  return `set -eu
main() {
  echo "Waiting for the network"
  if ! grep -q '/community$' /etc/apk/repositories; then
    sed -n 's#/main$#/community#p' /etc/apk/repositories > /tmp/community
    cat /tmp/community >> /etc/apk/repositories
  fi
  tries=0
  until apk update --quiet; do
    tries=$((tries + 1))
    if [ $tries -ge 15 ]; then echo "The container has no internet access"; exit 1; fi
    sleep 2
  done

  echo "Installing Java ${download.java}"
  apk add --quiet --no-progress openjdk${download.java}-jre-headless curl
  adduser -D -H -h ${GAME_DIR} minecraft
  mkdir -p ${GAME_DIR}/logs
  cd ${GAME_DIR}

  echo ${quote(`Downloading ${spec.software} ${spec.version}`)}
  curl -fsSL --retry 3 -o download.jar ${quote(download.url)}
${download.checksum ? `  echo ${quote(`${download.checksum.value}  download.jar`)} | ${download.checksum.type}sum -c -\n` : ""}
${
  download.forge
    ? `  echo "Running the Forge installer, this takes a few minutes"
  java -jar download.jar --installServer > forge-install.log 2>&1 || { tail -n 20 forge-install.log; exit 1; }
  rm -f download.jar`
    : "  mv download.jar server.jar"
}

  echo "Writing settings"
  echo "eula=true" > eula.txt
  printf '%s\\n' ${quote(properties)} > server.properties
  printf '%s\\n' ${quote(`-Xms${heapMb(spec.ramGb)}M\n-Xmx${heapMb(spec.ramGb)}M`)} > user_jvm_args.txt
  printf '%s' ${quote(start)} > start.sh
  printf '%s' ${quote(SERVICE)} > /etc/init.d/minecraft
  chmod 755 start.sh /etc/init.d/minecraft
  mkfifo -m 600 ${CONSOLE_PIPE}
  touch ${LOG_FILE}
  chown -R minecraft:minecraft ${GAME_DIR}

  echo "Starting the server"
  rc-update add minecraft default
  rc-service minecraft start
}
main </dev/null
`
}

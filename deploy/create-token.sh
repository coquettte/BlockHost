#!/bin/sh
# Run on the Proxmox host: sh create-token.sh <panel container id>
# Creates the panel's API token and writes it into the panel's .env without showing it.
set -eu
panel="$1"
pveum user token add blockhost@pve panel --privsep 0 --output-format json |
  python3 -c 'import json, sys; print(json.load(sys.stdin)["value"])' |
  pct exec "$panel" -- sh -c '
    read -r secret
    [ -n "$secret" ] || { echo "No token was created."; exit 1; }
    sed -i "s|^PVE_TOKEN_SECRET=.*|PVE_TOKEN_SECRET=$secret|" /blockhost/.env
    rc-service blockhost restart'
echo "Token saved and panel restarted."

# BlockHost

A web panel for running Minecraft servers in Alpine Linux containers on your own Proxmox host.

React, Vite and shadcn/ui in `src/`, a Bun API with SQLite in `server/`, and types used by both in `shared/`.

## Try it without Proxmox

```
npm install
npm run dev
```

Open http://localhost:5173. The terminal prints a setup code for creating the first admin account.
Containers are simulated until you set `HOST_MODE=proxmox`.

## Connect it to Proxmox

These steps assume the panel runs in its own Alpine container on the Proxmox host, with the project in `/blockhost`.
Change node, storage and zone names to match yours.

1. On the host, download an Alpine template (`pveam available --section system`) and put its name in `PVE_TEMPLATE`.

2. On the host, create a user that can only manage containers in its own pool:

   ```
   pveum pool add blockhost
   pveum user add blockhost@pve
   pveum acl modify /pool/blockhost --users blockhost@pve --roles PVEVMAdmin
   pveum acl modify /nodes/<node> --users blockhost@pve --roles PVEAuditor
   pveum acl modify /storage/local --users blockhost@pve --roles PVEDatastoreUser
   pveum acl modify /storage/<storage> --users blockhost@pve --roles PVEDatastoreUser
   pveum acl modify /sdn/zones/localnetwork --users blockhost@pve --roles PVESDNUser
   ```

3. Proxmox has no API for running commands inside a container, so installs and the console use SSH. Copy
   `deploy/blockhost-exec` to `/usr/local/sbin/` on the host and make it executable. Create a key for the panel and
   add it to `/root/.ssh/authorized_keys` like this:

   ```
   from="<panel ip>",restrict,command="/usr/local/sbin/blockhost-exec" ssh-ed25519 AAAA... blockhost-panel
   ```

   The key then only works inside containers the panel created. **Without the `command=` part it is full root access
   to the host.**

4. In the panel container, install `nodejs npm libstdc++ libgcc openssh-client-default`, then run `npm ci` and
   `npm run build`. Add the host to `/etc/ssh/ssh_known_hosts`, copy `/etc/pve/pve-root-ca.pem` over for
   `PVE_CA_FILE`, and fill in `.env` from `.env.example`.

5. Install `deploy/blockhost.initd` as `/etc/init.d/blockhost`. It runs as a `blockhost` user, which must own
   `data/`, `.env` and the key.

6. On the host, run `deploy/create-token.sh <panel container id>`. It creates the API token, saves it in `.env` and
   starts the panel.

Game containers get their address by DHCP, and the panel connects to them on port 25565 to see who is online.
The log, including the first setup code, is in `/var/log/blockhost.log`.

## Run it for real

```
npm run build
npm start
```

This serves the site and the API together on port 3000. Set `PANEL_HOST=0.0.0.0` to reach it from other machines.
Put HTTPS in front before exposing it to the internet, set `COOKIE_SECURE=1`, and have the proxy pass the original
`Host` header.

## Adding another game

`server/install-script.ts` holds everything Minecraft-specific that runs in a container, and `server/versions.ts`
finds the downloads. A second game needs its own version of both, plus a status check like `server/ping.ts`.

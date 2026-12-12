# Deployment — flipperinfinite.hubrisnetwork.com

Host: `ubuntu@145.241.216.177` (Oracle Cloud, Ubuntu 24.04)
Reverse proxy: Traefik v3 (file provider, `dynamic.yml`)
Origin: `nginx:alpine` container serving the static site

## Layout on the server

```
/opt/docker/flipper-infinite/
├── docker-compose.yml
└── site/                 # contents of this repo's docs/
/opt/docker/traefik/
├── traefik.yml           # static config (entrypoints, ACME)
└── dynamic.yml           # routers + services
```

## Traefik router + service

Add to `/opt/docker/traefik/dynamic.yml`:

```yaml
http:
  routers:
    flipper-infinite:
      rule: Host(`flipperinfinite.hubrisnetwork.com`)
      entryPoints:
      - websecure
      service: flipper-infinite
      tls:
        certResolver: letsencrypt

  services:
    flipper-infinite:
      loadBalancer:
        servers:
        - url: http://flipper-infinite:80
```

The router goes **before** the `services:` key, the service **before**
`serversTransports:` — both are nested under `http:`.

## Redeploy

```bash
# 1. push the site
scp -r docs/. ubuntu@145.241.216.177:fi-upload/
ssh ubuntu@145.241.216.177 '
  sudo cp -r ~/fi-upload/. /opt/docker/flipper-infinite/site/ &&
  chown -R root:root /opt/docker/flipper-infinite/site'

# 2. static files need no restart — nginx serves them from the bind mount
```

## Gotcha: editing dynamic.yml requires a Traefik restart

Traefik mounts `dynamic.yml` as a **single-file bind mount**:

```yaml
- ./dynamic.yml:/etc/traefik/dynamic.yml:ro
```

Replacing that file (`mv`, editors that write-then-rename) changes the inode,
and the container keeps pointing at the **old** inode. The file-provider
`watch` never fires, and Traefik keeps serving the old routes — new hosts 404.

After any change to `dynamic.yml`:

```bash
cd /opt/docker/traefik && sudo docker compose restart traefik
```

Editing in place (`sudo tee dynamic.yml`) avoids this, because the inode is
preserved.

## DNS

```
flipperinfinite.hubrisnetwork.com   A   145.241.216.177
```

Currently proxied through Cloudflare (orange cloud). TLS terminates at
Cloudflare; Origin pulls a Let's Encrypt certificate via HTTP-01
(`certResolver: letsencrypt`, entrypoint `web`).

## Operational note

If `docker ps` hangs and load average climbs while CPUs idle, the daemon is
wedged — a full `sudo reboot` cleared it once. `systemctl restart docker`
alone timed out.

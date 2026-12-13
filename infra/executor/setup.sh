#!/usr/bin/env bash
# Provision a fresh Ubuntu 24.04 VM as the code executor.
# Run as root, once, WITH internet access (it installs packages). Afterwards run lockdown.sh.
#
#   sudo EXECUTOR_DOMAIN=run.example.com bash setup.sh
#
# What you get:
#   Piston (Docker, bound to 127.0.0.1:2000)  → python, node, gcc (c++), java
#   Redis  (127.0.0.1:6379, no persistence of results beyond the queue)
#   executor service (systemd, 127.0.0.1:8080) → deployed later by deploy.sh
#   Caddy  (TLS on 443) → proxies to the executor service
set -euo pipefail

: "${EXECUTOR_DOMAIN:?Set EXECUTOR_DOMAIN to the DNS name that points at this VM}"
[ "$(id -u)" -eq 0 ] || { echo "run as root" >&2; exit 1; }

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl jq gnupg redis-server iptables-persistent unattended-upgrades \
  debian-keyring debian-archive-keyring apt-transport-https

# --- Node (service runtime) ---
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs

# --- Docker ---
curl -fsSL https://get.docker.com | sh

# --- Caddy ---
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt-get update
apt-get install -y caddy

# --- Redis: loopback only, no persistence (queued code is not worth keeping across a reboot) ---
sed -i 's/^bind .*/bind 127.0.0.1 -::1/; s/^protected-mode .*/protected-mode yes/' /etc/redis/redis.conf
sed -i 's/^save .*/# &/' /etc/redis/redis.conf
grep -q '^appendonly no' /etc/redis/redis.conf || echo 'appendonly no' >> /etc/redis/redis.conf
systemctl enable --now redis-server
systemctl restart redis-server

# --- Piston ---
# Limits Piston enforces for every job. Keep these in step with lib/executor/protocol.ts:
#  - max_run_timeout: a Python/JS submission runs ALL its tests in one job (up to 100 x 3 s + slack).
#  - output_max_size: the harness prints one JSON line with every test's result.
#  - max_process_count / max_file_size / memory: per job, enforced by isolate.
mkdir -p /opt/piston
OVERRIDES='{
  "python":     {"max_run_timeout": 320000, "output_max_size": 8000000, "max_process_count": 64, "max_file_size": 10000000},
  "javascript": {"max_run_timeout": 320000, "output_max_size": 8000000, "max_process_count": 64, "max_file_size": 10000000},
  "java":       {"max_run_timeout": 10000,  "output_max_size": 200000,  "max_process_count": 64, "max_file_size": 10000000},
  "c++":        {"max_run_timeout": 10000,  "output_max_size": 200000,  "max_process_count": 64, "max_file_size": 10000000}
}'
docker rm -f piston_api 2>/dev/null || true
docker run --privileged -d --restart unless-stopped --name piston_api \
  -p 127.0.0.1:2000:2000 \
  -v /opt/piston:/piston \
  --tmpfs /piston/jobs:exec \
  -e PISTON_DISABLE_NETWORKING=true \
  -e PISTON_LIMIT_OVERRIDES="$(echo "$OVERRIDES" | jq -c .)" \
  ghcr.io/engineer-man/piston

echo "waiting for Piston..."
for _ in $(seq 1 60); do curl -fs http://127.0.0.1:2000/api/v2/runtimes >/dev/null && break; sleep 2; done

# Install the newest version of each language package.
for pkg in python node gcc java; do
  ver="$(curl -fs http://127.0.0.1:2000/api/v2/packages | jq -r --arg p "$pkg" '[.[] | select(.language==$p)] | sort_by(.language_version | split(".") | map(tonumber? // 0)) | last | .language_version')"
  echo "installing $pkg $ver"
  curl -fs -X POST http://127.0.0.1:2000/api/v2/packages -H 'Content-Type: application/json' \
    -d "{\"language\":\"$pkg\",\"version\":\"$ver\"}"
  echo
done
curl -fs http://127.0.0.1:2000/api/v2/runtimes | jq -r '.[] | "\(.language) \(.version)"'

# --- Executor service user and folder ---
id executor >/dev/null 2>&1 || useradd --system --home /opt/executor --shell /usr/sbin/nologin executor
mkdir -p /opt/executor
chown executor:executor /opt/executor
install -m 0644 "$(dirname "$0")/executor.service" /etc/systemd/system/executor.service

if [ ! -f /etc/executor.env ]; then
  umask 077
  cat > /etc/executor.env <<ENV
EXECUTOR_SECRET=$(openssl rand -hex 32)
PISTON_URL=http://127.0.0.1:2000/api/v2
REDIS_URL=redis://127.0.0.1:6379
EXECUTOR_HOST=127.0.0.1
EXECUTOR_PORT=8080
EXECUTOR_CONCURRENCY=4
EXECUTOR_MAX_PENDING=200
ENV
  chown root:executor /etc/executor.env
  chmod 0640 /etc/executor.env
  echo "Generated /etc/executor.env. Copy EXECUTOR_SECRET from it into the app's env (Vercel)."
fi
systemctl daemon-reload
systemctl enable executor

# --- Caddy: TLS in front of the service ---
sed "s/{\$EXECUTOR_DOMAIN}/$EXECUTOR_DOMAIN/" "$(dirname "$0")/Caddyfile" > /etc/caddy/Caddyfile
systemctl enable --now caddy
systemctl reload caddy

echo
echo "Done. Next: (1) from your Mac run infra/executor/deploy.sh <user@host>,"
echo "(2) run lockdown.sh on the VM, (3) pnpm executor:security from your Mac."

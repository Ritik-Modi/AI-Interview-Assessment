#!/usr/bin/env bash
# Build the executor on your Mac and push it to the VM.
#   infra/executor/deploy.sh ubuntu@run.example.com
# Needs outbound internet on the VM for `npm install`, so run it BEFORE lockdown.sh,
# or run `lockdown.sh off` first and `lockdown.sh` again afterwards.
set -euo pipefail
TARGET="${1:?usage: deploy.sh user@host}"
cd "$(dirname "$0")/../.."
pnpm executor:build
rsync -az --delete executor/dist/ "$TARGET:/tmp/executor-dist/"
ssh "$TARGET" 'set -e
  sudo rsync -a --delete --exclude node_modules /tmp/executor-dist/ /opt/executor/
  cd /opt/executor && sudo npm install --omit=dev --no-audit --no-fund
  sudo chown -R executor:executor /opt/executor
  sudo systemctl restart executor
  sleep 2
  curl -fs http://127.0.0.1:8080/healthz && echo'

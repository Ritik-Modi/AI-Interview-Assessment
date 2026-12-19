#!/usr/bin/env bash
# Build the voice worker on your Mac and push it to the voice VM.
#   infra/agent/deploy.sh ubuntu@voice.example.com
# Running interviews finish first: systemd stops the worker with SIGTERM and
# it drains (up to 30 minutes) before the new build starts.
set -euo pipefail
TARGET="${1:?usage: deploy.sh user@host}"
cd "$(dirname "$0")/../.."
pnpm agent:build
rsync -az --delete agent/dist/ "$TARGET:/tmp/agent-dist/"
ssh "$TARGET" 'set -e
  sudo rsync -a --delete --exclude node_modules --exclude .cache /tmp/agent-dist/ /opt/agent/
  cd /opt/agent && sudo npm install --omit=dev --no-audit --no-fund
  sudo mkdir -p /opt/agent/.cache
  sudo chown -R agent:agent /opt/agent
  # Turn-detector model files (about 470 MB; skipped when already cached).
  sudo -u agent env HOME=/opt/agent node main.mjs download-files --log-level info >/dev/null
  sudo systemctl restart interviewai-agent
  sleep 8
  sudo systemctl is-active interviewai-agent
  curl -fs -m 5 http://127.0.0.1:8081/ && echo " (worker healthy)"
  sudo journalctl -u interviewai-agent -n 20 --no-pager | grep -E "registered worker|ERROR" || true'

#!/usr/bin/env bash
# Provision a fresh Ubuntu 24.04 VM in Mumbai as the voice worker (agent/).
# Run as root, once:
#
#   sudo bash setup.sh
#
# What you get:
#   Node 22, a system user "agent", /opt/agent (code, deployed by deploy.sh),
#   /etc/interviewai-agent.env (secrets, filled in by you), a systemd unit,
#   and a firewall that allows SSH in and nothing else. The worker only makes
#   outbound connections (LiveKit Cloud, ElevenLabs, the LLM, Neon), so no
#   inbound port is needed.
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "run as root" >&2; exit 1; }

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl gnupg rsync ufw unattended-upgrades

# --- Node (worker runtime) ---
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs

# --- Service user and folders ---
# The turn-detector model files live in /opt/agent/.cache (HOME), about 470 MB.
id agent >/dev/null 2>&1 || useradd --system --home /opt/agent --shell /usr/sbin/nologin agent
mkdir -p /opt/agent
chown agent:agent /opt/agent
install -m 0644 "$(dirname "$0")/agent.service" /etc/systemd/system/interviewai-agent.service

if [ ! -f /etc/interviewai-agent.env ]; then
  umask 077
  cat > /etc/interviewai-agent.env <<'ENV'
# Voice worker settings. Same names as .env.example; fill in every empty value.
NODE_ENV=production
# Neon pooled connection string (the app's production DATABASE_URL).
DATABASE_URL=
# LiveKit Cloud project (Settings → Keys).
LIVEKIT_URL=
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=
# ElevenLabs (STT and TTS).
ELEVENLABS_API_KEY=
# Interviewer model: keys for the provider(s) the AI_MODEL_* values point at.
GROQ_API_KEY=
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
AI_MODEL_INTERVIEW=
AI_MODEL_SUMMARY=
AI_MODEL_PARSE=
ENV
  chown root:agent /etc/interviewai-agent.env
  chmod 0640 /etc/interviewai-agent.env
  echo "Created /etc/interviewai-agent.env. Fill it in before the first deploy."
fi
systemctl daemon-reload
systemctl enable interviewai-agent

# --- Firewall: SSH in, everything out ---
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw --force enable

echo
echo "Done. Next: (1) fill in /etc/interviewai-agent.env,"
echo "(2) from your Mac run infra/agent/deploy.sh <user@host>."

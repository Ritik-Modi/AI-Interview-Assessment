#!/usr/bin/env bash
# Firewall for the executor VM: no egress, and only the app can reach the API.
#
#   sudo ADMIN_CIDR=203.0.113.7/32 APP_CIDRS="76.76.21.0/24" bash lockdown.sh
#   sudo ADMIN_CIDR=... APP_CIDRS=any bash lockdown.sh      # see the note on Vercel below
#   sudo bash lockdown.sh off                                # open up for maintenance
#
# INPUT   drop all; allow ssh from ADMIN_CIDR; allow 443 from APP_CIDRS.
# OUTPUT  drop all; allow loopback and replies; allow only what Caddy (certificate
#         renewal), DNS resolution and time sync need, by user id. Submitted code runs
#         in Docker and never gets these exceptions.
# DOCKER  drop everything Docker containers try to send outside Docker, so even if a
#         submission escaped isolate's network namespace it still has no route out.
#
# Vercel note: Vercel functions have no fixed IPs unless you buy Static IPs. Without them
# use APP_CIDRS=any. 443 is then open to the internet and EXECUTOR_SECRET (32+ chars) is
# the only gate. Piston (2000) and Redis (6379) are never exposed either way.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "run as root" >&2; exit 1; }

reset() {
  for t in INPUT OUTPUT FORWARD; do iptables -P "$t" ACCEPT; done
  iptables -F INPUT; iptables -F OUTPUT
  iptables -D DOCKER-USER -j INTERNAL-DROP 2>/dev/null || true
  iptables -F INTERNAL-DROP 2>/dev/null || true
  iptables -X INTERNAL-DROP 2>/dev/null || true
}

if [ "${1:-}" = "off" ]; then reset; netfilter-persistent save >/dev/null; echo "firewall open"; exit 0; fi

: "${ADMIN_CIDR:?Set ADMIN_CIDR to the address you ssh from, e.g. 203.0.113.7/32}"
: "${APP_CIDRS:?Set APP_CIDRS to a comma-separated list of CIDRs, or 'any'}"
[ "$APP_CIDRS" != "any" ] || echo "WARNING: port 443 will be open to the internet; the secret is the only gate."

reset

# ---- INPUT ----
iptables -A INPUT -i lo -j ACCEPT
iptables -A INPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
# Containers never open connections to the host (replies to the host's own calls are allowed above).
iptables -A INPUT -i docker0 -j DROP
iptables -A INPUT -i br+ -j DROP
iptables -A INPUT -p tcp --dport 22 -s "$ADMIN_CIDR" -j ACCEPT
if [ "$APP_CIDRS" = "any" ]; then
  iptables -A INPUT -p tcp --dport 443 -j ACCEPT
else
  IFS=',' read -ra cidrs <<< "$APP_CIDRS"
  for c in "${cidrs[@]}"; do iptables -A INPUT -p tcp --dport 443 -s "$c" -j ACCEPT; done
fi
iptables -P INPUT DROP

# ---- OUTPUT ----
iptables -A OUTPUT -o lo -j ACCEPT
# Host -> containers. The executor's 127.0.0.1:2000 is DNATed to Piston's container address
# on docker0, so without this the service can't reach Piston. Containers still can't get out:
# INTERNAL-DROP below and the INPUT policy cover the other direction.
iptables -A OUTPUT -o docker0 -j ACCEPT
iptables -A OUTPUT -o br+ -j ACCEPT
iptables -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
iptables -A OUTPUT -m owner --uid-owner caddy -p tcp -m multiport --dports 80,443 -j ACCEPT
for u in systemd-resolve; do
  id "$u" >/dev/null 2>&1 && iptables -A OUTPUT -m owner --uid-owner "$u" -p udp --dport 53 -j ACCEPT \
    && iptables -A OUTPUT -m owner --uid-owner "$u" -p tcp --dport 53 -j ACCEPT
done
id systemd-timesync >/dev/null 2>&1 && iptables -A OUTPUT -m owner --uid-owner systemd-timesync -p udp --dport 123 -j ACCEPT
iptables -P OUTPUT DROP

# ---- Docker: nothing leaves the Docker networks ----
iptables -N INTERNAL-DROP
iptables -A INTERNAL-DROP -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN
iptables -A INTERNAL-DROP -s 172.16.0.0/12 ! -d 172.16.0.0/12 -j DROP
iptables -I DOCKER-USER -j INTERNAL-DROP

# IPv6: nothing in, nothing out except loopback.
ip6tables -F INPUT; ip6tables -F OUTPUT
ip6tables -A INPUT -i lo -j ACCEPT; ip6tables -A OUTPUT -o lo -j ACCEPT
ip6tables -A INPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
ip6tables -P INPUT DROP; ip6tables -P OUTPUT DROP; ip6tables -P FORWARD DROP

netfilter-persistent save >/dev/null
echo "firewall on. Verify: curl -m 5 https://example.com should fail for any user except caddy."

# Executor VM

Runs untrusted code for the coding round. The app never talks to Piston directly in production: it
calls our executor service (`executor/`), which queues the work and drives Piston on the same VM.

```
Vercel app ──HTTPS + Bearer secret──▶ Caddy :443 ──▶ executor service 127.0.0.1:8080
                                                        │ BullMQ on Redis 127.0.0.1:6379
                                                        ▼
                                                     Piston 127.0.0.1:2000 (Docker, isolate)
```

Only Caddy listens on a public address. Piston and Redis bind to loopback.

## What Ritik does (the 👤 part)

1. Create the VM: Ubuntu 24.04, 2 vCPU and 4 GB RAM or more, region **BLR1 (DigitalOcean)** or **ap-south-1 (AWS)**. Add your SSH key. Nothing else runs on it.
2. Point a DNS name (for example `run.<your domain>`) at its public IP.
3. Tell the thread the SSH user and host, or run the steps below yourself.

## Steps

```bash
# 1. On the VM, as root, with internet access:
scp -r infra/executor ubuntu@<host>:/tmp/executor-infra
ssh ubuntu@<host> 'sudo EXECUTOR_DOMAIN=run.example.com bash /tmp/executor-infra/setup.sh'
#    Prints the installed language runtimes. Generates /etc/executor.env with EXECUTOR_SECRET.

# 2. From your Mac, build and deploy the service (still needs internet on the VM for npm):
infra/executor/deploy.sh ubuntu@<host>

# 3. Lock the VM down. No internet access from here on.
ssh ubuntu@<host> 'sudo ADMIN_CIDR=<your ip>/32 APP_CIDRS=any bash /tmp/executor-infra/lockdown.sh'

# 4. Put the app's env in Vercel (Production and Preview):
#    EXECUTOR_URL=https://run.example.com   EXECUTOR_SECRET=<from /etc/executor.env>

# 5. Run the security suite from your Mac (set the same two vars in .env.local first):
EXECUTOR_PROBE_HOST=<vm public ip> pnpm executor:security --notes
```

`APP_CIDRS=any` is the default because Vercel has no fixed outbound IPs without the paid Static IPs
add-on. With it, port 443 is public and `EXECUTOR_SECRET` is the only gate, so keep it at 32+ random
characters and rotate it if it leaks. If you buy Static IPs, pass those CIDRs instead and 443 is
closed to everyone else.

On AWS with a home IP that changes (Jio), run lockdown with `ADMIN_CIDR=0.0.0.0/0` and limit SSH in
the security group instead (22 from your IP only, 443 from anywhere, nothing else). When SSH times
out, set the 22 rule to **My IP** again. Without a domain, `<ip with dashes>.sslip.io` works as
`EXECUTOR_DOMAIN` (the current VM uses `52-63-125-39.sslip.io`).

## Why it is safe

- Piston runs each job in `isolate` (namespaces and cgroups) with networking disabled, inside a privileged Docker container. The container is the disposable part: the VM holds nothing else of value.
- `lockdown.sh` drops all VM egress except what Caddy needs for certificate renewal and DNS and time sync (by user id), and drops anything a Docker container sends outside Docker.
- The service runs as an unprivileged user with a hardened systemd unit. Submitted code never runs in the service's process.
- Limits: 3 s per test (wall and CPU), 256 MB memory, 64 KB output per test, 64 KB of source, 100 tests and 4 MB of stdin per request, 10 MB files, 64 processes per job. They are set in `lib/executor/protocol.ts` and in the Piston overrides in `setup.sh`; change both together.
- Python and JavaScript submissions run all their tests in one Piston job through a harness (`executor/harness/`). After 3 limit hits the harness stops and marks the rest as over the limit. C++ and Java make one Piston call per test, because Piston compiles on every call; the first test compiles and a compile error ends the run.

## Weekly rebuild

Treat the VM as disposable. Every week (put a recurring reminder in your calendar):

1. Create a new VM and run steps 1 to 3 on it.
2. Run `pnpm executor:security` against it. All cases must pass.
3. Switch `EXECUTOR_URL` in Vercel to the new host (or move the DNS record), redeploy, then delete the old VM.

Between rebuilds, `unattended-upgrades` applies security patches. Re-pull the Piston image
(`docker pull ghcr.io/engineer-man/piston`) only as part of a rebuild, then re-run the suite.

## Operations

- Piston runs with two small patches to its own code (`/opt/piston-patch/`, mounted over the image; see `setup.sh`): an 8 MB request limit instead of 100 KB, and stdin no longer cut off at 64 KB. Without them, Submit fails on problems with large hidden tests. `setup.sh` re-applies them on every rebuild and stops if upstream code changed.

- Logs: `journalctl -u executor -f`. The service logs errors only and never code or stdin.
- Health: `curl https://<domain>/healthz` returns `{"ok":true}`.
- A full queue answers 429 (default 200 waiting). The app shows "Code runner is unavailable right now".
- Verify the Piston limit overrides took effect: `curl -s localhost:2000/api/v2/runtimes` on the VM, then run the security suite. If a Python submission with many tests fails with a Piston 400 about `run_timeout`, the `run_timeout` override was not applied. An unknown key in `PISTON_LIMIT_OVERRIDES` makes Piston exit on start with "Failed to parse the overrides" (`docker logs piston_api`).
- Local development without the VM: run Piston yourself and set `PISTON_URL`, or `pnpm tsx executor/dev/fake-piston.ts` (python and javascript, **not a sandbox**) plus `pnpm executor:dev` to try the service.

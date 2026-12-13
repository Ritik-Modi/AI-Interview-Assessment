# Notes

Running notes that don't belong in the plan or the task list.

## Executor (T4)

### Security suite status

`pnpm executor:security` (BUILD-PLAN-v2 §10.3, 20 cases) has **not been run against a real VM yet**: the VM does not exist.
Run it after provisioning (`infra/executor/README.md`) with `--notes` and the results are appended below.

What was checked without a VM, against a local fake Piston (no sandbox) through the built service and a
real Redis queue: infinite loop kill, 100 MB stdout cap, `sleep 999` kill, 1 MB source rejection, 50 concurrent
submissions with none lost, and secret checks. The harness, queue, auth and client code are covered by unit tests.
The network, filesystem, memory, fork, thread and compile-bomb cases only mean something on the real sandbox.

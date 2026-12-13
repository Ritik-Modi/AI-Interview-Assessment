# Runs one Python program against many stdin inputs inside a single sandbox
# execution. Piston runs this file (main.py); the user's program is solution.py.
#
# stdin  : {"stdins": [...], "timeoutMs": int, "maxOutputBytes": int,
#           "memoryBytes": int, "maxLimitHits": int}
# stdout : JSON list, one {stdout, stderr, exitCode, compileError, limitExceeded} per input.
#
# Each test runs in its own child process with CPU, memory and file-size
# rlimits. stdout/stderr go to temp files capped by RLIMIT_FSIZE, so a program
# that prints 100 MB is killed by SIGXFSZ at the cap instead of filling memory.
import json
import resource
import subprocess
import sys
import tempfile
import time

cfg = json.load(sys.stdin)
cap = int(cfg["maxOutputBytes"])
timeout_s = cfg["timeoutMs"] / 1000.0
mem = int(cfg["memoryBytes"])
max_hits = int(cfg["maxLimitHits"])

# SIGKILL (timeout / OOM), SIGXCPU (CPU limit), SIGXFSZ (file or output limit).
LIMIT_SIGNALS = {-9, -24, -25}


def child_limits():
    cpu = int(timeout_s) + 1
    resource.setrlimit(resource.RLIMIT_CPU, (cpu, cpu + 1))
    resource.setrlimit(resource.RLIMIT_FSIZE, (cap + 1, cap + 1))
    try:
        resource.setrlimit(resource.RLIMIT_AS, (mem, mem))
    except (ValueError, OSError):
        pass


def file_size(f):
    f.seek(0, 2)
    return f.tell()


def read_capped(f):
    f.seek(0)
    return f.read(cap).decode("utf-8", "replace")


def run_one(stdin_text):
    with tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
        try:
            proc = subprocess.Popen(
                [sys.executable, "solution.py"],
                stdin=subprocess.PIPE,
                stdout=out,
                stderr=err,
                preexec_fn=child_limits,
            )
        except OSError as e:
            return {"stdout": "", "stderr": "could not start: %s" % e, "exitCode": None,
                    "compileError": False, "limitExceeded": True}
        timed_out = False
        try:
            proc.communicate(stdin_text.encode("utf-8"), timeout=timeout_s)
        except subprocess.TimeoutExpired:
            timed_out = True
            proc.kill()
            proc.communicate()
        except BrokenPipeError:
            proc.wait()
        code = proc.returncode
        hit = timed_out or code in LIMIT_SIGNALS
        # Python ignores SIGXFSZ, so a runaway writer sees EFBIG instead of dying.
        # A file bigger than the cap means it hit the output limit.
        if file_size(out) > cap or file_size(err) > cap:
            hit = True
        stdout = read_capped(out)
        stderr = read_capped(err)
        # Python reports MemoryError as exit 1 with this text in stderr.
        if "MemoryError" in stderr:
            hit = True
        return {"stdout": stdout, "stderr": stderr, "exitCode": None if timed_out else code,
                "compileError": False, "limitExceeded": hit}


results = []
hits = 0
for s in cfg["stdins"]:
    if hits >= max_hits:
        # Stop burning sandbox time on a program that keeps hitting limits.
        results.append({"stdout": "", "stderr": "skipped after repeated limit hits", "exitCode": None,
                        "compileError": False, "limitExceeded": True})
        continue
    r = run_one(s)
    if r["limitExceeded"]:
        hits += 1
    results.append(r)
sys.stdout.write(json.dumps(results))

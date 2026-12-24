"""Exercise a real interrupted Tirion stage in a disposable target.

Run from the repository root with Node, npm, Omega and Tirion on PATH.
The target and raw logs are retained for inspection; no remote is configured.
"""
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import tempfile
import time
from datetime import datetime, timezone

root = Path(__file__).resolve().parents[1]
run_id = "recovery-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
target = Path(tempfile.mkdtemp(prefix="nightshift-recovery-"))
output = root / "runs" / run_id
output.mkdir(parents=True)
events = output / "recovery-events.jsonl"


def record(event, **details):
    row = {"at": datetime.now(timezone.utc).isoformat(), "event": event, **details}
    with events.open("a") as stream:
        stream.write(json.dumps(row) + "\n")
    print(json.dumps(row), flush=True)


def command(args, cwd):
    subprocess.run(args, cwd=cwd, check=True, stdout=subprocess.DEVNULL)


shutil.copytree(root / "examples/controlled-target", target, dirs_exist_ok=True,
                ignore=shutil.ignore_patterns("node_modules", "coverage", ".git"))
command(["npm", "install", "--save-exact", "picocolors@1.0.0", "--ignore-scripts"], target)
command(["git", "init", "-b", "main"], target)
command(["git", "add", "."], target)
command(["git", "-c", "user.name=Nightshift Demo", "-c", "user.email=demo@example.invalid",
         "commit", "-m", "Seed controlled recovery target"], target)
env = os.environ.copy()
for key in ("ANTHROPIC_API_KEY", "OPENAI_API_KEY"):
    env.pop(key, None)
env.update(WORKSPACE=str(target), RUN_ID=run_id, SONAR_ENABLED="false")
record("target.prepared", target=str(target))

with (output / "console.log").open("w") as log:
    def start():
        return subprocess.Popen(["npm", "run", "nightshift"], cwd=root, env=env,
                                stdout=log, stderr=subprocess.STDOUT, start_new_session=True)

    worker = start()
    record("worker.started", pid=worker.pid)
    deadline = time.monotonic() + 900
    while time.monotonic() < deadline:
        log.flush()
        if "tirion.started" in (output / "events.jsonl").read_text() if (output / "events.jsonl").exists() else False:
            time.sleep(5)
            os.killpg(worker.pid, signal.SIGKILL)
            worker.wait()
            record("worker.interrupted", exitCode=worker.returncode, stage="tirion")
            break
        if worker.poll() is not None:
            raise RuntimeError(f"Worker ended before Tirion started: {worker.returncode}")
        time.sleep(1)
    else:
        os.killpg(worker.pid, signal.SIGTERM)
        worker.wait()
        raise TimeoutError("Tirion stage did not start within 15 minutes")
    resumed = start()
    record("worker.resumed", pid=resumed.pid)
    code = resumed.wait(timeout=3600)
    record("worker.finished", exitCode=code)
    if code:
        raise SystemExit(code)

"""Record local process heartbeats for an already running watch.

Usage: python3 scripts/observe-watch.py runs/watch-<id>/watch-status.json
The observer records process presence, not proof of successful work.
"""
import json
import os
from pathlib import Path
import sys
import time
from datetime import datetime, timezone

status_path = Path(sys.argv[1]).resolve()
status = json.loads(status_path.read_text())
pid = status["processId"]
if not isinstance(pid, int) or pid <= 1:
    raise ValueError("Invalid process ID")
log = status_path.parent / "observer.jsonl"

while True:
    present = True
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        present = False
    except PermissionError:
        present = None
    event = {"at": datetime.now(timezone.utc).isoformat(), "processId": pid,
             "processPresent": present}
    with log.open("a") as stream:
        stream.write(json.dumps(event) + "\n")
    if present is not True:
        break
    time.sleep(60)

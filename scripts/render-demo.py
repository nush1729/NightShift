"""Render a silent, labelled replay from real run evidence and browser captures.

Usage: python3 scripts/render-demo.py
Requires Pillow and ffmpeg. This is an evidence replay, not a live screen recording.
"""
import json
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont, ImageOps

root = Path(__file__).resolve().parents[1]
controlled = root / "runs/evidence-controlled-20261224"
capture = controlled
events = lambda path: [json.loads(line) for line in path.read_text().splitlines()]
recovery_events = events(controlled / "recovery-events.jsonl")
controlled_events = events(controlled / "events.jsonl")

font_path = "/System/Library/Fonts/Supplemental/Arial.ttf"
mono_path = "/System/Library/Fonts/Menlo.ttc"
font = lambda size: ImageFont.truetype(font_path, size)
mono = lambda size: ImageFont.truetype(mono_path, size)


def slide(title, subtitle, lines=(), screenshot=None):
    image = Image.new("RGB", (1280, 720), "#131d35")
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 1280, 8), fill="#65ddbf")
    draw.text((56, 28), "NIGHTSHIFT JANITOR   /   EVIDENCE REPLAY", font=font(18), fill="#91a5fa")
    draw.text((56, 63), title, font=font(40), fill="#ffffff")
    draw.text((58, 120), subtitle, font=font(22), fill="#b9c8e6")
    if screenshot:
        screen = Image.open(screenshot).convert("RGB")
        screen = ImageOps.contain(screen, (1168, 510))
        image.paste(screen, ((1280 - screen.width) // 2, 172))
    else:
        draw.rounded_rectangle((56, 174, 1224, 655), radius=20, fill="#202e4b")
        y = 204
        for line in lines[:9]:
            draw.text((82, y), line[:95], font=mono(20), fill="#dce7ff")
            y += 43
    draw.text((56, 680), "Recorded evidence · timestamps in UTC · no simulated gate results", font=font(16), fill="#a9b8d3")
    return image


def event_lines(rows):
    return [f"{row['at'][11:19]}  {row['event']}" for row in rows
            if row["event"] not in ("target.prepared",)]


patch = (controlled / "tirion.patch").read_text().splitlines()
changes = [line for line in patch if line.startswith(("+", "-")) and not line.startswith(("+++", "---"))]
frames = [
    slide("Shift console", "Saved reports and run status", screenshot=capture / "shift-console.jpg"),
    slide("Live watch", "Observed process presence and elapsed time", screenshot=capture / "live-watch.jpg"),
    slide("Tirion handoff", "Actual controlled run events", event_lines(controlled_events)),
    slide("Reviewed patch", "Selected lines from the recorded Tirion diff", changes),
    slide("Morning handover", "Local checks passed; local Sonar was disabled", screenshot=capture / "controlled-report.jpg"),
    slide("Pull the plug", "A real process was killed and restarted", event_lines(recovery_events)),
    slide("Recovery timeline", "Checkpoint events from the resumed workflow",
          event_lines(events(controlled / "recovery-workflow.jsonl"))[-9:]),
]
capture.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(prefix="nightshift-video-") as temp:
    folder = Path(temp)
    for i, frame in enumerate(frames):
        frame.save(folder / f"{i}.png")
    manifest = folder / "frames.txt"
    manifest.write_text("".join(f"file '{folder / f'{i}.png'}'\nduration 8\n" for i in range(len(frames)))
                        + f"file '{folder / f'{len(frames)-1}.png'}'\n")
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "concat",
                    "-safe", "0", "-i", str(manifest), "-vf", "fps=24,format=yuv420p",
                    "-c:v", "libx264", "-movflags", "+faststart",
                    str(capture / "nightshift-evidence-replay.mp4")], check=True)
print(capture / "nightshift-evidence-replay.mp4")

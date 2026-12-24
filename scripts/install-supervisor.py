"""Install or remove the Nightshift supervisor as a macOS user LaunchAgent."""
import argparse
import os
from pathlib import Path
import plistlib
import subprocess

parser = argparse.ArgumentParser()
parser.add_argument('--watch-id')
parser.add_argument('--workspace')
parser.add_argument('--node')
parser.add_argument('--publish-repository')
parser.add_argument('--uninstall', action='store_true')
args = parser.parse_args()
label = 'org.nightshift.janitor.supervisor'
agent = Path.home() / 'Library' / 'LaunchAgents' / f'{label}.plist'
domain = f'gui/{os.getuid()}'

if args.uninstall:
    if agent.exists():
        subprocess.run(['launchctl', 'bootout', domain, str(agent)], check=False)
        agent.unlink()
    print('Nightshift supervisor removed.')
    raise SystemExit(0)

if not all([args.watch_id, args.workspace, args.node]):
    parser.error('--watch-id, --workspace and --node are required')
import re
if not re.fullmatch(r'watch-[a-zA-Z0-9._-]+', args.watch_id):
    parser.error('Invalid watch ID')
if args.publish_repository and not re.fullmatch(r'[a-zA-Z0-9-]+/[a-zA-Z0-9._-]+', args.publish_repository):
    parser.error('Invalid GitHub repository')
root = Path.cwd().resolve()
node = Path(args.node).resolve()
workspace = Path(args.workspace).resolve()
if not node.is_file() or not workspace.is_dir() or not (root / 'scripts/shift-supervisor.mjs').is_file():
    parser.error('Node, workspace or supervisor script is missing')
if agent.exists():
    raise SystemExit('LaunchAgent already exists. Remove it with --uninstall before reinstalling.')
log = root / 'runs' / 'supervisor-nightshift'
log.mkdir(parents=True, exist_ok=True, mode=0o700)
agent.parent.mkdir(parents=True, exist_ok=True)
config = {
    'Label': label,
    'ProgramArguments': [str(node), '--env-file-if-exists=.env', 'scripts/shift-supervisor.mjs', args.watch_id],
    'WorkingDirectory': str(root),
    'EnvironmentVariables': {
        'PATH': f'{node.parent}:{Path.home() / ".local" / "bin"}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
        'WORKSPACE': str(workspace),
    },
    'RunAtLoad': True,
    'KeepAlive': {'SuccessfulExit': False},
    'ThrottleInterval': 60,
    'StandardOutPath': str(log / 'launchd.log'),
    'StandardErrorPath': str(log / 'launchd.log'),
}
if args.publish_repository:
    config['EnvironmentVariables']['NIGHTSHIFT_PUBLISH_REPOSITORY'] = args.publish_repository
with agent.open('xb') as stream:
    plistlib.dump(config, stream)
try:
    subprocess.run(['launchctl', 'bootstrap', domain, str(agent)], check=True)
except subprocess.CalledProcessError:
    agent.unlink()
    raise
print('Nightshift supervisor installed.')

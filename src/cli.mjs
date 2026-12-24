import { resolve } from 'node:path';
import { regenerateReport } from './report.mjs';
import { runShift, watchShift } from './workflow.mjs';
import { mkdir } from 'node:fs/promises';
import { writeConsole } from './console.mjs';

const [action = 'run', ...args] = process.argv.slice(2);
if (action === 'report') {
  const runId = args[0];
  if (!runId || runId === '.' || runId === '..' || /[/\\]/.test(runId)) {
    throw new Error('Usage: npm run report -- <run-id>');
  }
  console.log(await regenerateReport(resolve('runs', runId), runId));
} else if (action === 'run') {
  await runShift();
} else if (action === 'watch') {
  await watchShift();
} else if (action === 'console') {
  const directory = resolve('runs');
  await mkdir(directory, { recursive: true });
  console.log(await writeConsole(directory));
} else {
  throw new Error('Usage: node src/cli.mjs [run|watch|console|report <run-id>]');
}

import { resolve } from 'node:path';
import { regenerateReport } from './report.mjs';
import { runShift, watchShift } from './workflow.mjs';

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
} else {
  throw new Error('Usage: node src/cli.mjs [run|watch|report <run-id>]');
}

import { resolve } from 'node:path';
import { loadState } from './state.mjs';
import { renderReport } from './report.mjs';
import { runShift, watchShift } from './workflow.mjs';

const [action = 'run', ...args] = process.argv.slice(2);
if (action === 'report') {
  const runId = args[0];
  if (!runId) throw new Error('Usage: npm run report -- <run-id>');
  const state = await loadState(resolve('runs', runId, 'checkpoint.json'));
  console.log(renderReport(state, runId));
} else if (action === 'run') {
  await runShift();
} else if (action === 'watch') {
  await watchShift();
} else {
  throw new Error('Usage: node src/cli.mjs [run|watch|report <run-id>]');
}

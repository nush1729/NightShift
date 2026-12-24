// Pure interpretation of command output. Anything not positively understood is a failure.

function parseObject(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

// `npm outdated` and `npm audit` exit 1 when they have findings, so the exit code
// alone cannot separate "found something" from "could not look".
export function readNpmResult(source, result) {
  const fail = reason => ({ ok: false, reason: `npm ${source} did not produce usable output: ${reason}` });
  if (result.code !== 0 && result.code !== 1) {
    return fail(result.message ?? `exit code ${result.code}`);
  }
  if (result.truncated) return fail('output exceeded the capture limit');
  const text = (result.stdout ?? '').trim();
  if (source === 'outdated' && !text && result.code === 0) return { ok: true, data: {} };
  const data = parseObject(text);
  if (!data) return fail(result.message ?? 'output is not a JSON object');
  if (data.error && typeof data.error === 'object' && (data.error.code || data.error.summary)) {
    return fail(`${data.error.code ?? ''} ${data.error.summary ?? ''}`.trim());
  }
  if (source === 'audit' && (!data.vulnerabilities || typeof data.vulnerabilities !== 'object')) {
    return fail(data.message ?? 'no vulnerabilities section');
  }
  return { ok: true, data };
}

// A gate is "passed" only when the scanner waited for it, exited 0 and printed the computed result.
export function sonarGate({ code, stdout = '' }) {
  const computed = /QUALITY GATE STATUS:\s*(PASSED|FAILED)/.exec(stdout)?.[1];
  if (computed === 'FAILED') return 'failed';
  if (computed === 'PASSED' && code === 0) return 'passed';
  return 'not_computed';
}

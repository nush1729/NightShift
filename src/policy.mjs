const severityPoints = { critical: 45, high: 30, moderate: 16, medium: 16, low: 6, info: 0 };
const dependencyFields = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'overrides'];

function advisoryRows(audit) {
  const rows = [];
  for (const [name, value] of Object.entries(audit?.vulnerabilities ?? {})) {
    for (const via of value?.via ?? []) {
      if (typeof via === 'string') continue;
      rows.push({ package: name, title: via.title ?? 'Security advisory', severity: via.severity ?? value.severity ?? 'unknown', url: via.url, range: via.range, fixAvailable: value.fixAvailable ?? false });
    }
    if (!(value?.via?.length)) rows.push({ package: name, title: 'Security advisory', severity: value?.severity ?? 'unknown', fixAvailable: value?.fixAvailable ?? false });
  }
  return rows;
}

// The first number in a version or range, e.g. "^2.1.0" -> [2, 1].
function versionParts(value) {
  const match = /(\d+)(?:\.(\d+))?/.exec(String(value ?? ''));
  return match ? [Number(match[1]), Number(match[2] ?? 0)] : null;
}

// Below 1.0 a minor bump is breaking. Unknown versions are treated as breaking.
export function isBreakingChange(from, to) {
  const a = versionParts(from);
  const b = versionParts(to);
  if (!a || !b) return true;
  return a[0] !== b[0] || (a[0] === 0 && a[1] !== b[1]);
}

export function buildDecisionCards(raw) {
  const advisories = advisoryRows(raw.audit);
  const outdated = Object.entries(raw.outdated ?? {}).map(([name, value]) => ({ package: name, current: value.current, wanted: value.wanted, latest: value.latest, type: value.type ?? 'dependency' }));
  const cards = [
    ...advisories.map(item => ({
      id: `security:${item.package}:${item.title}`,
      kind: 'security', ...item,
      risk: severityPoints[String(item.severity).toLowerCase()] ?? 24,
      recommendation: item.fixAvailable && !item.fixAvailable.isSemVerMajor ? 'candidate' : 'human-review'
    })),
    ...outdated.map(item => {
      const breaking = isBreakingChange(item.current, item.latest);
      return { id: `dependency:${item.package}`, kind: 'dependency', ...item, risk: breaking ? 28 : 9, recommendation: breaking ? 'human-review' : 'candidate' };
    })
  ];
  return cards.sort((a, b) => b.risk - a.risk || a.package.localeCompare(b.package));
}

function limit(value, fallback, name) {
  if (value === undefined || value === '') return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) throw new Error(`${name} must be a non-negative integer, got "${value}"`);
  return number;
}

export function applyPolicy(cards, config = {}) {
  const maxAutomaticRisk = limit(config.maxAutomaticRisk, 16, 'MAX_AUTOMATIC_RISK');
  const maxChanges = limit(config.maxChanges, 3, 'MAX_AUTOMATIC_CHANGES');
  const allowed = card => card.recommendation === 'candidate' && card.risk <= maxAutomaticRisk;
  // One held finding holds the whole package: any update to it would also act on that finding.
  const heldPackages = new Set(cards.filter(card => !allowed(card)).map(card => card.package));
  const candidates = cards.filter(card => allowed(card) && !heldPackages.has(card.package)).slice(0, maxChanges);
  const held = cards.filter(card => !candidates.includes(card));
  return {
    policy: { maxAutomaticRisk, maxChanges },
    candidates,
    held,
    exposure: cards.reduce((sum, card) => sum + card.risk, 0),
    estimatedRiskRemoved: candidates.reduce((sum, card) => sum + card.risk, 0)
  };
}

// Checks what Tirion actually changed; the prompt alone does not enforce policy.
// `before` and `after` are { manifest, lock } parsed JSON (either may be null).
export function dependencyViolations(before, after, { candidates, held }) {
  const allowed = new Set(candidates.map(card => card.package));
  const violations = [];
  for (const field of dependencyFields) {
    const old = before.manifest?.[field] ?? {};
    const next = after.manifest?.[field] ?? {};
    for (const name of new Set([...Object.keys(old), ...Object.keys(next)])) {
      if (JSON.stringify(old[name]) === JSON.stringify(next[name])) continue;
      if (field === 'overrides' || !allowed.has(name)) violations.push(`${field}.${name} changed but is not an approved candidate`);
      else if (old[name] === undefined || next[name] === undefined) violations.push(`${field}.${name} was added or removed`);
      else if (isBreakingChange(old[name], next[name])) violations.push(`${field}.${name} made a breaking version change (${old[name]} -> ${next[name]})`);
    }
  }
  if (JSON.stringify(before.manifest?.scripts ?? {}) !== JSON.stringify(after.manifest?.scripts ?? {})) {
    violations.push('package.json scripts changed');
  }
  const installed = (side, name) => side.lock?.packages?.[`node_modules/${name}`]?.version;
  const direct = dependencyFields.flatMap(field => Object.keys(before.manifest?.[field] ?? {}));
  const heldNames = new Set(held.map(card => card.package).concat(direct).filter(name => !allowed.has(name)));
  for (const name of heldNames) {
    if (installed(before, name) !== installed(after, name)) violations.push(`lockfile version of held package ${name} changed`);
  }
  for (const name of allowed) {
    const from = installed(before, name);
    const to = installed(after, name);
    if (from && to && from !== to && isBreakingChange(from, to)) violations.push(`lockfile made a breaking change to ${name} (${from} -> ${to})`);
  }
  return violations;
}

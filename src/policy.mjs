const severityPoints = { critical: 45, high: 30, moderate: 16, medium: 16, low: 6, info: 0 };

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

export function buildDecisionCards(raw) {
  const advisories = advisoryRows(raw.audit);
  const outdated = Object.entries(raw.outdated ?? {}).map(([name, value]) => ({ package: name, current: value.current, wanted: value.wanted, latest: value.latest, type: value.type ?? 'dependency' }));
  const cards = [
    ...advisories.map(item => ({
      id: `security:${item.package}:${item.title}`,
      kind: 'security', ...item,
      risk: severityPoints[String(item.severity).toLowerCase()] ?? 24,
      recommendation: item.fixAvailable ? 'candidate' : 'human-review'
    })),
    ...outdated.map(item => {
      const major = item.current && item.latest && Number(item.latest.split('.')[0]) > Number(item.current.split('.')[0]);
      return { id: `dependency:${item.package}`, kind: 'dependency', ...item, risk: major ? 28 : 9, recommendation: major ? 'human-review' : 'candidate' };
    })
  ];
  return cards.sort((a, b) => b.risk - a.risk || a.package.localeCompare(b.package));
}

export function applyPolicy(cards, config = {}) {
  const maxAutomaticRisk = Number(config.maxAutomaticRisk ?? 16);
  const maxChanges = Number(config.maxChanges ?? 3);
  const candidates = cards.filter(card => card.recommendation === 'candidate' && card.risk <= maxAutomaticRisk).slice(0, maxChanges);
  const held = cards.filter(card => !candidates.includes(card));
  return {
    policy: { maxAutomaticRisk, maxChanges },
    candidates,
    held,
    exposure: cards.reduce((sum, card) => sum + card.risk, 0),
    estimatedRiskRemoved: candidates.reduce((sum, card) => sum + card.risk, 0)
  };
}

import pc from 'picocolors';

export function statusLabel(name, healthy) {
  const label = `${name}: ${healthy ? 'healthy' : 'attention'}`;
  return healthy ? pc.green(label) : pc.yellow(label);
}

/**
 * Orbital elements from CelesTrak. The server only ships TLEs; the browser propagates
 * positions with satellite.js so they move in real time without re-polling.
 */
export const SATELLITE_GROUPS = ['stations', 'visual', 'weather', 'gps-ops', 'science', 'starlink'];

export function parseTle(text, limit = 300) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean);
  const out = [];
  let i = 0;
  while (i + 2 < lines.length && out.length < limit) {
    const [name, l1, l2] = [lines[i], lines[i + 1], lines[i + 2]];
    if (l1.startsWith('1 ') && l2.startsWith('2 ')) {
      out.push({ id: l1.slice(2, 7).trim(), name: name.trim(), tle1: l1, tle2: l2 });
      i += 3;
    } else {
      i += 1; // resync on malformed input
    }
  }
  return out;
}

export default {
  id: 'satellites',
  label: 'Satellites (CelesTrak)',
  ttlMs: 6 * 60 * 60_000,
  cacheKey: ({ config }) => config.satelliteGroup || 'stations',
  async fetch({ config }) {
    const group = SATELLITE_GROUPS.includes(config.satelliteGroup) ? config.satelliteGroup : 'stations';
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15_000);
    try {
      const res = await fetch(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=tle`, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`celestrak.org responded ${res.status}`);
      return parseTle(await res.text());
    } finally { clearTimeout(t); }
  },
  transform: (d) => d,
};

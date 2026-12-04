// Shared helpers for the Worldview server. Kept dependency-free on purpose.

export const DEFAULT_TIMEOUT_MS = 12_000;

/** Fetch JSON with a timeout. Throws on non-2xx. */
export async function fetchJson(url, { headers = {}, timeoutMs = DEFAULT_TIMEOUT_MS, method = 'GET', body } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      body,
      headers: { 'User-Agent': 'Worldview/0.3 (+https://github.com/jakeriff95/World_Viewer_2.0)', ...headers },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
    return await res.json();
  } catch (err) {
    if (err.name === 'AbortError') throw new Error(`${new URL(url).host} timed out after ${timeoutMs} ms`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Validate a bbox object; returns a clean copy or null. */
export function parseBbox(b) {
  if (!b || typeof b !== 'object') return null;
  const south = toNum(b.south), west = toNum(b.west), north = toNum(b.north), east = toNum(b.east);
  if ([south, west, north, east].some((x) => x === null)) return null;
  if (south < -90 || north > 90 || south > north) return null;
  return { south, west: Math.max(-180, west), north, east: Math.min(180, east) };
}

export function inBounds(lat, lon, bbox) {
  if (!bbox) return true;
  if (lat == null || lon == null) return false;
  return lat >= bbox.south && lat <= bbox.north && lon >= bbox.west && lon <= bbox.east;
}

/** Approximate bbox area in square degrees, used to refuse huge Overpass queries. */
export function bboxArea(b) {
  return b ? Math.abs(b.north - b.south) * Math.abs(b.east - b.west) : Infinity;
}

/** Round a bbox outward to a grid so nearby pans share cache entries. */
export function snapBbox(b, step = 0.05) {
  if (!b) return null;
  const down = (v) => Math.floor(v / step) * step;
  const up = (v) => Math.ceil(v / step) * step;
  const r = (v) => Number(v.toFixed(4));
  return { south: r(down(b.south)), west: r(down(b.west)), north: r(up(b.north)), east: r(up(b.east)) };
}

/** Tiny TTL cache with in-flight de-duplication. */
export class TtlCache {
  constructor() { this.map = new Map(); }
  async get(key, ttlMs, loader) {
    const now = Date.now();
    const hit = this.map.get(key);
    if (hit && hit.expires > now) return hit.value;
    if (hit?.pending) return hit.pending;
    const pending = loader().then(
      (value) => { this.map.set(key, { value, expires: Date.now() + ttlMs }); return value; },
      (err) => { this.map.delete(key); throw err; },
    );
    this.map.set(key, { ...hit, pending, expires: 0 });
    // Bound memory: drop oldest entries past 500.
    if (this.map.size > 500) this.map.delete(this.map.keys().next().value);
    return pending;
  }
}

/** Normalise a user-supplied feed (array of points or GeoJSON FeatureCollection) to point rows. */
export function normalizePoints(data) {
  if (Array.isArray(data)) return data;
  if (data?.type === 'FeatureCollection' && Array.isArray(data.features)) {
    return data.features
      .filter((f) => f?.geometry?.type === 'Point')
      .map((f, i) => ({
        id: f.id ?? f.properties?.id ?? `feature-${i}`,
        lat: f.geometry.coordinates[1],
        lon: f.geometry.coordinates[0],
        ...f.properties,
      }));
  }
  return [];
}

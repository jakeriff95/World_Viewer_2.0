import { fetchJson, snapBbox, bboxArea } from '../util.mjs';

// Overpass is a shared community service; refuse very large areas instead of hammering it.
export const MAX_TRANSIT_AREA_SQ_DEG = 1.0;

function query(b) {
  const box = `${b.south},${b.west},${b.north},${b.east}`;
  return `[out:json][timeout:25];
(
  node["railway"="station"](${box});
  way["railway"~"^(rail|subway|light_rail|tram)$"](${box});
  node["highway"="bus_stop"](${box});
);
out body geom;`;
}

/** Split one Overpass response into stations, bus stops and rail lines. Exported for tests. */
export function splitTransit(data) {
  const stations = [], busStops = [], lines = [];
  for (const el of data.elements || []) {
    if (el.type === 'node' && el.tags?.railway === 'station') {
      stations.push({ id: `st-${el.id}`, type: 'train_station', name: el.tags.name || 'Station', lat: el.lat, lon: el.lon });
    } else if (el.type === 'node' && el.tags?.highway === 'bus_stop') {
      busStops.push({ id: `bus-${el.id}`, type: 'bus_stop', name: el.tags.name || 'Bus stop', lat: el.lat, lon: el.lon });
    } else if (el.type === 'way' && Array.isArray(el.geometry)) {
      lines.push({ id: `line-${el.id}`, type: 'train_line', name: el.tags?.name || el.tags?.ref || 'Rail line', geometry: el.geometry.map((p) => [p.lat, p.lon]) });
    }
  }
  return { stations, busStops, lines };
}

// The three transit layers share one cached Overpass request.
const shared = {
  needsBbox: true,
  ttlMs: 60 * 60_000,
  cacheKey: ({ bbox }) => JSON.stringify(snapBbox(bbox, 0.1)),
  cacheGroup: 'overpass-transit',
  async fetch({ bbox }) {
    const b = snapBbox(bbox, 0.1);
    if (bboxArea(b) > MAX_TRANSIT_AREA_SQ_DEG) {
      const err = new Error('Zoom in to load transit (area too large for Overpass)');
      err.soft = true;
      throw err;
    }
    const data = await fetchJson('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: new URLSearchParams({ data: query(b) }),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeoutMs: 30_000,
    });
    return splitTransit(data);
  },
};

export const trainStations = { ...shared, id: 'trainStations', label: 'Train stations (OSM)', transform: (d) => d.stations };
export const busStops = { ...shared, id: 'busStops', label: 'Bus stops (OSM)', transform: (d) => d.busStops };
export const trainLines = { ...shared, id: 'trainLines', label: 'Rail lines (OSM)', transform: (d) => d.lines };

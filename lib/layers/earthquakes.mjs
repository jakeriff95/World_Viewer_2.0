import { fetchJson, inBounds } from '../util.mjs';

/** USGS earthquakes from the past 24 hours. No key needed. */
export default {
  id: 'earthquakes',
  label: 'Earthquakes (USGS, 24h)',
  ttlMs: 5 * 60_000,
  cacheKey: () => 'all',
  async fetch() {
    return fetchJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson');
  },
  transform(data, { bbox }) {
    return (data.features || []).map((f) => ({
      id: f.id,
      type: 'earthquake',
      title: f.properties?.title || 'Earthquake',
      mag: f.properties?.mag,
      time: f.properties?.time,
      lat: f.geometry?.coordinates?.[1],
      lon: f.geometry?.coordinates?.[0],
      depthKm: f.geometry?.coordinates?.[2],
      url: f.properties?.url,
    })).filter((x) => inBounds(x.lat, x.lon, bbox));
  },
};

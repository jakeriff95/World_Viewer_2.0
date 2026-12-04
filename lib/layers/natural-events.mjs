import { fetchJson, inBounds } from '../util.mjs';

/** NASA EONET open natural events (wildfires, storms, volcanoes...). No key needed. */
export default {
  id: 'naturalEvents',
  label: 'Natural events (NASA EONET)',
  ttlMs: 15 * 60_000,
  cacheKey: () => 'open',
  async fetch() {
    return fetchJson('https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=500');
  },
  transform(data, { bbox }) {
    return (data.events || []).flatMap((e) => {
      // Only the latest point geometry per event, to avoid drawing long storm tracks as many markers.
      const pts = (e.geometry || []).filter((g) => g.type === 'Point');
      const g = pts[pts.length - 1];
      if (!g) return [];
      return [{
        id: e.id,
        type: 'natural_event',
        title: e.title,
        category: e.categories?.[0]?.title || 'Event',
        time: g.date,
        lat: g.coordinates?.[1],
        lon: g.coordinates?.[0],
        url: e.sources?.[0]?.url || e.link,
      }];
    }).filter((x) => inBounds(x.lat, x.lon, bbox));
  },
};

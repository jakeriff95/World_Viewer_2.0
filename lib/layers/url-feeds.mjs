import { fetchJson, normalizePoints, inBounds } from '../util.mjs';

/**
 * Layers backed by a URL the user configures (JSON array of {lat, lon, ...} or a GeoJSON FeatureCollection).
 * This is the easiest way to bring your own data: point a layer at any endpoint or local file.
 */
function urlLayer(id, label, configKey) {
  return {
    id,
    label,
    configKey,
    ttlMs: 20_000,
    enabled: (config) => Boolean(config[configKey]),
    cacheKey: ({ config }) => config[configKey],
    fetch: ({ config, resolveUrl }) => fetchJson(resolveUrl(config[configKey])),
    transform: (data, { bbox }) => normalizePoints(data).filter((r) => inBounds(r.lat ?? r.latitude, r.lon ?? r.longitude, bbox)),
  };
}

export const ais = urlLayer('ais', 'Ships (your AIS feed)', 'aisFeedUrl');
export const trafficIncidents = urlLayer('trafficIncidents', 'Traffic incidents', 'trafficIncidentsUrl');
export const cameras = urlLayer('cameras', 'Cameras', 'camerasUrl');
export const custom = urlLayer('custom', 'Custom feed', 'customGeoJsonUrl');

/** Transit vehicles can merge several feeds, e.g. one per agency. */
export const transitVehicles = {
  id: 'transitVehicles',
  label: 'Transit vehicles (your feeds)',
  ttlMs: 15_000,
  enabled: (config) => Array.isArray(config.transitFeeds) && config.transitFeeds.length > 0,
  cacheKey: ({ config }) => JSON.stringify(config.transitFeeds),
  async fetch({ config, resolveUrl }) {
    const results = await Promise.allSettled(config.transitFeeds.map(async (feed) => {
      const rows = normalizePoints(await fetchJson(resolveUrl(feed.url)));
      return rows.map((r) => ({ ...r, feedName: feed.name || 'Transit feed' }));
    }));
    return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  },
  transform: (rows, { bbox }) => rows.filter((r) => inBounds(r.lat, r.lon, bbox)),
};

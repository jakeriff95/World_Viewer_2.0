import { TtlCache, parseBbox } from './util.mjs';
import { LAYERS_BY_ID } from './layers/index.mjs';

const cache = new TtlCache();

/**
 * Load every requested layer independently. One slow or failing source never
 * blanks the rest of the map: failures are reported per layer in `errors`.
 */
export async function queryLayers({ bbox: rawBbox, layers = {} }, { config, resolveUrl, registry = LAYERS_BY_ID, cacheImpl = cache }) {
  const bbox = parseBbox(rawBbox);
  const data = {};
  const errors = {};
  const ctx = { bbox, config, resolveUrl };

  const wanted = Object.entries(layers).filter(([, on]) => on).map(([id]) => registry[id]).filter(Boolean);

  await Promise.all(wanted.map(async (layer) => {
    if (layer.needsBbox && !bbox) { errors[layer.id] = 'Needs a map view'; return; }
    if (layer.enabled && !layer.enabled(config)) { errors[layer.id] = 'Not configured (see Settings)'; return; }
    try {
      const key = `${layer.cacheGroup || layer.id}:${layer.cacheKey ? layer.cacheKey(ctx) : ''}`;
      const raw = await cacheImpl.get(key, layer.ttlMs ?? 30_000, () => layer.fetch(ctx));
      data[layer.id] = layer.transform ? layer.transform(raw, ctx) : raw;
    } catch (err) {
      errors[layer.id] = String(err?.message || err);
    }
  }));

  return { data, errors, fetchedAt: new Date().toISOString() };
}

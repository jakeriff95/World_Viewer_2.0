export const SECRET_MASK = '********';

export const DEFAULT_CONFIG = {
  analystProvider: 'anthropic', // 'anthropic' | 'openai' | 'local'
  anthropicApiKey: '',
  anthropicModel: 'claude-sonnet-5-5',
  openaiApiKey: '',
  openaiModel: 'gpt-4.1-mini',
  googleMapsApiKey: '',
  cesiumIonToken: '',
  openWeatherMapKey: '',
  openSkyClientId: '',
  openSkyClientSecret: '',
  satelliteGroup: 'stations',
  aisFeedUrl: '',
  trafficIncidentsUrl: '',
  camerasUrl: '',
  customGeoJsonUrl: '',
  transitFeeds: [],
};

export const SECRET_KEYS = ['anthropicApiKey', 'openaiApiKey', 'openSkyClientSecret'];

/** What the browser sees: secrets are replaced with a mask so they never leave the server. */
export function publicConfig(config) {
  const out = { ...DEFAULT_CONFIG, ...config };
  for (const k of SECRET_KEYS) out[k] = out[k] ? SECRET_MASK : '';
  return out;
}

/** Merge an update from the browser. A masked secret means "keep the stored value". */
export function mergeConfig(current, update) {
  const next = { ...DEFAULT_CONFIG, ...current };
  for (const key of Object.keys(DEFAULT_CONFIG)) {
    if (!(key in (update || {}))) continue;
    const v = update[key];
    if (SECRET_KEYS.includes(key) && v === SECRET_MASK) continue;
    if (key === 'transitFeeds') {
      next[key] = Array.isArray(v) ? v.filter((f) => f && typeof f.url === 'string').map((f) => ({ name: String(f.name || ''), url: f.url })) : [];
    } else {
      next[key] = typeof v === 'string' ? v.trim() : next[key];
    }
  }
  return next;
}

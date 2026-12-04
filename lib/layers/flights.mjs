import { fetchJson, snapBbox } from '../util.mjs';

const TOKEN_URL = 'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token';
let token = null; // { value, expires }

async function getToken(config) {
  if (!config.openSkyClientId || !config.openSkyClientSecret) return null;
  if (token && token.expires > Date.now() + 30_000) return token.value;
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.openSkyClientId,
    client_secret: config.openSkyClientSecret,
  });
  const data = await fetchJson(TOKEN_URL, {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  token = { value: data.access_token, expires: Date.now() + (data.expires_in || 1800) * 1000 };
  return token.value;
}

/** Live aircraft positions from the OpenSky Network. Works anonymously (rate-limited); OAuth client raises limits. */
export default {
  id: 'flights',
  label: 'Flights (OpenSky)',
  needsBbox: true,
  ttlMs: 15_000,
  cacheKey: ({ bbox }) => JSON.stringify(snapBbox(bbox, 0.25)),
  async fetch({ bbox, config }) {
    const b = snapBbox(bbox, 0.25);
    const params = `?lamin=${b.south}&lomin=${b.west}&lamax=${b.north}&lomax=${b.east}`;
    const headers = {};
    const t = await getToken(config).catch(() => null);
    if (t) headers.Authorization = `Bearer ${t}`;
    return fetchJson(`https://opensky-network.org/api/states/all${params}`, { headers });
  },
  transform(data) {
    return (data.states || []).map((s, idx) => ({
      id: s[0] || `flight-${idx}`,
      type: 'flight',
      callsign: (s[1] || '').trim(),
      country: s[2],
      time: s[3] || s[4],
      lon: s[5],
      lat: s[6],
      altitude: s[7] ?? s[13],
      onGround: s[8],
      speed: s[9],
      heading: s[10],
      verticalRate: s[11],
      squawk: s[14],
    })).filter((x) => x.lat != null && x.lon != null);
  },
};

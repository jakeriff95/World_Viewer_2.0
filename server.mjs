import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, access, readdir, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_CONFIG, publicConfig, mergeConfig } from './lib/config.mjs';
import { queryLayers } from './lib/query.mjs';
import { analystSummary } from './lib/analyst.mjs';
import { fetchJson, toNum } from './lib/util.mjs';
import { LAYERS } from './lib/layers/index.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(__dirname);
const APP_DIR = join(ROOT, 'app');
const EXAMPLES_DIR = join(ROOT, 'examples');
const DATA_DIR = join(ROOT, 'data');
const CONFIG_PATH = join(DATA_DIR, 'config.json');
const WATCHLIST_PATH = join(DATA_DIR, 'watchlists.json');
const SNAPSHOT_DIR = join(DATA_DIR, 'snapshots');
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';

const BODY_LIMIT = 1_000_000;          // 1 MB for normal requests
const SNAPSHOT_BODY_LIMIT = 10_000_000; // 10 MB for snapshots

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

/** Turn a relative path like /examples/x.json into an absolute local URL. */
export function resolveUrl(u) {
  if (typeof u !== 'string') return u;
  if (u.startsWith('/')) return `http://127.0.0.1:${PORT}${u}`;
  return u;
}

async function ensureDataLayout() {
  await mkdir(DATA_DIR, { recursive: true });
  await mkdir(SNAPSHOT_DIR, { recursive: true });
  try { await access(CONFIG_PATH); } catch { await writeJson(CONFIG_PATH, DEFAULT_CONFIG); }
  try { await access(WATCHLIST_PATH); } catch { await writeJson(WATCHLIST_PATH, []); }
}

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJson(path, value) {
  await writeFile(path, JSON.stringify(value, null, 2), 'utf8');
}

async function loadConfig() {
  const stored = await readJson(CONFIG_PATH, {});
  return { ...DEFAULT_CONFIG, ...stored };
}

function json(res, code, value) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

function text(res, code, value) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(value);
}

class HttpError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Read and parse a JSON body, enforcing a size cap. */
async function getBody(req, maxBytes = BODY_LIMIT) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new HttpError(413, `Request body too large (limit ${maxBytes} bytes)`);
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Request body is not valid JSON');
  }
}

/**
 * POST guard: require a JSON content type and a localhost Host header.
 * The Host check blocks DNS-rebinding attacks from malicious websites.
 */
function guardPost(req) {
  const ct = String(req.headers['content-type'] || '');
  if (!ct.includes('application/json')) {
    throw new HttpError(415, 'POST requires Content-Type: application/json');
  }
  const host = String(req.headers.host || '').toLowerCase();
  const hostname = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  if (!['localhost', '127.0.0.1', '::1'].includes(hostname)) {
    throw new HttpError(403, 'POST only accepted from localhost');
  }
}

async function saveSnapshot(body) {
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const path = join(SNAPSHOT_DIR, `${ts}.json`);
  await writeJson(path, body);
  return { ok: true, file: path };
}

async function listSnapshots() {
  const files = await readdir(SNAPSHOT_DIR);
  const out = [];
  for (const file of files) {
    const full = join(SNAPSHOT_DIR, file);
    const s = await stat(full);
    out.push({ file, mtimeMs: s.mtimeMs });
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 50);
}

function serveStatic(req, res, pathname) {
  const isExample = pathname.startsWith('/examples/');
  const baseDir = isExample ? ROOT : APP_DIR;
  let filePath = normalize(decodeURIComponent(pathname));
  if (filePath === '/' || filePath === '\\') filePath = '/index.html';
  const target = resolve(baseDir, '.' + filePath);
  if (!target.startsWith(baseDir)) return text(res, 403, 'Forbidden');
  const ext = extname(target).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const stream = createReadStream(target);
  stream.on('error', () => text(res, 404, 'Not found'));
  res.writeHead(200, { 'Content-Type': type });
  stream.pipe(res);
}

await ensureDataLayout();

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  try {
    if (req.method === 'POST') guardPost(req);

    if (req.method === 'GET' && url.pathname === '/api/health') {
      return json(res, 200, { ok: true, port: PORT, now: new Date().toISOString() });
    }

    if (req.method === 'GET' && url.pathname === '/api/config') {
      return json(res, 200, publicConfig(await loadConfig()));
    }

    if (req.method === 'POST' && url.pathname === '/api/config') {
      const body = await getBody(req);
      const next = mergeConfig(await loadConfig(), body);
      await writeJson(CONFIG_PATH, next);
      return json(res, 200, { ok: true, config: publicConfig(next) });
    }

    if (req.method === 'GET' && url.pathname === '/api/layers') {
      const config = await loadConfig();
      return json(res, 200, LAYERS.map((l) => ({
        id: l.id,
        label: l.label,
        needsBbox: Boolean(l.needsBbox),
        configured: l.enabled ? Boolean(l.enabled(config)) : true,
      })));
    }

    if (req.method === 'POST' && url.pathname === '/api/layers/query') {
      const body = await getBody(req);
      const config = await loadConfig();
      const result = await queryLayers(
        { bbox: body.bbox || null, layers: body.layers || {} },
        { config, resolveUrl },
      );
      return json(res, 200, result);
    }

    if (req.method === 'GET' && url.pathname === '/api/weather/point') {
      const lat = toNum(url.searchParams.get('lat'));
      const lon = toNum(url.searchParams.get('lon'));
      if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        return json(res, 400, { ok: false, error: 'lat must be in [-90, 90] and lon in [-180, 180]' });
      }
      const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m,relative_humidity_2m,weather_code&hourly=temperature_2m,wind_speed_10m&forecast_days=1`;
      return json(res, 200, await fetchJson(weatherUrl));
    }

    if (req.method === 'GET' && url.pathname === '/api/watchlists') {
      return json(res, 200, await readJson(WATCHLIST_PATH, []));
    }

    if (req.method === 'POST' && url.pathname === '/api/watchlists') {
      const body = await getBody(req);
      await writeJson(WATCHLIST_PATH, Array.isArray(body) ? body : []);
      return json(res, 200, { ok: true });
    }

    if (req.method === 'GET' && url.pathname === '/api/snapshots') {
      return json(res, 200, await listSnapshots());
    }

    if (req.method === 'POST' && url.pathname === '/api/snapshot') {
      return json(res, 200, await saveSnapshot(await getBody(req, SNAPSHOT_BODY_LIMIT)));
    }

    if (req.method === 'POST' && url.pathname === '/api/analyst') {
      const body = await getBody(req);
      const config = await loadConfig();
      const result = await analystSummary(body.prompt || 'Summarize the situation.', body.context || {}, config);
      return json(res, 200, result);
    }

    if (req.method !== 'GET') return json(res, 404, { ok: false, error: 'Not found' });
    return serveStatic(req, res, url.pathname);
  } catch (error) {
    return json(res, error.code || 500, { ok: false, error: String(error?.message || error) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Worldview listening on http://${HOST}:${PORT}`);
});

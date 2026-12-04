import { fetchJson } from './util.mjs';

const SYSTEM = 'You are a careful open-source situational-awareness analyst. Summarize only what the supplied map data shows, call out uncertainty and data gaps, and stay concise. Never speculate about specific individuals.';

function localSummary(prompt, context) {
  const counts = Object.entries(context.counts || {}).map(([k, v]) => `${k}: ${v}`).join(', ') || 'none';
  return { mode: 'local', text: `No AI provider configured, so here is a plain summary.\n\nQuestion: ${prompt}\nVisible items: ${counts}` };
}

export async function analystSummary(prompt, context, config) {
  const ctx = JSON.stringify(context).slice(0, 100_000);
  const user = `${prompt}\n\nMap context (JSON):\n${ctx}`;

  if (config.analystProvider === 'anthropic' && config.anthropicApiKey) {
    const data = await fetchJson('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      timeoutMs: 60_000,
      headers: { 'Content-Type': 'application/json', 'x-api-key': config.anthropicApiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: config.anthropicModel || 'claude-sonnet-5-5', max_tokens: 1024, system: SYSTEM, messages: [{ role: 'user', content: user }] }),
    });
    return { mode: 'anthropic', text: (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n') || 'No response text.' };
  }

  if (config.analystProvider === 'openai' && config.openaiApiKey) {
    const data = await fetchJson('https://api.openai.com/v1/responses', {
      method: 'POST',
      timeoutMs: 60_000,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.openaiApiKey}` },
      body: JSON.stringify({ model: config.openaiModel || 'gpt-4.1-mini', instructions: SYSTEM, input: user }),
    });
    const text = data.output_text
      || (data.output || []).flatMap((o) => o.content || []).filter((c) => c.type === 'output_text').map((c) => c.text).join('\n');
    return { mode: 'openai', text: text || 'No response text.' };
  }

  return localSummary(prompt, context);
}

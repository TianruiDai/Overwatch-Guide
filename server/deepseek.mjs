const DEFAULT_MODEL = 'deepseek-flash';
const ENDPOINT = 'https://api.deepseek.com/chat/completions';

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function modelConfig(env = process.env) {
  const key = text(env.DEEPSEEK_API_KEY);
  const model = text(env.DEEPSEEK_MODEL) || DEFAULT_MODEL;
  return { key, model, enabled: Boolean(key) };
}

export function parseModelContent(content) {
  const raw = text(content).replace(/^\uFEFF/, '');
  const fenced = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  const parsed = JSON.parse(fenced ? fenced[1] : raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.advice)) {
    throw new Error('模型返回的不是约定的 JSON。');
  }
  return parsed;
}

export async function completeAdvice({ key, model, messages, fetchImpl = fetch, timeoutMs = 120000 }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(ENDPOINT, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`
      },
      body: JSON.stringify({
        model,
        messages,
        thinking: { type: 'enabled' },
        stream: false
      })
    });
    if (!response.ok) throw new Error('模型接口失败。');
    const data = await response.json();
    const message = data?.choices?.[0]?.message || {};
    return {
      content: typeof message.content === 'string' ? message.content : '',
      reasoning: typeof message.reasoning_content === 'string' ? message.reasoning_content : ''
    };
  } finally {
    clearTimeout(timer);
  }
}

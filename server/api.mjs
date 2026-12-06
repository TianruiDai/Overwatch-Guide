import { store } from './store.mjs';
import { adviseWithModel } from './advice.mjs';

export class ApiError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

async function readJson(request) {
  const data = await request.json().catch(() => {
    throw new ApiError(400, 'JSON 格式无效。');
  });
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ApiError(400, '请求格式无效。');
  return data;
}

export async function handleApi(request) {
  try {
    const url = new URL(request.url);
    if (url.pathname === '/api/status' && request.method === 'GET') {
      const points = await store.list();
      return json({ ok: true, teachingPoints: points.length });
    }
    if (url.pathname === '/api/teaching-points' && request.method === 'GET') {
      const points = await store.list({
        hero: url.searchParams.get('hero') || '',
        map: url.searchParams.get('map') || '',
        status: url.searchParams.get('status') || ''
      });
      return json({ points });
    }
    const one = url.pathname.match(/^\/api\/teaching-points\/([^/]+)$/);
    if (one && request.method === 'GET') {
      const point = await store.get(decodeURIComponent(one[1]));
      if (!point) return json({ error: '教学点不存在。' }, 404);
      return json({ point });
    }
    if (request.method !== 'POST') return json({ error: '接口不存在。' }, 404);
    if (!request.headers.get('content-type')?.includes('application/json')) {
      return json({ error: '需要 JSON 请求。' }, 415);
    }
    const body = await readJson(request);
    if (url.pathname === '/api/teaching-points') {
      const point = await store.upsert(body.point || body);
      return json({ point }, 201);
    }
    if (url.pathname === '/api/advice') {
      const points = await store.list();
      return json(await adviseWithModel(points, body));
    }
    return json({ error: '接口不存在。' }, 404);
  } catch (error) {
    const status = Number(error.status) || 500;
    return json({
      error: status === 500 ? '知识库暂时无法处理这次请求。' : error.message,
      errors: error.errors
    }, status);
  }
}

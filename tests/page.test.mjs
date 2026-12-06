import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { resolvePublic, server } from '../server/local.mjs';

test('the home page is the desk and the api still answers', async () => {
  assert.equal(resolvePublic('/../server/local.mjs'), null);
  assert.equal(resolvePublic('/desk.js').endsWith(`${'public'}/desk.js`), true);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  try {
    const page = await fetch(`http://127.0.0.1:${port}/`);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /守望知识库/);
    assert.equal(html.includes('知识库接口见'), false);
    const status = await fetch(`http://127.0.0.1:${port}/api/status`);
    assert.equal((await status.json()).ok, true);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

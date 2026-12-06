import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { adviseWithModel } from '../server/advice.mjs';
import { modelConfig, parseModelContent } from '../server/deepseek.mjs';

const points = JSON.parse(await readFile(new URL('../shared/teaching-points.json', import.meta.url)));
const query = {
  hero: '温斯顿',
  map: '鲁纳塞彼',
  situation: '机器人附近想跳进后排，大招还没好'
};

test('model config is read from the process environment', () => {
  assert.equal(modelConfig({}).enabled, false);
  assert.equal(modelConfig({}).model, 'deepseek-flash');
  assert.deepEqual(modelConfig({ DEEPSEEK_API_KEY: ' secret ', DEEPSEEK_MODEL: 'deepseek-v4-pro' }), {
    key: 'secret',
    model: 'deepseek-v4-pro',
    enabled: true
  });
});

test('a missing key does not call DeepSeek and falls back to an excerpt', async () => {
  let called = false;
  const result = await adviseWithModel(points, query, {
    config: { enabled: false, key: '', model: 'deepseek-flash' },
    fetchImpl() {
      called = true;
      throw new Error('should not be called');
    }
  });
  assert.equal(called, false);
  assert.equal(result.model_used, false);
  assert.equal(result.thinking, '');
  assert.equal(result.advice, '本次模型不可用，以下只是教学点摘录。');
  assert.equal(result.citations[0].timestamp, '02:52');
  assert.match(result.citations[0].status_note, /尚未人工验收/);
});

test('the model request carries the key, the selected model, and only this map', async () => {
  let request;
  const result = await adviseWithModel(points, query, {
    config: { enabled: true, key: 'secret', model: 'deepseek-flash' },
    async fetchImpl(url, init) {
      request = { url, init };
      return {
        ok: true,
        async json() {
          return {
            choices: [{
              message: {
                content: JSON.stringify({
                  evidence_ids: ['guxue_BV1sdx26rEJr_winston_0252', 'not-a-point'],
                  advice: [
                    { text: '先等原始暴怒。', evidence_id: 'guxue_BV1sdx26rEJr_winston_0252' },
                    { text: '不要默认后排没有控制。', evidence_id: '' }
                  ]
                }),
                reasoning_content: '只该用 02:52。'
              }
            }]
          };
        }
      };
    }
  });
  const body = JSON.parse(request.init.body);
  const prompt = body.messages[1].content;
  assert.equal(request.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(request.init.headers.authorization, 'Bearer secret');
  assert.equal(body.model, 'deepseek-flash');
  assert.deepEqual(body.thinking, { type: 'enabled' });
  assert.equal(body.stream, false);
  assert.equal(body.temperature, undefined);
  assert.equal(prompt.includes('国王大道'), false);
  assert.equal(prompt.includes('guxue_BV1sdx26rEJr_winston_0252'), true);
  assert.equal(JSON.parse(prompt).teaching_points.length, 5);
  assert.equal(result.model_used, true);
  assert.deepEqual(result.citations.map(item => item.id), ['guxue_BV1sdx26rEJr_winston_0252']);
  assert.equal(result.suggestions[1].supplement, true);
  assert.equal(result.thinking, '只该用 02:52。');
  assert.equal(result.advice.includes('not-a-point'), false);
});

test('an unreadable model response falls back and a basis question does not call the model', async () => {
  let calls = 0;
  const broken = await adviseWithModel(points, query, {
    config: { enabled: true, key: 'secret', model: 'deepseek-flash' },
    async fetchImpl() {
      calls += 1;
      return { ok: true, async json() { return { choices: [{ message: { content: '不是 JSON' } }] }; } };
    }
  });
  assert.equal(calls, 1);
  assert.equal(broken.model_used, false);
  assert.equal(broken.advice, '本次模型不可用，以下只是教学点摘录。');
  const basis = await adviseWithModel(points, { ...query, follow_up: '依据是什么' }, {
    config: { enabled: true, key: 'secret', model: 'deepseek-flash' },
    fetchImpl() {
      calls += 1;
      throw new Error('should not be called');
    }
  });
  assert.equal(calls, 1);
  assert.match(basis.advice, /依据如下/);
  assert.equal(parseModelContent('{"advice":[]}').advice.length, 0);
});

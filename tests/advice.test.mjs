import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { advise } from '../server/advice.mjs';
import { handleApi } from '../server/api.mjs';

const points = JSON.parse(await readFile(new URL('../shared/teaching-points.json', import.meta.url)));

test('advice cites a seed point and asks for the three missing facts', () => {
  const result = advise(points, {
    hero: '温斯顿',
    map: '鲁纳塞彼',
    situation: '机器人附近想跳进后排，大招还没好'
  });
  assert.match(result.advice, /02:52/);
  assert.equal(result.citations[0].source_creator, 'Guxue（孤雪）');
  assert.match(result.citations[0].source_video, /BV1sdx26rEJr/);
  assert.match(result.advice, /尚未人工验收/);
  assert.deepEqual(result.missing.map(item => item.field), ['teammate_positions', 'threats', 'own_skill_state']);
});

test('follow-up for the basis returns the cited timestamp and does not invent a map', () => {
  const result = advise(points, {
    hero: '温斯顿',
    map: '鲁纳塞彼',
    teammate_positions: '治疗在身后',
    threats: '高地堡垒',
    own_skill_state: '原始暴怒未满',
    follow_up: '依据是什么'
  });
  assert.match(result.basis, /02:52/);
  assert.match(result.advice, /依据如下/);
  assert.equal(result.missing.length, 0);
  const other = advise(points, { hero: '温斯顿', map: '好莱坞', situation: '想跳' });
  assert.equal(other.citations.length, 0);
  assert.match(other.advice, /好莱坞/);
  const kingsRow = advise(points, { hero: '温斯顿', map: '国王大道', situation: '想跳' });
  assert.equal(kingsRow.citations[0].timestamp, '18:20');
});

test('pending verification is labeled and ranked below a current point', () => {
  const stale = {
    ...points[0],
    id: 'stale',
    status: 'pending_verification',
    version_tag: '版本待验证',
    weight: 0.9,
    core_idea: '过时打法',
    decision_analysis: '不要用这条。'
  };
  const current = {
    ...points[0],
    id: 'current',
    status: 'active',
    version_tag: '当前版本',
    weight: 0.4,
    core_idea: '当前打法',
    decision_analysis: '用这条。'
  };
  const result = advise([stale, current], {
    hero: '温斯顿',
    map: '鲁纳塞彼',
    situation: '想跳',
    teammate_positions: '有',
    threats: '有',
    own_skill_state: '有'
  });
  assert.equal(result.citations[0].id, 'current');
  const onlyStale = advise([stale], { hero: '温斯顿', map: '鲁纳塞彼', situation: '想跳' });
  assert.match(onlyStale.advice, /版本待验证/);
  assert.equal(onlyStale.citations[0].version_note.includes('版本待验证'), true);
});

test('advice endpoint answers from the seed library', async () => {
  const response = await handleApi(new Request('http://local/api/advice', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ hero: '温斯顿', map: '鲁纳塞彼', situation: '大招没好先别跳' })
  }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.ok(body.citations.length >= 1);
  assert.match(body.citations[0].timestamp, /^\d{2}:\d{2}$/);
});

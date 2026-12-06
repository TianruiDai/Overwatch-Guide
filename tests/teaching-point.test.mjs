import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { validateTeachingPoint, queryTeachingPoints } from '../shared/teaching-point.mjs';
import { createStore } from '../server/store.mjs';

const sample = {
  id: 'winston-test-1',
  hero: '温斯顿',
  map: '鲁纳塞彼',
  position: {
    role_area_tags: ['self: 墙角'],
    natural_language: '自己在左侧墙角。'
  },
  situation: '切入风险高。',
  own_skill_state: '大招未好。',
  decision_analysis: '先等大招。',
  timestamp: '01:00',
  core_idea: '能跳不等于该跳。',
  source_video: 'https://www.bilibili.com/video/BV1sdx26rEJr',
  source_creator: 'Guxue（孤雪）',
  version_tag: '正式服5v5',
  weight: 0.9,
  status: 'pending_review'
};

test('schema rejects a teaching point without position or hero', () => {
  assert.ok(validateTeachingPoint({ id: 'x' }).some(error => error.includes('hero')));
  assert.ok(validateTeachingPoint({ ...sample, position: { role_area_tags: [] } }).some(error => error.includes('role_area_tags')));
  assert.deepEqual(validateTeachingPoint(sample), []);
});

test('store writes a point and reads it back by hero and map', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ow-kb-'));
  const store = createStore(path.join(dir, 'teaching-points.json'));
  const saved = await store.upsert(sample);
  assert.equal(saved.id, sample.id);
  const listed = await store.list({ hero: '温斯顿', map: '鲁纳塞彼' });
  assert.equal(listed.length, 1);
  assert.equal(listed[0].position.natural_language, '自己在左侧墙角。');
  assert.equal((await store.list({ hero: '温斯顿', map: '国王大道' })).length, 0);
  const raw = JSON.parse(await readFile(store.file, 'utf8'));
  assert.equal(raw.length, 1);
  assert.equal(queryTeachingPoints(raw, { status: 'pending_review' }).length, 1);
});

test('seed file keeps the Winston batches pending review', async () => {
  const store = createStore(new URL('../shared/teaching-points.json', import.meta.url));
  const runasapi = await store.list({ hero: '温斯顿', map: '鲁纳塞彼' });
  const ilios = await store.list({ hero: '温斯顿', map: '伊利奥斯' });
  const suravasa = await store.list({ hero: '温斯顿', map: '苏拉瓦萨' });
  const newJunkCity = await store.list({ hero: '温斯顿', map: '新渣客城' });
  const lesson = await store.list({ hero: '温斯顿' });
  const shambali = lesson.filter(point => point.map === '香巴里寺院');
  const esperanza = lesson.filter(point => point.map === '埃斯佩兰萨');
  const kingsRow = lesson.filter(point => point.map === '国王大道');
  const gibraltar = lesson.filter(point => point.map === '监测站：直布罗陀');
  assert.equal(runasapi.length, 5);
  assert.equal(ilios.length, 2);
  assert.equal(suravasa.length, 5);
  assert.equal(newJunkCity.length, 4);
  assert.equal(shambali.length, 1);
  assert.equal(esperanza.length, 1);
  assert.equal(kingsRow.length, 1);
  assert.equal(gibraltar.length, 1);
  assert.deepEqual(ilios.map(point => point.timestamp), ['09:13', '10:40']);
  assert.deepEqual(suravasa.map(point => point.timestamp), ['00:19', '01:17', '05:10', '11:37', '12:48']);
  assert.deepEqual(newJunkCity.map(point => point.timestamp), ['04:46', '07:10', '09:38', '10:07']);
  assert.deepEqual([...shambali, ...esperanza, ...kingsRow, ...gibraltar].map(point => point.timestamp), ['00:28', '10:03', '18:20', '28:13']);
  assert.deepEqual(newJunkCity.map(point => point.id), [
    'BV1vq4p68E9L-winston-001',
    'BV1vq4p68E9L-winston-003',
    'BV1vq4p68E9L-winston-004',
    'BV1vq4p68E9L-winston-005'
  ]);
  assert.ok(suravasa.every(point => point.source_creator.includes('Junbin') && !point.source_video.includes('vd_source')));
  assert.ok(newJunkCity.every(point => point.source_creator.includes('Donghak') && !point.source_video.includes('?')));
  assert.ok([...shambali, ...esperanza, ...kingsRow, ...gibraltar].every(point => point.source_creator.includes('호랑나비_') && point.source_video === 'https://www.bilibili.com/video/BV13txS6tEjV'));
  assert.ok([...runasapi, ...ilios, ...suravasa, ...newJunkCity, ...shambali, ...esperanza, ...kingsRow, ...gibraltar].every(point => point.status === 'pending_review' && point.source_video.startsWith('https://')));
  assert.equal(lesson.length, 20);
});

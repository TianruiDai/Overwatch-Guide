import {
  isVersionPending,
  sameName
} from '../shared/teaching-point.mjs';

const STATUS_RANK = {
  active: 3,
  pending_review: 2,
  pending_verification: 1,
  low_quality: 0
};

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function tokens(value) {
  return [...new Set(text(value).split(/[\s,，、。；;：:/|]+/).map(part => part.trim()).filter(part => part.length >= 2))];
}

function haystack(point) {
  return [
    point.situation,
    point.decision_analysis,
    point.core_idea,
    point.own_skill_state,
    point.position?.natural_language,
    ...(point.position?.role_area_tags || [])
  ].join(' ');
}

function scorePoint(point, query) {
  if (text(query.hero) && !sameName(point.hero, query.hero)) return -1;
  if (text(query.map) && !sameName(point.map, query.map)) return -1;
  let score = (Number(point.weight) || 0) * 10 + (STATUS_RANK[point.status] || 0);
  if (isVersionPending(point)) score -= 4;
  const blob = haystack(point);
  for (const token of tokens([query.situation, query.position, query.own_skill_state, query.threats, query.question].filter(Boolean).join(' '))) {
    if (blob.includes(token)) score += 2;
  }
  return score;
}

export function retrieveTeachingPoints(points, query, limit = 3) {
  return (Array.isArray(points) ? points : [])
    .map(point => ({ point, score: scorePoint(point, query) }))
    .filter(item => item.score >= 0)
    .sort((a, b) => b.score - a.score || b.point.weight - a.point.weight || a.point.id.localeCompare(b.point.id))
    .slice(0, limit)
    .map(item => item.point);
}

function missingQuestions(query) {
  const missing = [];
  if (!text(query.teammate_positions)) missing.push({ field: 'teammate_positions', question: '队友现在在什么位置？' });
  if (!text(query.threats)) missing.push({ field: 'threats', question: '对面的主要威胁是什么？' });
  if (!text(query.own_skill_state)) missing.push({ field: 'own_skill_state', question: '你自己的关键技能现在是什么状态？' });
  return missing;
}

function versionNote(point) {
  if (!isVersionPending(point)) return '';
  return '版本待验证，检索权重已降低。回答使用了可能过时的信息。';
}

function statusNote(point) {
  if (point.status === 'pending_review') return '尚未人工验收，只作为种子库引用。';
  if (point.status === 'low_quality') return '已被标为低质量。';
  if (point.status === 'pending_verification') return '版本待验证。';
  return '';
}

export function citePoint(point) {
  return {
    id: point.id,
    hero: point.hero,
    map: point.map,
    timestamp: point.timestamp,
    source_video: point.source_video,
    source_creator: point.source_creator,
    core_idea: point.core_idea,
    decision_analysis: point.decision_analysis,
    version_tag: point.version_tag,
    version_note: versionNote(point),
    status_note: statusNote(point),
    status: point.status,
    weight: point.weight
  };
}

function wantsBasis(query) {
  return /依据/.test([query.follow_up, query.question].filter(Boolean).join(' '));
}

function renderCitation(cite) {
  const flags = [cite.status_note, cite.version_note].filter(Boolean).join(' ');
  return `- ${cite.source_creator} ${cite.timestamp}：${cite.core_idea}${flags ? `（${flags}）` : ''}\n  来源：${cite.source_video}`;
}

export function advise(points, query = {}) {
  const hero = text(query.hero);
  const map = text(query.map);
  if (!hero) {
    return {
      advice: '需要先说明要问的英雄。',
      citations: [],
      missing: [{ field: 'hero', question: '这是哪个英雄的局面？' }, ...missingQuestions(query)],
      basis: ''
    };
  }
  const hits = retrieveTeachingPoints(points, query);
  const citations = hits.map(citePoint);
  const missing = missingQuestions(query);
  const basis = citations.length ? citations.map(renderCitation).join('\n') : '';
  if (!citations.length) {
    return {
      advice: map
        ? `种子库里没有${hero}在${map}的教学点，不能给出站位或技能建议。`
        : `种子库里没有${hero}的教学点，不能给出站位或技能建议。`,
      citations,
      missing,
      basis: ''
    };
  }
  const lead = citations[0];
  const flags = [lead.status_note, lead.version_note].filter(Boolean);
  const advice = [
    flags.length ? `注意：${flags.join('')}` : '',
    `${lead.source_creator}在 ${lead.timestamp} 的做法：${lead.decision_analysis}`,
    `可复用的判断：${lead.core_idea}`
  ].filter(Boolean).join('\n');
  return {
    advice: wantsBasis(query) ? `依据如下。\n${basis}` : advice,
    citations,
    missing,
    basis: wantsBasis(query) ? basis : ''
  };
}

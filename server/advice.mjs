import {
  isVersionPending,
  sameName
} from '../shared/teaching-point.mjs';
import { completeAdvice, modelConfig, parseModelContent } from './deepseek.mjs';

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
    .slice(0, limit == null ? undefined : limit)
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

const FALLBACK_ADVICE = '本次模型不可用，以下只是教学点摘录。';

function promptFor(query, context) {
  const library = context.map(point => ({
    id: point.id,
    timestamp: point.timestamp,
    status: point.status,
    version_tag: point.version_tag,
    position: point.position?.natural_language,
    situation: point.situation,
    own_skill_state: point.own_skill_state,
    decision_analysis: point.decision_analysis,
    core_idea: point.core_idea
  }));
  return [
    {
      role: 'system',
      content: [
        '你是守望先锋局势建议助手。教学点的优先级高于你自己的守望知识，冲突时以教学点为准。',
        '不要搜索网页或视频，不要编造教学点 id、时间戳或视频链接。',
        '只输出一个 JSON 对象，不要 Markdown。',
        '格式：{"evidence_ids":["id"],"advice":[{"text":"一句建议","evidence_id":"id或空字符串"}]}。',
        'evidence_id 只能是本次给出的 id，或空字符串。空字符串表示这句不是教学点原文支持的判断。',
        '思考过程不要写进 JSON。'
      ].join('')
    },
    {
      role: 'user',
      content: JSON.stringify({
        hero: text(query.hero),
        map: text(query.map),
        situation: text(query.situation),
        teammate_positions: text(query.teammate_positions),
        threats: text(query.threats),
        own_skill_state: text(query.own_skill_state),
        library_hit: library.length > 0,
        teaching_points: library
      })
    }
  ];
}

function rewriteModel(parsed, context, missing, reasoning) {
  const allowed = new Map(context.map(point => [point.id, point]));
  const ids = [];
  const remember = id => {
    if (allowed.has(id) && !ids.includes(id)) ids.push(id);
  };
  for (const id of Array.isArray(parsed.evidence_ids) ? parsed.evidence_ids : []) remember(text(id));
  const suggestions = [];
  for (const item of parsed.advice) {
    if (!item || typeof item !== 'object') continue;
    const sentence = text(item.text);
    if (!sentence) continue;
    const id = text(item.evidence_id);
    const known = allowed.has(id);
    if (known) remember(id);
    suggestions.push({ text: sentence, evidence_id: known ? id : '', supplement: !known });
  }
  const citations = ids.map(id => citePoint(allowed.get(id)));
  return {
    advice: suggestions.map(item => item.supplement ? `模型补充：${item.text}` : item.text).join('\n'),
    citations,
    missing,
    basis: '',
    suggestions,
    thinking: text(reasoning),
    model_used: true,
    library_empty: context.length === 0
  };
}

function withoutModel(excerpt, unavailable) {
  return {
    ...excerpt,
    advice: unavailable && excerpt.citations.length ? FALLBACK_ADVICE : excerpt.advice,
    suggestions: [],
    thinking: '',
    model_used: false
  };
}

export async function adviseWithModel(points, query = {}, options = {}) {
  const excerpt = advise(points, query);
  const hero = text(query.hero);
  const map = text(query.map);
  if (!hero || !map || wantsBasis(query)) return withoutModel(excerpt, false);
  const config = options.config || modelConfig(options.env);
  if (!config.enabled) return withoutModel(excerpt, true);
  const context = retrieveTeachingPoints(points, query, null);
  try {
    const completion = await completeAdvice({
      key: config.key,
      model: config.model,
      messages: promptFor(query, context),
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs
    });
    return rewriteModel(parseModelContent(completion.content), context, excerpt.missing, completion.reasoning);
  } catch {
    return withoutModel(excerpt, true);
  }
}

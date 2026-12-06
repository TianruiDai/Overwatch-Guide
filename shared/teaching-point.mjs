export const STATUSES = ['active', 'pending_review', 'pending_verification', 'low_quality'];

const REQUIRED = [
  'id',
  'hero',
  'map',
  'situation',
  'own_skill_state',
  'decision_analysis',
  'timestamp',
  'core_idea',
  'source_video',
  'source_creator',
  'version_tag'
];

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function isVersionPending(point) {
  return point?.status === 'pending_verification' || String(point?.version_tag || '').includes('待验证');
}

export function validateTeachingPoint(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return ['教学点必须是对象。'];
  for (const key of REQUIRED) {
    if (!text(raw[key])) errors.push(`缺少 ${key}。`);
  }
  const position = raw.position;
  if (!position || typeof position !== 'object' || Array.isArray(position)) {
    errors.push('缺少 position。');
  } else {
    if (!Array.isArray(position.role_area_tags) || !position.role_area_tags.length || position.role_area_tags.some(tag => !text(tag))) {
      errors.push('position.role_area_tags 必须是非空字符串数组。');
    }
    if (!text(position.natural_language)) errors.push('缺少 position.natural_language。');
  }
  if (raw.weight !== undefined && (typeof raw.weight !== 'number' || raw.weight < 0 || raw.weight > 1)) {
    errors.push('weight 必须是 0 到 1 的数字。');
  }
  if (raw.status !== undefined && !STATUSES.includes(raw.status)) {
    errors.push('status 必须是 active、pending_review、pending_verification 或 low_quality。');
  }
  if (raw.source_video && text(raw.source_video)) {
    try {
      const url = new URL(raw.source_video);
      if (!['http:', 'https:'].includes(url.protocol)) errors.push('source_video 必须是 http(s) 链接。');
    } catch {
      errors.push('source_video 不是合法链接。');
    }
  }
  return errors;
}

export function normalizeTeachingPoint(raw) {
  const errors = validateTeachingPoint(raw);
  if (errors.length) {
    const error = new Error(errors.join(' '));
    error.status = 400;
    error.errors = errors;
    throw error;
  }
  return {
    id: text(raw.id),
    hero: text(raw.hero),
    map: text(raw.map),
    position: {
      role_area_tags: raw.position.role_area_tags.map(tag => text(tag)),
      natural_language: text(raw.position.natural_language)
    },
    situation: text(raw.situation),
    own_skill_state: text(raw.own_skill_state),
    decision_analysis: text(raw.decision_analysis),
    timestamp: text(raw.timestamp),
    core_idea: text(raw.core_idea),
    source_video: text(raw.source_video),
    source_creator: text(raw.source_creator),
    version_tag: text(raw.version_tag),
    weight: raw.weight === undefined ? 0.5 : raw.weight,
    status: raw.status || 'pending_review'
  };
}

export function sameName(left, right) {
  return text(left) === text(right);
}

export function queryTeachingPoints(points, filter = {}) {
  const hero = text(filter.hero);
  const map = text(filter.map);
  const status = text(filter.status);
  return (Array.isArray(points) ? points : []).filter(point => {
    if (hero && !sameName(point.hero, hero)) return false;
    if (map && !sameName(point.map, map)) return false;
    if (status && point.status !== status) return false;
    return true;
  });
}

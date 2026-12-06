import {
  readFile,
  writeFile,
  rename,
  mkdir
} from 'node:fs/promises';
import path from 'node:path';
import {
  fileURLToPath
} from 'node:url';
import {
  normalizeTeachingPoint,
  queryTeachingPoints
} from '../shared/teaching-point.mjs';

const defaultFile = fileURLToPath(new URL('../shared/teaching-points.json', import.meta.url));

export function createStore(file = defaultFile) {
  async function readAll() {
    const raw = await readFile(file, 'utf8').catch(error => {
      if (error.code === 'ENOENT') return '[]';
      throw error;
    });
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw Object.assign(new Error('教学点文件必须是数组。'), { status: 500 });
    return parsed.map(normalizeTeachingPoint);
  }

  async function writeAll(points) {
    await mkdir(path.dirname(file), { recursive: true });
    const next = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
    await writeFile(next, JSON.stringify(points, null, 2) + '\n');
    await rename(next, file);
  }

  return {
    file,
    list(filter) {
      return readAll().then(points => queryTeachingPoints(points, filter));
    },
    async get(id) {
      const points = await readAll();
      return points.find(point => point.id === id) || null;
    },
    async upsert(raw) {
      const point = normalizeTeachingPoint(raw);
      const points = await readAll().catch(error => {
        if (error.status === 400) throw error;
        throw error;
      });
      const index = points.findIndex(item => item.id === point.id);
      if (index >= 0) points[index] = point;
      else points.push(point);
      await writeAll(points);
      return point;
    }
  };
}

export const store = createStore();

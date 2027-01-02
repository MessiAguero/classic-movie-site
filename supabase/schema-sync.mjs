#!/usr/bin/env node
/**
 * 把 src/data/movies.json 同步到 Supabase（service_role key）
 *
 * 用法：
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run data:sync
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error('缺少 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY 环境变量');
  process.exit(1);
}

const { createClient } = await import('@supabase/supabase-js');
const supabase = createClient(url, key);

const movies = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'movies.json'), 'utf8'),
);

const base = url.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');

// 预检：云端不可达时直接退出。否则每部电影都要各自等一次超时，
// 一次同步会卡十几分钟，还会占着 daily-sync 的锁阻塞后续任务。
try {
  const probe = await fetch(`${base}/rest/v1/movies?select=id&limit=1`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(10000),
  });
  if (probe.status >= 500) {
    console.error(`✗ 云端预检失败：HTTP ${probe.status}，跳过本次云端同步`);
    process.exit(1);
  }
} catch (e) {
  console.error(`✗ 云端不可达（${e?.message || e}），跳过本次云端同步；本地内容不受影响`);
  process.exit(1);
}

// 历史教训：逐条 upsert 时 198 部电影要 2.5 分钟以上，而 daily-sync 默认
// 30 秒就终止进程组，导致云端同步永远"超时失败"。改为分批批量 upsert，
// 单批 40 行（约几百 KB，低于 PostgREST 请求体限制），几秒内完成。
const CHUNK_SIZE = 40;

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function upsertWithRetry(table, rows, options, attempts = 3) {
  let lastError = null;
  for (const batch of chunk(rows, CHUNK_SIZE)) {
    for (let i = 0; i < attempts; i++) {
      const { error } = await supabase.from(table).upsert(batch, options);
      if (!error) {
        lastError = null;
        break;
      }
      lastError = error;
      if (i < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 500 * (i + 1)));
      }
    }
    if (lastError) break;
  }
  return lastError;
}

const movieRows = [];
const quoteRows = [];
for (const m of movies) {
  movieRows.push({
    id: m.id,
    date: m.date,
    slug: m.id,
    zh_title: m.zhTitle,
    en_title: m.enTitle || null,
    year: m.year || null,
    tagline: m.tagline || null,
    meta: m.meta || null,
    ratings: m.ratings,
    plot: m.plot,
    spoiler_note: m.spoilerNote || null,
    highlights: m.highlights,
    quotes: m.quotes,
    why: m.why,
    honors: m.honors,
    archive: m.archive,
    review: m.review || null,
    review_by: m.reviewBy || null,
    review_stars: m.reviewStars || 5,
    poster_svg: m.posterSvg || null,
    poster_caption: m.posterCaption || null,
    status: 'published',
    published_at: new Date().toISOString(),
  });
  for (const q of m.quotes || []) {
    quoteRows.push({
      movie_id: m.id,
      quote_zh: q.text,
      quote_en: null,
      speaker: q.who || null,
    });
  }
}

const movieError = await upsertWithRetry('movies', movieRows, { onConflict: 'id' });
if (movieError) {
  console.error(`✗ 电影主表同步失败：${movieError.message}`);
}
let ok = movieError ? 0 : movieRows.length;
if (!movieError) {
  const quoteError = await upsertWithRetry(
    'quotes',
    quoteRows,
    { onConflict: 'movie_id,quote_zh' },
  );
  if (quoteError) {
    console.error(`✗ 台词表同步失败：${quoteError.message}`);
    ok = Math.max(0, ok - 1);
  }
}

console.log(`完成：${ok}/${movies.length} 部电影已同步到 Supabase`);
if (ok < movies.length) {
  console.error('存在同步失败，请检查上面的错误信息');
  process.exit(1);
}

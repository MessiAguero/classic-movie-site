#!/usr/bin/env node
/**
 * 访问数据报表 —— 读取 Supabase page_views（service_role），汇总 PV / UV / 趋势 / 页面排行 / 来源。
 *
 * 用法：
 *   node tools/visit-stats.mjs            # 终端输出 + 写入 output/visit-stats.md
 *   node tools/visit-stats.mjs --days 7   # 自定义近 N 天窗口（默认 30）
 *   node tools/visit-stats.mjs --json     # 只输出 JSON
 *
 * 前置：Supabase 已执行 supabase/migrations/0004_page_views.sql，且 supabase/.env.local 存在。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const argv = process.argv.slice(2);
const JSON_ONLY = argv.includes('--json');
const daysIdx = argv.indexOf('--days');
const WINDOW_DAYS = daysIdx >= 0 ? Math.max(1, Number(argv[daysIdx + 1]) || 30) : 30;

/* ---------- 读取配置 ---------- */
function loadEnv() {
  const file = path.join(ROOT, 'supabase', '.env.local');
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
const env = { ...loadEnv(), ...process.env };
const SB_URL = env.SUPABASE_URL;
const SB_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB_URL || !SB_KEY) {
  console.error('缺少 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY（supabase/.env.local）');
  process.exit(1);
}
const H = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` };

/* ---------- 拉取全部访问记录（分页 1000/页） ---------- */
const PAGE = 1000;
async function fetchAllRows() {
  const rows = [];
  for (let from = 0; from < 500000; from += PAGE) {
    const r = await fetch(
      `${SB_URL}/rest/v1/page_views?select=created_at,path,referrer,visitor_id,session_id&order=created_at.desc&limit=${PAGE}&offset=${from}`,
      { headers: H },
    );
    if (r.status === 404) {
      const body = await r.text();
      if (/does not exist|Could not find/i.test(body)) {
        console.error('page_views 表还没建：请先在 Supabase SQL Editor 执行 supabase/migrations/0004_page_views.sql');
      } else {
        console.error('查询失败 404:', body.slice(0, 300));
      }
      process.exit(1);
    }
    if (!r.ok) {
      console.error(`查询失败 ${r.status}:`, (await r.text()).slice(0, 300));
      process.exit(1);
    }
    const batch = await r.json();
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  return rows;
}

/* ---------- 工具 ---------- */
const TZ = 'Asia/Shanghai';
const fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: TZ,
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const dayOf = (iso) => fmtDay.format(new Date(iso));
const now = Date.now();
const todayStr = dayOf(new Date(now).toISOString());
const dayList = (n) => {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(dayOf(new Date(now - i * 86400000).toISOString()));
  return out;
};
const cutoff = (n) => new Date(now - n * 86400000).toISOString();

/* 页面中文名映射 */
const STATIC_LABEL = {
  '/index.html': '今日推荐（首页）',
  '/archive.html': '往期推荐',
  '/gallery.html': '电影海报',
  '/quotes.html': '经典台词',
  '/analyses.html': '经典解析',
  '/contact.html': '联系我们',
};
let movieTitle = new Map();
try {
  const movies = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/movies.json'), 'utf8'));
  movieTitle = new Map(movies.map((m) => [m.id, m.zhTitle || m.id]));
} catch {
  /* ignore */
}
function pathLabel(p) {
  if (STATIC_LABEL[p]) return STATIC_LABEL[p];
  const m = p.match(/^\/daily\/(.+)\.html$/);
  if (m) return `《${movieTitle.get(m[1]) || m[1]}》当日推荐页`;
  if (p.startsWith('/posters/')) return '海报图片';
  return p;
}
function refLabel(ref) {
  if (!ref) return '直接访问';
  if (ref === 'internal') return '站内跳转';
  try {
    return new URL(ref).host.replace(/^www\./, '');
  } catch {
    return ref.slice(0, 40);
  }
}
const uniq = (arr, key) => new Set(arr.map((r) => r[key]).filter(Boolean)).size;

/* ---------- 汇总 ---------- */
const rows = await fetchAllRows();
if (rows.length && rows[0].created_at) {
  // 最新记录时间（desc 排序）
}

function summarize(list) {
  return { pv: list.length, uv: uniq(list, 'visitor_id'), sessions: uniq(list, 'session_id') };
}
const inRange = (fromIso) => rows.filter((r) => r.created_at >= fromIso);

const total = summarize(rows);
const today = summarize(rows.filter((r) => dayOf(r.created_at) === todayStr));
const last7 = summarize(inRange(cutoff(7)));
const lastWindow = summarize(inRange(cutoff(WINDOW_DAYS)));

/* 每日趋势（最近 14 天） */
const trendDays = dayList(14);
const byDay = new Map(trendDays.map((d) => [d, []]));
for (const r of rows) {
  const d = dayOf(r.created_at);
  if (byDay.has(d)) byDay.get(d).push(r);
}
const trend = trendDays.map((d) => {
  const list = byDay.get(d);
  return { day: d, pv: list.length, uv: uniq(list, 'visitor_id') };
});

/* 页面排行（窗口内） */
const windowRows = inRange(cutoff(WINDOW_DAYS));
const pageMap = new Map();
for (const r of windowRows) {
  if (!pageMap.has(r.path)) pageMap.set(r.path, []);
  pageMap.get(r.path).push(r);
}
const topPages = [...pageMap.entries()]
  .map(([p, list]) => ({ path: p, label: pathLabel(p), pv: list.length, uv: uniq(list, 'visitor_id') }))
  .sort((a, b) => b.pv - a.pv)
  .slice(0, 15);

/* 来源排行（窗口内） */
const refMap = new Map();
for (const r of windowRows) {
  const k = refLabel(r.referrer);
  if (!refMap.has(k)) refMap.set(k, []);
  refMap.get(k).push(r);
}
const topRefs = [...refMap.entries()]
  .map(([source, list]) => ({ source, pv: list.length, uv: uniq(list, 'visitor_id') }))
  .sort((a, b) => b.pv - a.pv)
  .slice(0, 10);

/* 最近访问 */
const recent = rows.slice(0, 15).map((r) => ({
  time: fmtTime.format(new Date(r.created_at)),
  page: pathLabel(r.path),
  source: refLabel(r.referrer),
  visitor: (r.visitor_id || '—').slice(0, 8),
}));

const report = {
  generatedAt: new Date().toISOString(),
  windowDays: WINDOW_DAYS,
  total,
  today,
  last7,
  lastWindow,
  trend,
  topPages,
  topRefs,
  recent,
};

if (JSON_ONLY) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

/* ---------- 输出 Markdown ---------- */
const pad = (s, n) => String(s).padEnd(n, ' ');
const lines = [];
lines.push('# 经典电影推荐 · 访问数据报表');
lines.push('');
lines.push(`> 生成时间：${fmtTime.format(new Date())}（北京时间）｜数据源：Supabase page_views｜统计表尚未建立前无历史数据`);
lines.push('');
lines.push('## 总览');
lines.push('');
lines.push('| 指标 | 今日 | 近 7 天 | 近 ' + WINDOW_DAYS + ' 天 | 累计 |');
lines.push('| --- | ---: | ---: | ---: | ---: |');
lines.push(`| 浏览量 PV | ${today.pv} | ${last7.pv} | ${lastWindow.pv} | ${total.pv} |`);
lines.push(`| 访客数 UV | ${today.uv} | ${last7.uv} | ${lastWindow.uv} | ${total.uv} |`);
lines.push(`| 会话数 | ${today.sessions} | ${last7.sessions} | ${lastWindow.sessions} | ${total.sessions} |`);
lines.push('');

lines.push('## 每日趋势（近 14 天）');
lines.push('');
lines.push('| 日期 | PV | UV |');
lines.push('| --- | ---: | ---: |');
for (const t of trend) lines.push(`| ${t.day} | ${t.pv} | ${t.uv} |`);
lines.push('');

lines.push(`## 页面排行（近 ${WINDOW_DAYS} 天 Top 15）`);
lines.push('');
lines.push('| 页面 | PV | UV |');
lines.push('| --- | ---: | ---: |');
if (topPages.length) for (const p of topPages) lines.push(`| ${p.label} | ${p.pv} | ${p.uv} |`);
else lines.push('| （暂无数据） | 0 | 0 |');
lines.push('');

lines.push(`## 来源排行（近 ${WINDOW_DAYS} 天 Top 10）`);
lines.push('');
lines.push('| 来源 | PV | UV |');
lines.push('| --- | ---: | ---: |');
if (topRefs.length) for (const r of topRefs) lines.push(`| ${r.source} | ${r.pv} | ${r.uv} |`);
else lines.push('| （暂无数据） | 0 | 0 |');
lines.push('');

lines.push('## 最近访问');
lines.push('');
lines.push('| 时间 | 页面 | 来源 | 访客 |');
lines.push('| --- | --- | --- | --- |');
if (recent.length) for (const r of recent) lines.push(`| ${r.time} | ${r.page} | ${r.source} | ${r.visitor} |`);
else lines.push('| （暂无数据） | — | — | — |');
lines.push('');

const md = lines.join('\n');
const outFile = path.join(ROOT, 'output', 'visit-stats.md');
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, md);
console.log(md);
console.log(`\n已写入 ${outFile}`);

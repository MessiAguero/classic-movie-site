#!/usr/bin/env node
/**
 * 发布增强版每日原版页供 Vite / React 入口访问，并同步静态资产与外部电影数据：
 *   source-html/movie-recommend-YYYYMMDD.html → public/daily/<id>.html
 * 每日原版页只加载 site.css / site.js（暖纸导航、翻页器、跨页导航条），不加载 kit 样式，
 * 原版深色视觉与内联 SVG 保持原样；全站搜索索引同时写入 public/assets/search-index.json。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { enhanceDailyHtml } from './lib/daily-page.mjs';
import { hashText, readArtManifest, toId } from './lib/page-optimize.mjs';
import { prepareMedia } from './prepare-assets.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'source-html');
const OUT = path.join(ROOT, 'public', 'daily');

if (!fs.existsSync(SRC)) {
  console.log('source-html 目录不存在，跳过原版页面发布');
  process.exit(0);
}

await prepareMedia();
const manifest = readArtManifest(ROOT);
const assetDir = path.join(ROOT, 'public/assets');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(assetDir, { recursive: true });
for (const name of ['site.css', 'site.js']) {
  fs.copyFileSync(path.join(ROOT, 'tools/static-assets', name), path.join(assetDir, name));
}
const assetVer = hashText(fs.readFileSync(path.join(assetDir, 'site.css'), 'utf8')).slice(0, 10);

const CHEV = '<svg class="chev" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const BARS = '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const menu = [
  ['gallery.html', 'menu-1.webp', '海报图库', '按年代与片名翻阅高清海报'],
  ['quotes.html', 'menu-2.webp', '经典台词', '一句台词，记住一部电影'],
  ['analyses.html', 'menu-3.webp', '经典解析', '不剧透的编辑评语与看点'],
  ['contact.html', 'menu-4.webp', '联系我们', '推荐、合作与留言板'],
].map(([hash, img, title, line]) => `<a class="cmp-menu-card" href="../index.html#/${hash.replace('.html', '')}">
          <span class="panel"><img src="../art/${img}" alt="${title} 配图" width="600" height="338" loading="lazy" decoding="async"></span>
          <span class="t-card">${title}</span>
          <span class="t-small">${line}</span>
        </a>`).join('\n');

const nav = `<a class="skip-link cmp-skip" href="#main-content">跳到主要内容</a>
<header class="cmp-navbar">
  <div class="wrap cmp-navbar__bar">
    <div class="cmp-navbar__links" role="navigation" aria-label="主导航">
      <div class="cmp-navbar__item">
        <a class="cmp-navbar__link" href="../index.html#/history">片单${CHEV}</a>
        <div class="cmp-navbar__menu">
          <div class="cmp-navbar__menu-inner">
            <div class="cmp-menu-grid">
${menu}
            </div>
          </div>
        </div>
      </div>
      <div class="cmp-navbar__item"><a class="cmp-navbar__link" href="../index.html">今日</a></div>
      <div class="cmp-navbar__item"><a class="cmp-navbar__link" href="../index.html#/history">往期</a></div>
      <div class="cmp-navbar__item"><a class="cmp-navbar__link" href="../index.html#/gallery">海报</a></div>
    </div>
    <a class="cmp-navbar__logo" href="../index.html"><span class="mark" data-mark="arc" aria-hidden="true"></span>银幕年鉴</a>
    <div class="cmp-navbar__actions">
      <button class="cmp-navbar__link cmp-toc-trigger" type="button">目录</button>
      <button class="cmp-navbar__link" type="button" data-global-search>搜索</button>
      <a class="cmp-btn" href="../index.html">看今日推荐</a>
    </div>
    <button class="cmp-navbar__toggle" type="button" aria-expanded="false" aria-label="菜单">${BARS}</button>
  </div>
</header>`;

const siteFoot = `<div class="cmp-site-foot">
  <div class="cmp-site-foot__inner">
    <a class="cmp-site-foot__brand" href="../index.html"><span class="mark" aria-hidden="true"></span>银幕年鉴</a>
    <div class="cmp-site-foot__links">
      <a href="../index.html#/history">往期档案</a>
      <a href="../index.html#/gallery">海报图库</a>
      <a href="../index.html#/quotes">经典台词</a>
      <a href="../index.html#/analyses">经典解析</a>
      <a href="../index.html#/contact">联系我们</a>
    </div>
    <p class="cmp-site-foot__note">每天一部公认经典 · 评分高 · 口碑好 · 不剧透</p>
  </div>
</div>`;

const files = fs.readdirSync(SRC).filter((f) => f.endsWith('.html'));
const manifestIds = [];
for (const file of files) {
  const id = toId(file.replace(/^movie-recommend-/, '').replace(/\.html$/, ''));
  const html = fs.readFileSync(path.join(SRC, file), 'utf8');
  const out = enhanceDailyHtml(html, {
    prefix: '../',
    movieId: id,
    cssHref: `../assets/site.css?v=${assetVer}`,
    jsHref: `../assets/site.js`,
    navHtml: nav,
    siteFootHtml: siteFoot,
    manifest,
  });
  fs.writeFileSync(path.join(OUT, id + '.html'), out);
  manifestIds.push(id);
}
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(manifestIds.sort()));

// Keep the global search index available to the Vite/React fallback (daily pages live at /daily/*.html).
const movies = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/movies.json'), 'utf8'));
const cleanQuotes = (s) => String(s || '').replace(/["“”„‟「」『』'‘’‚‛›‹]/g, '').replace(/\s{2,}/g, ' ').trim();
const seen = new Set();
const searchMovies = movies.map((m) => ({
  i: m.id, t: m.zhTitle || m.id, e: m.enTitle || '', y: m.year || '', d: m.date || '', k: String(m.meta || '').slice(0, 80), h: `daily/${m.id}.html`,
}));
const searchQuotes = [];
for (const m of movies) {
  for (const q of m.quotes || []) {
    const text = cleanQuotes(q.text);
    if (!text) continue;
    const key = text.replace(/\s+/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    searchQuotes.push({ t: text, w: cleanQuotes(q.who), m: m.zhTitle || m.id, h: `daily/${m.id}.html` });
  }
}
fs.writeFileSync(path.join(assetDir, 'search-index.json'), JSON.stringify({ m: searchMovies, q: searchQuotes }));

console.log(`原版增强页面：${files.length} 份 → public/daily/；外部电影数据 → public/data/movies.json；搜索索引 → public/assets/search-index.json`);

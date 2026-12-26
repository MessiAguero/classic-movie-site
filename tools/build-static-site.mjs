#!/usr/bin/env node
/**
 * 生产静态站生成器（GitHub Pages 入口：npm run build）
 *
 * 视觉体系：design-taste-frontend kit（vendor/taste-kit，原样复制，不修改）
 *   - archive.html 为落地页：photo hero + 往期档案（2 屏）+ 高分片单 peek-list + 选片宣言 word-highlight + footer.closing
 *   - 其余工具页与每日原版页共用 site.css 的暖纸朱砂皮肤（cmp-navbar / cmp-pager / cmp-site-foot）
 *   - 每日原版页不加载 kit 样式，原版深色视觉与全部原有功能保持不变
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { enhanceDailyHtml } from './lib/daily-page.mjs';
import { escHtml, hashText, readArtManifest, toId } from './lib/page-optimize.mjs';
import { prepareMedia } from './prepare-assets.mjs';
import { featuredLine, selectDailyFeatured } from './lib/daily-featured.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'source-html');
const DIST = path.join(ROOT, 'dist');
const ASSET_SRC = path.join(ROOT, 'tools/static-assets');
const KIT_SRC = path.join(ROOT, 'vendor/taste-kit');

const SUPABASE_URL = 'https://rltzyqjrmnpdnfnlvtda.supabase.co';
const SUPABASE_ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJsdHp5cWpybW5wZG5mbmx2dGRhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYwNjQ5NTUsImV4cCI6MjEwMTY0MDk1NX0.vw5MiAWNBS-d9u7nJJSCUJ5oDMsdt29D7lPECuiAGUI';
const FONT_LINK = 'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600&family=Newsreader:opsz,wght@6..72,400;6..72,500&display=swap';
const FONT_PRECONNECT = '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>';

if (!fs.existsSync(SRC)) {
  console.error('source-html 目录不存在');
  process.exit(1);
}

const movies = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/movies.json'), 'utf8'));
let gallery = [];
try { gallery = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/gallery.json'), 'utf8')); } catch { /* optional */ }

const byId = new Map(movies.map((m) => [m.id, m]));
const galleryById = new Map(gallery.map((g) => [g.id, g]));
const BUILD_NOW = new Date();
await prepareMedia({ now: BUILD_NOW });
const artManifest = readArtManifest(ROOT);

const pages = fs.readdirSync(SRC)
  .filter((f) => f.endsWith('.html'))
  .map((f) => ({ file: f, id: toId(f.replace(/^movie-recommend-/, '').replace(/\.html$/, '')) }))
  .sort((a, b) => (a.id < b.id ? 1 : -1));

const normTitle = (s) => (s || '').replace(/\s+/g, '').toLowerCase();
const uniquePages = (() => {
  const seen = new Map();
  for (const p of pages) {
    const key = normTitle(byId.get(p.id)?.zhTitle || p.id);
    if (!seen.has(key)) seen.set(key, p);
  }
  return [...seen.values()];
})();
console.log(`去重：${pages.length} 天 → ${uniquePages.length} 部唯一电影`);

const LATEST = pages[0]?.id || '';
const LATEST_TITLE = byId.get(LATEST)?.zhTitle || '';
const MOVIE_TOTAL = uniquePages.length;

const assetTexts = ['site.css', 'site.js', 'contact.js', 'admin.js'].map((f) =>
  fs.readFileSync(path.join(ASSET_SRC, f), 'utf8'),
);
const VER = hashText(assetTexts.join('\n')).slice(0, 10);
const assetHref = (name) => `assets/${name}?v=${VER}`;

/* ---------- Shared UI fragments ---------- */
const MENU_CARDS = [
  { href: 'gallery.html', img: 'menu-1.webp', title: '海报图库', line: '按年代与片名翻阅高清海报' },
  { href: 'quotes.html', img: 'menu-2.webp', title: '经典台词', line: '一句台词，记住一部电影' },
  { href: 'analyses.html', img: 'menu-3.webp', title: '经典解析', line: '不剧透的编辑评语与看点' },
  { href: 'contact.html', img: 'menu-4.webp', title: '联系我们', line: '推荐、合作与留言板' },
];
const ARROW_CHEV = '<svg class="chev" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const BARS_SVG = '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const SKIP_LINK = '<a class="skip-link cmp-skip" href="#main-content">跳到主要内容</a>';
const SKIP_LINK_KIT = '<a class="skip-link" href="#main-content">跳到主要内容</a>';

function menuCardsHtml(prefix, landing) {
  if (landing) {
    return MENU_CARDS.map((c) => `<a class="menu-card span-3" href="${prefix}${c.href}">
        <div class="panel"><img class="frame__img" src="${prefix}art/${c.img}" alt="${escHtml(c.title)} 配图" width="600" height="338" loading="lazy" decoding="async"></div>
        <span class="t-card">${c.title}</span>
        <span class="t-small muted">${c.line}</span>
      </a>`).join('\n');
  }
  return MENU_CARDS.map((c) => `<a class="cmp-menu-card" href="${prefix}${c.href}">
        <span class="panel"><img src="${prefix}art/${c.img}" alt="${escHtml(c.title)} 配图" width="600" height="338" loading="lazy" decoding="async"></span>
        <span class="t-card">${c.title}</span>
        <span class="t-small">${c.line}</span>
      </a>`).join('\n');
}

/** Paper navigation bar for daily pages + tool pages (self-contained in site.css, no kit stylesheet). */
function navHtml(prefix, current, isDaily = false) {
  const cur = (href) => (current === href ? ' aria-current="page"' : '');
  const toc = isDaily ? '\n      <button class="cmp-navbar__link cmp-toc-trigger" type="button">目录</button>' : '';
  return `<header class="cmp-navbar">
  <div class="wrap cmp-navbar__bar">
    ${SKIP_LINK}
    <div class="cmp-navbar__links" role="navigation" aria-label="主导航">
      <div class="cmp-navbar__item">
        <a class="cmp-navbar__link" href="${prefix}archive.html">片单${ARROW_CHEV}</a>
        <div class="cmp-navbar__menu">
          <div class="cmp-navbar__menu-inner">
            <div class="cmp-menu-grid">
${menuCardsHtml(prefix, false)}
            </div>
          </div>
        </div>
      </div>
      <div class="cmp-navbar__item"><a class="cmp-navbar__link" href="${prefix}index.html"${cur('index.html')}>今日</a></div>
      <div class="cmp-navbar__item"><a class="cmp-navbar__link" href="${prefix}archive.html"${cur('archive.html')}>往期</a></div>
      <div class="cmp-navbar__item"><a class="cmp-navbar__link" href="${prefix}gallery.html"${cur('gallery.html')}>海报</a></div>
    </div>
    <a class="cmp-navbar__logo" href="${prefix}index.html"><span class="mark" data-mark="arc" aria-hidden="true"></span>银幕年鉴</a>
    <div class="cmp-navbar__actions">${toc}
      <button class="cmp-navbar__link" type="button" data-global-search>搜索</button>
      <a class="cmp-btn" href="${prefix}daily/${LATEST}.html">看今日推荐</a>
    </div>
    <button class="cmp-navbar__toggle" type="button" aria-expanded="false" aria-label="菜单">${BARS_SVG}</button>
  </div>
</header>`;
}

/** Kit navigation bar for the landing page (archive.html): header.nav.nav--split, handled by system.js. */
function landingNavHtml(current = 'archive.html') {
  const cur = (href) => (current === href ? ' aria-current="page"' : '');
  return `<header class="nav nav--split">
  <div class="wrap nav__bar">
    ${SKIP_LINK_KIT}
    <nav class="nav__links" aria-label="主导航">
      <div class="nav__item">
        <a class="nav__link" href="archive.html">片单${ARROW_CHEV}</a>
        <div class="nav__menu">
          <div class="wrap">
            <div class="grid">
${menuCardsHtml('', true)}
            </div>
          </div>
        </div>
      </div>
      <div class="nav__item"><a class="nav__link" href="index.html">今日</a></div>
      <div class="nav__item"><a class="nav__link" href="archive.html"${cur('archive.html')}>往期</a></div>
      <div class="nav__item"><a class="nav__link" href="gallery.html">海报</a></div>
    </nav>
    <a class="nav__logo" href="index.html"><span class="mark" data-mark="arc" aria-hidden="true"></span>银幕年鉴</a>
    <div class="nav__actions">
      <button class="nav__link" type="button" data-global-search>搜索</button>
      <a class="btn btn--primary" href="daily/${LATEST}.html">看今日推荐</a>
    </div>
    <button class="nav__toggle" type="button" aria-expanded="false" aria-label="菜单">${BARS_SVG}</button>
  </div>
</header>`;
}

function siteFootHtml(prefix) {
  return `<div class="cmp-site-foot">
  <div class="cmp-site-foot__inner">
    <a class="cmp-site-foot__brand" href="${prefix}index.html"><span class="mark" aria-hidden="true"></span>银幕年鉴</a>
    <div class="cmp-site-foot__links">
      <a href="${prefix}archive.html">往期档案</a>
      <a href="${prefix}gallery.html">海报图库</a>
      <a href="${prefix}quotes.html">经典台词</a>
      <a href="${prefix}analyses.html">经典解析</a>
      <a href="${prefix}contact.html">联系我们</a>
    </div>
    <p class="cmp-site-foot__note">每天一部公认经典 · 评分高 · 口碑好 · 不剧透</p>
  </div>
</div>`;
}

/** Analytics: identical payload, sent once on the first real interaction (no automation/headless noise). */
const TRACK_SCRIPT = `<script>
(function(){
  if(location.protocol!=='http:'&&location.protocol!=='https:')return;
  var sent=false;
  function send(){
    if(sent)return;sent=true;
    try{
      var SB='${SUPABASE_URL}',K='${SUPABASE_ANON}';
      var vid=localStorage.getItem('cm_vid');
      if(!vid){vid=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():(Date.now().toString(36)+Math.random().toString(36).slice(2,10));localStorage.setItem('cm_vid',vid);}
      var sid=sessionStorage.getItem('cm_sid');
      if(!sid){sid=Date.now().toString(36)+Math.random().toString(36).slice(2,10);sessionStorage.setItem('cm_sid',sid);}
      var p=location.pathname.replace(/^\\/classic-movie-site/,'')||'/';
      if(p==='/'||p==='')p='/index.html';
      var ref=document.referrer||'';
      if(ref&&ref.indexOf(location.host)>=0)ref='internal';
      if(ref.length>300)ref=ref.slice(0,300);
      fetch(SB+'/rest/v1/rpc/track_page_view',{method:'POST',keepalive:true,
        headers:{apikey:K,Authorization:'Bearer '+K,'Content-Type':'application/json'},
        body:JSON.stringify({p_path:p,p_ref:ref,p_vid:vid,p_sid:sid})}).catch(function(){});
    }catch(e){}
  }
  var opts={once:true,capture:true,passive:true};
  window.addEventListener('pointerdown',send,opts);
  window.addEventListener('keydown',send,opts);
  window.addEventListener('touchstart',send,opts);
})();
</script>`;

const DEALT_ROOT_STYLE = `<style>
:root{
  --p-bg:#f6f1e7;--p-surface:#ebe3d4;--p-ink:#2b241e;--p-muted:#6a5f54;
  --p-accent:#a3472b;--p-accent-ink:#ffffff;--p-action:#a3472b;--p-action-ink:#ffffff;
  --font-display:"Newsreader","Songti SC","STSong","Noto Serif SC","Source Han Serif SC",Georgia,serif;
  --font-text:"Hanken Grotesk","PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
  --display-weight:400;--display-tracking:-0.018em;--display-tracking-xl:-0.025em;
  --ly-scale:1.06;
}
</style>`;

const M_ENTER_SCRIPT = `<script>document.documentElement.classList.add('m-enter');setTimeout(function(){document.documentElement.classList.add('m-enter-done')},700)</script>`;

function shell({ title, description, current, body, extraScripts = '' }) {
  return `<!DOCTYPE html>
<html lang="zh-CN" data-type="service" data-radius="soft" data-buttons="solid">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="description" content="${escHtml(description || '银幕年鉴 · 每日一部公认经典电影推荐 · 海报图库 · 经典台词 · 影评解析')}">
<meta name="theme-color" content="#f6f1e7">
<meta name="site-kind" content="other">
<meta name="cmp-root" content="">
<title>${escHtml(title)}</title>
<link rel="icon" type="image/svg+xml" href="favicon.svg">
${FONT_PRECONNECT}
<link rel="stylesheet" href="${FONT_LINK}">
<link rel="stylesheet" href="${assetHref('site.css')}">
<script src="${assetHref('site.js')}" defer></script>
</head>
<body class="cmp-page">
${navHtml('', current)}
<main id="main-content" class="cmp-wrap">
${body}
</main>
<footer class="cmp-foot"><div class="cmp-foot__inner">
  <a class="cmp-foot__brand" href="index.html"><span class="mark" aria-hidden="true"></span>银幕年鉴</a>
  <div class="cmp-foot__links">
    <a href="archive.html">往期档案</a>
    <a href="gallery.html">海报图库</a>
    <a href="quotes.html">经典台词</a>
    <a href="analyses.html">经典解析</a>
    <a href="contact.html">联系我们</a>
    <a href="admin.html">管理后台</a>
  </div>
  <span>© 2026 银幕年鉴 · 每日一部公认经典</span>
</div></footer>
${TRACK_SCRIPT}
${extraScripts}
</body>
</html>`;
}

function landingShell({ title, description, body, footer }) {
  return `<!DOCTYPE html>
<html lang="zh-CN" data-type="service" data-radius="soft" data-buttons="solid" data-motion data-kit-system>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="description" content="${escHtml(description || '银幕年鉴 · 往期电影档案、高分片单与每日一部公认经典')}">
<meta name="theme-color" content="#f6f1e7">
<meta name="site-kind" content="other">
<meta name="cmp-root" content="">
<title>${escHtml(title)}</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="银幕年鉴">
<meta property="og:title" content="${escHtml(title)}">
<meta property="og:description" content="${escHtml(description || '银幕年鉴 · 往期电影档案、高分片单与每日一部公认经典')}">
<meta property="og:image" content="art/archive-hero.webp">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escHtml(title)}">
<meta name="twitter:description" content="${escHtml(description || '银幕年鉴 · 往期电影档案、高分片单与每日一部公认经典')}">
<meta name="twitter:image" content="art/archive-hero.webp">
<link rel="icon" type="image/svg+xml" href="favicon.svg">
${FONT_PRECONNECT}
<link rel="stylesheet" href="${FONT_LINK}">
<link rel="stylesheet" href="assets/system.css">
<link rel="stylesheet" href="assets/ui/cards.css">
<link rel="stylesheet" href="assets/motion/motion.css">
<link rel="stylesheet" href="assets/layout/layout.css">
<link rel="stylesheet" href="${assetHref('site.css')}">
${DEALT_ROOT_STYLE}
${M_ENTER_SCRIPT}
<script src="${assetHref('site.js')}" defer></script>
</head>
<body class="cmp-page cmp-landing">
${landingNavHtml('archive.html')}
<main id="main-content">
${body}
</main>
${footer}
${TRACK_SCRIPT}
<script type="module" src="assets/system.js"></script>
<script type="module" src="assets/motion/motion.js"></script>
</body>
</html>`;
}

function heroBlock({ eyebrow, titleHtml, desc, stats = [] }) {
  return `<section class="cmp-hero">
  <div class="cmp-eyebrow">${escHtml(eyebrow)}</div>
  <h1>${titleHtml}</h1>
  ${desc ? `<p>${escHtml(desc)}</p>` : ''}
  ${stats.length ? `<div class="cmp-hero-meta">${stats.map((s) => `<span class="cmp-stat-chip"><b>${escHtml(s[0])}</b>${escHtml(s[1])}</span>`).join('')}</div>` : ''}
</section>`;
}

function searchInput(id, placeholder, label = '片名搜索') {
  return `<div class="cmp-field cmp-field--search">
    <label for="${id}">${escHtml(label)}</label>
    <div class="cmp-search">
      <svg class="cmp-search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>
      <input id="${id}" type="search" autocomplete="off" placeholder="${escHtml(placeholder)}">
      <button class="cmp-search-clear" type="button" aria-label="清空搜索" hidden>×</button>
    </div>
  </div>`;
}

function selectField(id, label, options) {
  return `<div class="cmp-field cmp-field--select">
    <label for="${id}">${escHtml(label)}</label>
    <select class="cmp-select" id="${id}">${options}</select>
  </div>`;
}

function decadeButtons(id, items) {
  const decades = [...new Set(items.map((x) => Math.floor(Number(x.year) / 10) * 10).filter((n) => n >= 1900))].sort((a, b) => b - a);
  return `<div class="cmp-decades" id="${id}" role="group" aria-label="按年代筛选">
    <button class="cmp-tool-btn is-on" type="button" data-val="all">全部年代</button>
    ${decades.map((d) => `<button class="cmp-tool-btn" type="button" data-val="${d}">${d}s</button>`).join('')}
  </div>`;
}

const fmtDate = (d) => (/^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : String(d || ''));

function thumbUrl(imageUrl) {
  if (!imageUrl) return '';
  const m = /^posters\/([^/]+)\.(jpe?g|png|webp)$/i.exec(imageUrl);
  if (!m) return imageUrl;
  const rel = `posters/thumb/${m[1]}.webp`;
  return fs.existsSync(path.join(ROOT, 'public', rel)) ? rel : imageUrl;
}

function topRating(m) {
  const r = m?.ratings?.find((x) => /豆瓣/.test(x.source || '')) || m?.ratings?.[0];
  if (!r) return '';
  const cleanSource = String(r.source || '').replace(/\s+/g, '');
  return `${cleanSource.length > 4 ? '评分' : cleanSource} ${String(r.value || '').split('/')[0].trim()}`.trim();
}

/* ---------- Build clean output directory ---------- */
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'daily'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'art'), { recursive: true });
for (const name of ['site.css', 'site.js', 'contact.js', 'admin.js']) {
  const text = fs.readFileSync(path.join(ASSET_SRC, name), 'utf8')
    .replaceAll('__CMP_SB_URL__', SUPABASE_URL)
    .replaceAll('__CMP_SB_ANON__', SUPABASE_ANON);
  fs.writeFileSync(path.join(DIST, 'assets', name), text);
}
// Untouched design-taste-frontend kit (only used by the landing page).
if (fs.existsSync(KIT_SRC)) fs.cpSync(KIT_SRC, path.join(DIST, 'assets'), { recursive: true });
if (fs.existsSync(path.join(ROOT, 'public/favicon.svg'))) {
  fs.copyFileSync(path.join(ROOT, 'public/favicon.svg'), path.join(DIST, 'favicon.svg'));
}
for (const name of ['archive-hero', 'archive-hero-800', 'archive-hero-1440', 'featured-1', 'featured-1-640', 'featured-2', 'featured-2-640', 'featured-3', 'featured-3-640', 'featured-4', 'featured-4-640', 'featured-5', 'featured-5-640', 'menu-1', 'menu-2', 'menu-3', 'menu-4']) {
  const src = path.join(ROOT, 'public/art', `${name}.webp`);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(DIST, 'art', `${name}.webp`));
}

// Copy original posters (full-res downloads) and lightweight WebP thumbnails.
const POSTERS_SRC = path.join(ROOT, 'public/posters');
if (fs.existsSync(POSTERS_SRC)) fs.cpSync(POSTERS_SRC, path.join(DIST, 'posters'), { recursive: true });

// Art WebPs are copied only if referenced (tracked dynamically during page build).
const usedArt = new Set();

/* ---------- 1) Daily original pages + home (original look preserved; only paper chrome is injected) ---------- */
function pagerHtmlFor(p, prefix) {
  const key = normTitle(byId.get(p.id)?.zhTitle || p.id);
  const idx = uniquePages.findIndex((u) => normTitle(byId.get(u.id)?.zhTitle || u.id) === key);
  const newer = idx > 0 ? uniquePages[idx - 1] : null;
  const older = idx >= 0 && idx < uniquePages.length - 1 ? uniquePages[idx + 1] : null;
  const link = (target, cls, label) => target
    ? `<a class="cmp-pager-link ${cls}" href="${prefix}daily/${target.id}.html"><small>${label}</small><b>${escHtml(byId.get(target.id)?.zhTitle || target.id)}</b></a>`
    : `<span class="cmp-pager-link ${cls}" style="opacity:.35"><small>${label}</small><b>—</b></span>`;
  return `<div class="cmp-pager"><div class="cmp-pager-inner">
    ${link(newer, 'prev', '← 更新一期')}
    <div class="cmp-pager-center">
      <a href="${prefix}archive.html">往期总览</a>
      <button type="button" data-fav-id="${escHtml(p.id)}" data-fav-label>☆ 收藏本片</button>
    </div>
    ${link(older, 'next', '更早一期 →')}
  </div></div>`;
}

for (const p of pages) {
  const html = fs.readFileSync(path.join(SRC, p.file), 'utf8');
  const pager = pagerHtmlFor(p, '../');
  const out = enhanceDailyHtml(html, {
    prefix: '../',
    movieId: p.id,
    cssHref: `../${assetHref('site.css')}`,
    jsHref: `../${assetHref('site.js')}`,
    navHtml: navHtml('../', '', true),
    siteFootHtml: siteFootHtml('../'),
    pagerHtml: pager,
    scriptsHtml: TRACK_SCRIPT,
    manifest: artManifest,
  });
  // Record art files referenced by this page so unused pre-rendered assets are not shipped.
  for (const m of out.matchAll(/\.\.\/art\/([a-f0-9]+\.webp)/g)) usedArt.add(m[1]);
  fs.writeFileSync(path.join(DIST, 'daily', `${p.id}.html`), out);
}

if (pages[0]) {
  const html = fs.readFileSync(path.join(SRC, pages[0].file), 'utf8');
  const homePager = pagerHtmlFor(pages[0], '');
  const out = enhanceDailyHtml(html, {
    prefix: '',
    movieId: pages[0].id,
    cssHref: assetHref('site.css'),
    jsHref: assetHref('site.js'),
    navHtml: navHtml('', 'index.html', true),
    siteFootHtml: siteFootHtml(''),
    pagerHtml: homePager,
    scriptsHtml: TRACK_SCRIPT,
    manifest: artManifest,
  });
  for (const m of out.matchAll(/(?:\.\.\/)?art\/([a-f0-9]+\.webp)/g)) usedArt.add(m[1]);
  fs.writeFileSync(path.join(DIST, 'index.html'), out);
  console.log(`首页 ← ${pages[0].id}（${byId.get(pages[0].id)?.zhTitle || ''}）`);
}
// Include art referenced by poster replacements on all pages (incl. above), copy once.
for (const hash of Object.keys(artManifest)) {
  const rel = artManifest[hash].file;
  if (usedArt.has(path.basename(rel))) {
    const dest = path.join(DIST, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'public', rel), dest);
  }
}
console.log(`原版增强页：${pages.length} 份；外链概念海报 WebP 文件：${usedArt.size} 个`);

/* ---------- 2) Archive = landing page (kit structure, poster wall first: 8 initial cards + compact data) ---------- */
const ARCHIVE_INIT = 8;
const archiveCompact = uniquePages.map((p) => {
  const m = byId.get(p.id) || {};
  const date = m.date || p.id.replace(/-.*$/, '');
  const rating = topRating(m);
  return [p.id, m.zhTitle || p.id, m.enTitle || '', m.year || '', date, galleryById.get(p.id)?.imageUrl || '', rating, String(m.meta || '').slice(0, 48)];
});
function thumbOf(full) {
  const m = /^posters\/([^/]+)\.(jpe?g|png|webp)$/i.exec(full || '');
  return m ? `posters/thumb/${m[1]}.webp` : (full || '');
}
function archiveRowHtml(r, idx) {
  const [id, t, e, y, date, full, rating] = r;
  const th = thumbOf(full);
  return `<div class="cmp-row cmp-archive-item" data-id="${escHtml(id)}">
  ${th ? `<img class="cmp-row-thumb" src="${escHtml(th)}" alt="${escHtml(t)} 海报" width="320" height="427" loading="lazy" decoding="async">` : ''}<span class="cmp-row-idx">${String(idx + 1).padStart(3, '0')}</span>
  <a class="cmp-row-main" href="daily/${escHtml(id)}.html"><span class="d">${escHtml(fmtDate(date))}</span><span class="cmp-row-info"><span class="t">${escHtml(t)}</span>${e ? `<span class="e">${escHtml(e)}</span>` : ''}</span></a>
  <span class="cmp-row-side">${rating ? `<span class="cmp-row-rating">${escHtml(rating)}</span>` : ''}<span class="y">${escHtml(y)}</span><button class="cmp-fav" type="button" data-fav-id="${escHtml(id)}" aria-label="收藏本片"></button><span class="cmp-arrow">→</span></span>
</div>`;
}
const archiveRows = archiveCompact.slice(0, ARCHIVE_INIT).map(archiveRowHtml).join('\n');
const archiveNoscriptLinks = archiveCompact.map((r) => `<a class="cmp-row" href="daily/${escHtml(r[0])}.html"><span class="t">${escHtml(r[1])}</span><span class="y">${escHtml(r[3])}</span></a>`).join('\n');
const archiveYears = new Set(uniquePages.map((p) => byId.get(p.id)?.year).filter(Boolean)).size;

const FEATURED = selectDailyFeatured({ movies, galleryById, count: 5, now: BUILD_NOW }).chosen.map((m) => ({
  id: m.id,
  line: featuredLine(m),
  rating: topRating(m),
}));
const featuredRows = FEATURED.map((f, i) => {
  const m = byId.get(f.id) || {};
  const rating = f.rating || topRating(m);
  return `<li data-peek-to="f${i + 1}" tabindex="0"><a class="rows__name" href="daily/${escHtml(f.id)}.html">${escHtml(m.zhTitle || f.id)}</a><p>${escHtml(f.line)}</p><span class="rows__value">${escHtml(rating || '经典')}</span></li>`;
}).join('\n');
const featuredPics = FEATURED.map((f, i) => {
  const m = byId.get(f.id) || {};
  return `<img class="frame__img" src="art/featured-${i + 1}.webp" srcset="art/featured-${i + 1}-640.webp 640w, art/featured-${i + 1}.webp 960w" sizes="(max-width: 639px) 92vw, (max-width: 1023px) 100vw, 50vw" alt="${escHtml(m.zhTitle || f.id)} 海报" width="960" height="640" loading="lazy" decoding="async" data-peek-for="f${i + 1}"${i === 0 ? '' : ' hidden'}>`;
}).join('\n');

const archiveLandingBody = `<section class="hero hero--photo" data-enter data-calm="left" aria-labelledby="hero-h">
  <img class="hero__bg" src="art/archive-hero.webp" srcset="art/archive-hero-800.webp 800w, art/archive-hero-1440.webp 1440w, art/archive-hero.webp 1920w" sizes="(max-width: 639px) 480px, 100vw" alt="夜色玄关里挂着西装与公文包，门厅暖灯亮起" width="1920" height="1200" fetchpriority="high" style="--ly-pos:62% 50%;--ly-pos-phone:72% 50%">
  <div class="wrap">
    <div class="hero-text">
      <div class="hero__text">
        <h1 id="hero-h">经典 电影年鉴</h1>
        <p class="hero__lead">每天 一部 好片，从 海报 到 台词，从 影评 到 幕后，陪 你 慢慢 看完 一部 电影。</p>
        <p class="t-small muted">已收录 ${MOVIE_TOTAL} 期不剧透推荐，每日更新海报与台词</p>
        <div class="btn-row">
          <a class="btn btn--primary" href="daily/${LATEST}.html">阅读今日推荐</a>
          <a class="btn btn--secondary" href="#archive">浏览往期片单</a>
        </div>
      </div>
    </div>
  </div>
</section>

<section class="section" id="archive" style="--h: 2" aria-labelledby="archive-h">
  <div class="wrap">
    <div class="section-head">
      <h2 id="archive-h">往期 电影档案</h2>
      <p>按推荐时间、上映年代或评分慢慢翻阅，也可以搜索片名与导演，星标收藏你的私人片单。</p>
    </div>
    <div class="cmp-toolbar">
      ${searchInput('archive-q', '搜索中文 / 英文片名、导演、年份…', '片名搜索')}
      ${selectField('archive-sort', '排序', `<option value="date-desc">最新推荐优先</option><option value="year-desc">上映年份（新→旧）</option><option value="year-asc">上映年份（旧→新）</option><option value="title">按片名排序</option>`)}
      <button class="cmp-tool-btn" id="archive-fav-only" type="button" aria-pressed="false">★ 我的收藏 <span data-fav-count>0</span></button>
      <div class="cmp-segmented" role="group" aria-label="显示方式">
        <button class="cmp-tool-btn" type="button" data-view="list" aria-pressed="false">列表</button>
        <button class="cmp-tool-btn is-on" type="button" data-view="grid" aria-pressed="true">海报墙</button>
      </div>
    </div>
    <div class="cmp-result-bar"><span id="archive-count">共 <b>${MOVIE_TOTAL}</b> 部影片</span><span>${archiveYears} 个上映年份 · 星标保存在本机</span></div>
    ${decadeButtons('archive-decades', uniquePages.map((p) => ({ year: byId.get(p.id)?.year })))}
    <div class="cmp-archive-list is-grid" id="archive-list" data-init-limit="${ARCHIVE_INIT}">${archiveRows}</div>
    <div class="cmp-empty" id="archive-empty" hidden>没有找到符合条件的影片，试试更换关键词或年代</div>
    <div class="cmp-load-more" id="archive-more-wrap"><button class="cmp-btn cmp-btn--ghost" id="archive-more" type="button">加载更多</button></div>
    <noscript><div class="cmp-archive-list" style="margin-top:20px">${archiveNoscriptLinks}</div></noscript>
    <script type="application/json" id="archive-data">${JSON.stringify(archiveCompact).replace(/</g, '\\u003c')}</script>
  </div>
</section>

<section class="section" id="featured" aria-labelledby="featured-h">
  <div class="wrap">
    <div class="section-head">
      <h2 id="featured-h">高分 电影片单</h2>
      <p>每日轮换的高分经典，附评分与看点</p>
    </div>
    <div class="grid fill cmp-featured-list" data-peek>
      <ul class="rows span-6">
${featuredRows}
      </ul>
      <div class="frame frame--photo frame--fill span-6 start-7 cmp-featured-frame">
${featuredPics}
      </div>
    </div>
  </div>
</section>

<section class="section statement cmp-statement" data-moment="word-highlight" id="manifesto" aria-label="银幕年鉴选片宣言">
  <div class="wrap">
    <p class="t-label muted">银幕年鉴 · 选片标准</p>
    <p class="mo-wh__text"><strong>好电影</strong> 不喧哗 它 把 一个人 的一生、一个 时代 的 体温 安静地 放进 两个 小时 里 等 我们 坐下 来 与 另一个 灵魂 相遇</p>
  </div>
</section>`;

const landingFooter = `<footer class="footer closing g2m">
  <div class="wrap">
    <div class="closing__cta close--type">
      <div class="section-head">
        <h2>今晚，挑一部电影慢慢看</h2>
        <p class="t-small muted">${MOVIE_TOTAL} 期不剧透推荐，每天一部公认经典。</p>
      </div>
      <a class="btn btn--primary btn--xl" href="daily/${LATEST}.html">阅读今日推荐<svg class="m-arrow" viewBox="0 0 12 12" aria-hidden="true"><path class="m-arrow__stem" d="M1 6h8"/><path class="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5"/></svg></a>
    </div>
    <div class="closing__links">
      <div class="grid">
        <div class="span-4">
          <a class="footer__mark nav__logo" href="index.html"><span class="mark" data-mark="arc" aria-hidden="true"></span>银幕年鉴</a>
          <p class="footer__lede">每天 一部 公认 经典，把 好电影 慢慢 读完。</p>
        </div>
        <div class="footer__col span-2">
          <h3>浏览</h3>
          <ul>
            <li><a href="index.html">今日推荐</a></li>
            <li><a href="archive.html">往期档案</a></li>
            <li><a href="gallery.html">海报图库</a></li>
          </ul>
        </div>
        <div class="footer__col span-2">
          <h3>阅读</h3>
          <ul>
            <li><a href="quotes.html">经典台词</a></li>
            <li><a href="analyses.html">经典解析</a></li>
            <li><a href="contact.html">联系我们</a></li>
          </ul>
        </div>
        <div class="footer__col span-2">
          <h3>开始</h3>
          <ul>
            <li><a href="daily/${LATEST}.html">今日推荐</a></li>
            <li><a href="#archive">片名搜索</a></li>
          </ul>
        </div>
        <div class="footer__col span-2">
          <h3>关于</h3>
          <ul>
            <li><a href="admin.html">管理后台</a></li>
            <li><a href="contact.html#cmp-msg-form">留言板</a></li>
          </ul>
        </div>
      </div>
      <div class="footer__legal">
        <span>© 2026 银幕年鉴 · 每日一部公认经典</span>
        <a href="admin.html">管理后台</a>
        <details class="credits"><summary>海报与资料来源</summary><p>海报来自公开电影资料，仅用于影片介绍与推荐；评分引用豆瓣电影等公开评分。</p></details>
      </div>
    </div>
  </div>
</footer>`;

fs.writeFileSync(path.join(DIST, 'archive.html'), landingShell({
  title: '银幕年鉴: 往期 电影档案',
  description: '银幕年鉴往期电影档案：按年代与片名翻阅每日经典推荐，查看高分片单与选片标准。',
  body: archiveLandingBody,
  footer: landingFooter,
}));

/* ---------- 3) Gallery (16 initial cards, full-res download links intact) ---------- */
const posterItems = uniquePages.map((p) => {
  const m = byId.get(p.id) || {};
  const g = galleryById.get(p.id);
  if (!g?.imageUrl) return null;
  const ext = (g.imageUrl.match(/\.(jpe?g|png|webp)$/i) || ['.jpg'])[0];
  const safeTitle = String(m.zhTitle || p.id).replace(/[\\/:*?"<>|]/g, '');
  const full = g.imageUrl;
  return { i: p.id, t: m.zhTitle || p.id, e: m.enTitle || '', y: m.year || '', th: thumbUrl(full), f: full, dl: `${safeTitle}${m.year ? '-' + m.year : ''}-海报${ext}` };
}).filter(Boolean);

function posterCardStatic(x) {
  const full = x.f;
  const thumb = x.th;
  return `<div class="cmp-poster cmp-card" data-id="${escHtml(x.i)}">
  <div class="cmp-poster-media">
    <a class="cmp-poster-link" href="daily/${escHtml(x.i)}.html"><img src="${escHtml(thumb)}" alt="${escHtml(x.t + ' 海报')}" width="320" height="427" loading="lazy" decoding="async"></a>
    <button class="cmp-fav" type="button" data-fav-id="${escHtml(x.i)}" aria-label="收藏"></button>
    <div class="cmp-poster-ops"><button class="cmp-mini-pill" type="button" data-preview="${escHtml(x.i)}">预览</button></div>
    <a class="dl" href="${escHtml(full)}" download="${escHtml(x.dl)}" title="下载高清原图">↓ 下载</a>
  </div>
  <a class="cmp-poster-link" href="daily/${escHtml(x.i)}.html"><div class="cap"><b>${escHtml(x.t)}</b><span>${escHtml((x.y ? x.y + ' · ' : '') + (x.e || ''))}</span></div></a>
</div>`;
}

const galleryDataJson = JSON.stringify(posterItems.map((x) => [x.i, x.t, x.e, x.y, x.f])).replace(/</g, '\\u003c');
const galleryNoscriptLinks = posterItems.map((x) => `<a class="cmp-row" href="daily/${escHtml(x.i)}.html"><span class="t">${escHtml(x.t)}</span><span class="y">${escHtml(x.y)}</span></a>`).join('\n');
const galleryBody = `${heroBlock({
  eyebrow: 'POSTER GALLERY',
  titleHtml: '电影<em>海报</em>',
  desc: '轻量缩略图秒开浏览，支持按年代与片名筛选、收藏、高清预览灯箱。下载按钮始终保存原始高清海报文件。',
  stats: [[posterItems.length, '部精选海报'], ['WebP', '轻量缩略图'], ['原图', '高清下载保留']],
})}
<div class="cmp-toolbar">
  ${searchInput('gallery-q', '搜索海报片名、英文名、年份…', '海报搜索')}
  ${selectField('gallery-sort', '排序', `<option value="date-desc">最新推荐优先</option><option value="year-desc">上映年份（新→旧）</option><option value="year-asc">上映年份（旧→新）</option><option value="title">按片名排序</option>`)}
  <button class="cmp-tool-btn" id="gallery-fav-only" type="button">★ 只看收藏 <span data-fav-count>0</span></button>
</div>
<div class="cmp-result-bar"><span id="gallery-count">共 <b>${posterItems.length}</b> 张海报</span><span>点「预览」查看高清大图 · 点海报进入完整推荐</span></div>
${decadeButtons('gallery-decades', posterItems.map((x) => ({ year: x.y })))}
<div class="cmp-grid p4" id="gallery-grid">${posterItems.slice(0, 16).map(posterCardStatic).join('\n')}</div>
<div class="cmp-empty" id="gallery-empty" hidden>没有找到匹配的海报</div>
<div class="cmp-load-more" id="gallery-more-wrap"><button class="cmp-btn cmp-btn--ghost" id="gallery-more" type="button">加载更多</button></div>
<noscript><style>#gallery-grid,#gallery-more-wrap{display:none!important}</style><div class="cmp-archive-list">${galleryNoscriptLinks}</div></noscript>
<script type="application/json" id="gallery-data">${galleryDataJson}</script>`;
fs.writeFileSync(path.join(DIST, 'gallery.html'), shell({ title: '银幕年鉴: 电影海报', description: '银幕年鉴电影海报图库：WebP 缩略图快速浏览，支持高清预览与原始海报下载。', current: 'gallery.html', body: galleryBody }));

/* ---------- 4) Quotes ---------- */
const cleanQuotes = (s) => String(s || '').replace(/["“”„‟「」『』'‘’‚‛›‹]/g, '').replace(/\s{2,}/g, ' ').trim();
const seenQuotes = new Set();
const quoteData = [];
for (const p of uniquePages) {
  const m = byId.get(p.id) || {};
  for (const q of m.quotes || []) {
    const text = cleanQuotes(q.text);
    const who = cleanQuotes(q.who);
    if (!text) continue;
    const key = text.replace(/\s+/g, '');
    if (seenQuotes.has(key)) continue;
    seenQuotes.add(key);
    quoteData.push({ text, who, id: p.id, title: m.zhTitle || p.id, year: m.year || '' });
  }
}
const quoteCards = quoteData.map((q) => `<div class="cmp-quote cmp-card">
  <div class="cmp-quote-mark">“</div>
  <p>${escHtml(q.text)}</p>
  ${q.who ? `<div class="w">— ${escHtml(q.who)}</div>` : ''}
  <div class="cmp-quote-foot"><div class="f"><a href="daily/${escHtml(q.id)}.html">《${escHtml(q.title)}》${q.year ? ' · ' + escHtml(q.year) : ''} ↗</a></div></div>
</div>`).join('\n');
const firstQuote = quoteData[0];
const quotesBody = `${heroBlock({
  eyebrow: 'LINES THAT STAY',
  titleHtml: '经典<em>台词</em>',
  desc: '那些值得被反复念起的句子。支持全文检索、一键复制与随机抽取，让下一部电影或下一句话自己找到你。',
  stats: [[quoteData.length, '句去重台词'], ['一键', '复制分享']],
})}
<div class="cmp-quote-spot">
  <div class="cmp-quote-spot-label">今日一句 · DAILY LINE</div>
  <blockquote id="quote-spot-text">${escHtml(firstQuote?.text || '')}</blockquote>
  <div class="cmp-quote-spot-foot">
    <span id="quote-spot-meta">${firstQuote ? `<a href="daily/${escHtml(firstQuote.id)}.html">${escHtml(firstQuote.who ? firstQuote.who + ' · ' : '')}《${escHtml(firstQuote.title)}》</a>` : ''}</span>
    <button class="cmp-btn cmp-btn--ghost cmp-btn--sm" type="button" data-random-quote="spot">✦ 换一句</button>
  </div>
</div>
<div class="cmp-toolbar">
  ${searchInput('quotes-q', '搜索台词内容、角色或电影名…', '台词搜索')}
  <button class="cmp-tool-btn" type="button" data-random-quote="scroll">✦ 随机一句</button>
</div>
<div class="cmp-result-bar"><span id="quotes-count">共 <b>${quoteData.length}</b> 句台词</span><span>点击卡片右下角「复制」带走它</span></div>
<div class="cmp-grid p2 quotes-grid" id="quotes-grid">${quoteCards}</div>
<div class="cmp-empty" id="quotes-empty" hidden>没有找到匹配的台词</div>`;
fs.writeFileSync(path.join(DIST, 'quotes.html'), shell({ title: '银幕年鉴: 经典台词', description: '银幕年鉴经典台词库：支持全文搜索、一键复制与随机抽取。', current: 'quotes.html', body: quotesBody }));

/* ---------- 5) Analyses ---------- */
const reviewItems = uniquePages.filter((p) => byId.get(p.id)?.review);
const reviewYears = [...new Set(reviewItems.map((p) => byId.get(p.id)?.year).filter(Boolean))].sort((a, b) => Number(b) - Number(a));
const analysisCards = reviewItems.map((p) => {
  const m = byId.get(p.id);
  const thumb = thumbUrl(galleryById.get(p.id)?.imageUrl);
  const excerpt = m.review.length > 112 ? `${m.review.slice(0, 112)}…` : m.review;
  return `<article class="cmp-review cmp-card" data-year="${escHtml(m.year || '')}">
  <div class="cmp-review-head">
    ${thumb ? `<img class="cmp-review-poster" src="${escHtml(thumb)}" alt="" width="46" height="62" loading="lazy" decoding="async">` : ''}
    <div class="cmp-review-head-text"><h3><a href="daily/${escHtml(p.id)}.html">${escHtml(m.zhTitle)}</a></h3><div class="y">${escHtml(m.year || '')} · 推荐于 ${escHtml(fmtDate(m.date || p.id))}</div></div>
  </div>
  <p>${escHtml(excerpt)}</p>
  <a class="cmp-review-more" href="daily/${escHtml(p.id)}.html">阅读完整解析 →</a>
</article>`;
}).join('\n');
const analysesBody = `${heroBlock({
  eyebrow: 'CRITICAL NOTES',
  titleHtml: '经典<em>解析</em>',
  desc: '不剧透的编辑评语与观影线索：为什么这部电影值得花两个小时，以及观看时可以留意的细节。',
  stats: [[reviewItems.length, '篇编辑解析'], [reviewYears.length, '个年份可选']],
})}
<div class="cmp-toolbar">
  ${searchInput('analyses-q', '搜索片名、导演或评语中的关键词…', '解析搜索')}
  ${selectField('analyses-year', '上映年份', `<option value="all">全部上映年份</option>${reviewYears.map((y) => `<option value="${escHtml(y)}">${escHtml(y)} 年</option>`).join('')}`)}
  <button class="cmp-tool-btn" id="analyses-random" type="button">✦ 随机挑一部</button>
</div>
<div class="cmp-result-bar"><span id="analyses-count">共 <b>${reviewItems.length}</b> 篇解析</span><span>点击标题或底部链接进入完整推荐页</span></div>
<div class="cmp-grid p3" id="analyses-grid">${analysisCards}</div>
<div class="cmp-empty" id="analyses-empty" hidden>没有找到匹配的解析</div>`;
fs.writeFileSync(path.join(DIST, 'analyses.html'), shell({ title: '银幕年鉴: 经典解析', description: '银幕年鉴经典电影解析：不剧透的编辑评语与观影线索。', current: 'analyses.html', body: analysesBody }));

/* ---------- 6) Contact ---------- */
const contactBody = `${heroBlock({
  eyebrow: 'CONTACT & CO-CREATION',
  titleHtml: '联系<em>我们</em>',
  desc: '推荐一部你心中的经典，聊聊内容合作，或者只是打声招呼。每一封留言都会认真阅读。',
  stats: [['24h', '工作日响应'], ['3 步', '提交 · 审核 · 展示']],
})}
<div class="cmp-grid p2">
  <div class="cmp-info cmp-card">
    <h3>商务合作</h3>
    <div class="r"><b>合作邮箱</b><a href="mailto:499147375@qq.com">499147375@qq.com</a><button class="cmp-copy cmp-inline-copy" type="button" data-copy-value="499147375@qq.com">复制</button></div>
    <div class="r"><b>响应时间</b><span>工作日 24 小时内回复</span></div>
    <div class="r"><b>合作方向</b><span>品牌联名 · 内容授权 · 媒体合作 · 活动策划</span></div>
  </div>
  <div class="cmp-info cmp-card">
    <h3>联系方式</h3>
    <div class="r"><b>合作邮箱</b><span>499147375@qq.com</span></div>
    <div class="r"><b>商务微信</b><span>499147375</span><button class="cmp-copy cmp-inline-copy" type="button" data-copy-value="499147375">复制</button></div>
    <div class="r"><b>微信公众号</b><span>经典电影推荐</span></div>
    <div class="r"><b>办公地址</b><span>浙江省宁波市北仑区小港街道田洋乐党群服务中心</span></div>
  </div>
</div>
<div class="cmp-info cmp-card" style="margin-top:20px">
  <div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">留言板</h3><span style="font-size:12px;color:var(--p-muted)" id="cmp-char-count">0 / 500</span></div>
  <form class="cmp-form" id="cmp-msg-form">
    <label>称呼<input name="name" type="text" maxlength="30" placeholder="你的昵称" autocomplete="nickname" required></label>
    <label>联系方式（选填）<input name="contact" type="text" maxlength="80" placeholder="邮箱 / 微信 / 电话"></label>
    <label class="full">留言内容<textarea name="content" rows="5" maxlength="500" placeholder="想推荐的电影、想说的话、合作意向……（至少 5 个字）" required></textarea></label>
    <div class="full" style="display:flex;align-items:center;gap:16px;flex-wrap:wrap"><button class="cmp-btn" type="submit">提交留言</button><span style="font-size:12px;color:var(--p-muted)">留言经审核通过后公开展示</span></div>
    <div class="full"><div class="cmp-flash" id="cmp-flash" role="status"></div></div>
  </form>
  <div id="cmp-msgs" style="margin-top:14px"></div>
</div>`;
fs.writeFileSync(path.join(DIST, 'contact.html'), shell({
  title: '银幕年鉴: 联系我们',
  description: '联系银幕年鉴：推荐电影、内容合作或留言。',
  current: 'contact.html',
  body: contactBody,
  extraScripts: `<script src="${assetHref('contact.js')}" defer></script>`,
}));

/* ---------- 7) Admin ---------- */
const moviesTitleMap = Object.fromEntries(movies.map((m) => [m.id, m.zhTitle || m.id]));
const adminBody = `<section class="cmp-hero">
  <div class="cmp-eyebrow">SITE ANALYTICS & MODERATION</div>
  <h1>管理<em>后台</em></h1>
  <p>访问数据看板与留言审核。登录状态仅保存在当前浏览器，所有接口继续受 Supabase 管理员权限保护。</p>
</section>
<div id="adm-login" class="cmp-info cmp-card adm-box">
  <h3>管理员登录</h3>
  <form class="cmp-form" id="adm-form" style="grid-template-columns:1fr">
    <label>邮箱<input name="email" type="email" autocomplete="username" placeholder="admin@classicmovie.local" required></label>
    <label>密码<input name="pw" type="password" autocomplete="current-password" placeholder="管理员密码" required></label>
    <div><button class="cmp-btn" type="submit">登 录</button><div class="cmp-flash" id="adm-msg"></div></div>
  </form>
</div>
<div id="adm-dash" style="display:none">
  <div class="adm-bar" id="adm-bar"><span id="adm-user"></span><button class="cmp-btn adm-mini" id="adm-refresh" type="button">刷新数据</button><button class="cmp-btn cmp-btn--ghost adm-mini" id="adm-logout" type="button">退出登录</button></div>
  <div class="cmp-grid p4" id="adm-cards"></div>
  <div class="cmp-info cmp-card" style="margin-top:18px"><h3>每日趋势（近 14 天）</h3><div id="adm-trend"></div></div>
  <div class="cmp-grid p2" style="margin-top:18px">
    <div class="cmp-info cmp-card"><h3>页面排行（近 30 天）</h3><div id="adm-pages"></div></div>
    <div class="cmp-info cmp-card"><h3>来源排行（近 30 天）</h3><div id="adm-refs"></div></div>
  </div>
  <div class="cmp-info cmp-card" style="margin-top:18px"><h3>最近访问</h3><div id="adm-recent"></div></div>
  <div class="cmp-info cmp-card" style="margin-top:18px"><h3>留言板审核</h3><div id="adm-msgs"></div></div>
</div>
<script type="application/json" id="adm-movies-data">${JSON.stringify(moviesTitleMap).replace(/</g, '\\u003c')}</script>`;
fs.writeFileSync(path.join(DIST, 'admin.html'), shell({
  title: '银幕年鉴: 管理后台',
  description: '银幕年鉴管理后台：访问数据看板与留言审核。',
  current: '',
  body: adminBody,
  extraScripts: `<script src="${assetHref('admin.js')}" defer></script>`,
}));

/* ---------- 8) Search index (lazy-loaded only when search opens) ---------- */
const searchMovies = uniquePages.map((p) => {
  const m = byId.get(p.id) || {};
  return { i: p.id, t: m.zhTitle || p.id, e: m.enTitle || '', y: m.year || '', d: m.date || '', k: String(m.meta || '').slice(0, 80), h: `daily/${p.id}.html` };
});
const searchQuotes = quoteData.map((q) => ({ t: q.text, w: q.who, m: q.title, h: `daily/${q.id}.html` }));
const searchIndexJson = JSON.stringify({ m: searchMovies, q: searchQuotes });
fs.writeFileSync(path.join(DIST, 'assets/search-index.json'), searchIndexJson);
// The Vite/React fallback (tools/copy-pages.mjs) serves daily pages from public/daily and reads public/assets/search-index.json.
fs.mkdirSync(path.join(ROOT, 'public/assets'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'public/assets/search-index.json'), searchIndexJson);

/* ---------- 9) 404 fallback ---------- */
const body404 = `${heroBlock({ eyebrow: '404 · REEL NOT FOUND', titleHtml: '页面<em>不存在</em>', desc: '这卷胶片似乎不在片架上，试试下面的入口继续浏览。' })}
<div class="cmp-grid p4">${[['index.html', '今日推荐'], ['archive.html', '往期档案'], ['gallery.html', '海报图库'], ['quotes.html', '经典台词']].map(([h, l]) => `<a class="cmp-card cmp-review" href="${h}" style="text-decoration:none"><h3><span style="color:var(--p-ink)">${l}</span></h3><span class="cmp-review-more">进入 ${l} →</span></a>`).join('')}</div>`;
fs.writeFileSync(path.join(DIST, '404.html'), shell({ title: '银幕年鉴: 页面不存在', current: '', body: body404 }));

const totalHtmlBytes = fs.readdirSync(path.join(DIST, 'daily'))
  .filter((f) => f.endsWith('.html'))
  .reduce((s, f) => s + fs.statSync(path.join(DIST, 'daily', f)).size, 0) + fs.statSync(path.join(DIST, 'index.html')).size;
console.log(`静态站构建完成 → dist/（每日 HTML 总计 ${(totalHtmlBytes / 1048576).toFixed(2)} MB）`);

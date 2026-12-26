#!/usr/bin/env node
/**
 * 增量生成性能资产：
 *   1. 海报 WebP 缩略图 → public/posters/thumb/（原图保留给高清下载）
 *   2. 静态概念海报 SVG 预渲染 → public/art/<hash>.webp
 *   3. art-manifest.json 与 React 外部电影数据 public/data/movies.json
 *
 * 支持 --force 强制重建；日常同步只处理新增或变更文件，通常不到 1 秒。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { selectDailyFeatured } from './lib/daily-featured.mjs';
import {
  hashText,
  isOptimizablePoster,
  svgMeta,
  extractTopSvgs,
  writeReactMovieData,
} from './lib/page-optimize.mjs';

const DEFAULT_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

async function mapPool(items, concurrency, fn) {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      await fn(items[i], i);
    }
  });
  await Promise.all(workers);
}

async function prepareThumbs(ROOT, force) {
  const gallery = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/gallery.json'), 'utf8'));
  const jobs = [];
  for (const g of gallery) {
    if (!g.imageUrl || !/^posters\/[^/]+\.(jpe?g|png|webp)$/i.test(g.imageUrl)) continue;
    const src = path.join(ROOT, 'public', g.imageUrl);
    if (!fs.existsSync(src)) continue;
    const out = path.join(ROOT, 'public/posters/thumb', path.basename(g.imageUrl).replace(/\.[^.]+$/, '.webp'));
    if (!force && fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs) continue;
    jobs.push({ src, out });
  }
  fs.mkdirSync(path.join(ROOT, 'public/posters/thumb'), { recursive: true });
  let bytes = 0;
  await mapPool(jobs, 10, async ({ src, out }) => {
    const buf = await sharp(src)
      .rotate()
      .resize({ width: 320, withoutEnlargement: true })
      .webp({ quality: 76, effort: 4 })
      .toBuffer();
    fs.writeFileSync(out, buf);
    bytes += buf.length;
  });
  console.log(`缩略图：新增/更新 ${jobs.length} 张（约 ${(bytes / 1048576).toFixed(2)} MB）`);
}

async function prepareArt(ROOT, force, movies) {
  const targets = new Map();
  const sourceDir = path.join(ROOT, 'source-html');

  for (const file of fs.readdirSync(sourceDir).filter((f) => f.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(sourceDir, file), 'utf8');
    const scriptsText = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join('\n');
    for (const item of extractTopSvgs(html)) {
      if (!isOptimizablePoster(item.svg, item.ancestors, scriptsText)) continue;
      targets.set(hashText(item.svg), item.svg);
    }
  }
  // React 内嵌海报中超过 8KB 的也一并转为轻量图片，避免客户端解析上千 SVG 节点。
  for (const m of movies) {
    if (m.posterSvg && m.posterSvg.length >= 8000 && !/<animate\b|<script\b/i.test(m.posterSvg)) {
      targets.set(hashText(m.posterSvg), m.posterSvg);
    }
  }

  fs.mkdirSync(path.join(ROOT, 'public/art'), { recursive: true });
  const manifestDir = path.join(ROOT, '.cache/media');
  fs.mkdirSync(manifestDir, { recursive: true });
  const manifestPath = path.join(manifestDir, 'art-manifest.json');
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {};
  const pending = [...targets.entries()].filter(([hash]) => {
    const out = path.join(ROOT, 'public/art', `${hash}.webp`);
    return force || !manifest[hash] || !fs.existsSync(out);
  });

  const entities = { nbsp: 160, middot: 183, mdash: 8212, ndash: 8211, hellip: 8230, laquo: 171, raquo: 187, deg: 176, times: 215 };
  const toXml = (svg) =>
    svg.replace(/&([a-zA-Z]+);/g, (all, name) =>
      ['amp', 'lt', 'gt', 'quot', 'apos'].includes(name)
        ? all
        : entities[name]
          ? `&#${entities[name]};`
          : '');

  let failed = 0;
  await mapPool(pending, 6, async ([hash, svg]) => {
    try {
      const meta = svgMeta(svg);
      const targetW = Math.min(1080, Math.max(640, Math.round(meta.width * 1.6)));
      const density = Math.min(300, Math.max(72, Math.round((72 * targetW) / meta.width)));
      const buf = await sharp(Buffer.from(toXml(svg)), { density })
        .resize({ width: targetW, withoutEnlargement: false })
        .webp({ quality: 86, effort: 4 })
        .toBuffer();
      fs.writeFileSync(path.join(ROOT, 'public/art', `${hash}.webp`), buf);
      const info = await sharp(buf).metadata();
      manifest[hash] = {
        file: `art/${hash}.webp`,
        width: info.width || targetW,
        height: info.height || Math.round((targetW * meta.height) / meta.width),
        alt: meta.aria || '电影概念海报',
      };
    } catch (err) {
      failed++;
      console.warn(`跳过无法预渲染的 SVG ${hash}：${err.message.split('\n')[0]}`);
    }
  });
  if (failed) console.log(`容错跳过 ${failed} 张（保留内联 SVG，不影响显示）`);

  // Drop stale manifest entries only when their cached files no longer exist.
  for (const hash of Object.keys(manifest)) {
    if (!fs.existsSync(path.join(ROOT, 'public', manifest[hash].file))) delete manifest[hash];
  }
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(manifestPath, JSON.stringify(sorted));
  console.log(`概念海报：共 ${Object.keys(sorted).length} 张，本次渲染 ${pending.length} 张`);
}

/** Copy the untouched design-taste-frontend kit from the tracked vendor source into public/assets. */
export function prepareKit(root = DEFAULT_ROOT) {
  const vendor = path.join(root, 'vendor/taste-kit');
  const dest = path.join(root, 'public/assets');
  fs.mkdirSync(dest, { recursive: true });
  if (fs.existsSync(vendor)) fs.cpSync(vendor, dest, { recursive: true });
}

const MENU_ART_IDS = [
  { key: 'menu-1', id: '20260428' },
  { key: 'menu-2', id: '20260609' },
  { key: 'menu-3', id: '20260611' },
  { key: 'menu-4', id: '20261223-laputa' },
];

async function prepareLandingArt(root, force, movies, now) {
  const outDir = path.join(root, 'public/art');
  fs.mkdirSync(outDir, { recursive: true });
  const stateFile = path.join(root, '.cache/media/landing-art.json');
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  const state = !force && fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {};
  const nextState = {};
  const gallery = JSON.parse(fs.readFileSync(path.join(root, 'src/data/gallery.json'), 'utf8'));
  const entities = { nbsp: 160, middot: 183, mdash: 8212, ndash: 8211, hellip: 8230, laquo: 171, raquo: 187, deg: 176, times: 215 };
  const toXml = (svg) =>
    svg.replace(/&([a-zA-Z]+);/g, (all, name) =>
      ['amp', 'lt', 'gt', 'quot', 'apos'].includes(name) ? all : entities[name] ? `&#${entities[name]};` : '');

  // 1. archive photo hero: Tokyo Sonata's self-contained wide entrance scene at 1920x1200.
  const heroSource = path.join(root, 'source-html/movie-recommend-2026-12-25-tokyosonata.html');
  if (fs.existsSync(heroSource)) {
    const heroSvg = (fs.readFileSync(heroSource, 'utf8').match(/<svg[^>]*class="hero-svg"[^>]*>[\s\S]*?<\/svg>/) || [])[0] || '';
    const key = 'archive-hero';
    const hash = heroSvg ? hashText(heroSvg) : '';
    nextState[key] = hash;
    const dest = path.join(outDir, `${key}.webp`);
    const heroWidths = [800, 1440];
    const variants = heroWidths.map((w) => path.join(outDir, `${key}-${w}.webp`));
    if (heroSvg && (force || state[key] !== hash || !fs.existsSync(dest) || variants.some((v) => !fs.existsSync(v)))) {
      const clean = toXml(heroSvg.replace(/class="hero-svg"/, ''));
      const full = await sharp(Buffer.from(clean), { density: 96 })
        .resize(1920, 1200, { fit: 'cover' })
        .flatten({ background: '#111317' })
        .webp({ quality: 86, effort: 4 })
        .toBuffer();
      fs.writeFileSync(dest, full);
      // narrower renditions for srcset: a phone picks 800, a laptop 1440, never the 1920 file
      for (let i = 0; i < heroWidths.length; i++) {
        await sharp(full)
          .resize({ width: heroWidths[i] })
          .webp({ quality: heroWidths[i] < 1000 ? 78 : 82, effort: 4 })
          .toFile(variants[i]);
      }
    }
  }

  // 2. peek-list stills: today's five high-rated films, full poster on its softly blurred ground (960x640).
  const galleryById = new Map(gallery.map((x) => [x.id, x]));
  const { chosen } = selectDailyFeatured({ movies, galleryById, count: 5, now });
  for (let i = 0; i < chosen.length; i++) {
    const item = { key: `featured-${i + 1}`, id: chosen[i].id };
    const g = galleryById.get(item.id);
    const src = g && path.join(root, 'public', g.imageUrl);
    if (!src || !fs.existsSync(src)) continue;
    const hash = hashText(`${item.key}:${item.id}:${fs.statSync(src).size}:${fs.statSync(src).mtimeMs}`);
    nextState[item.key] = hash;
    const dest = path.join(outDir, `${item.key}.webp`);
    const small = path.join(outDir, `${item.key}-640.webp`);
    if (force || state[item.key] !== hash || !fs.existsSync(dest) || !fs.existsSync(small)) {
      const bg = await sharp(src).rotate().resize(960, 640, { fit: 'cover' }).blur(28).modulate({ brightness: 0.38, saturation: 0.8 }).toBuffer();
      const fg = await sharp(src).rotate().resize({ height: 560, fit: 'inside' }).toBuffer();
      const meta = await sharp(fg).metadata();
      const full = await sharp(bg)
        .composite([{ input: fg, left: Math.round((960 - (meta.width || 380)) / 2), top: 40 }])
        .webp({ quality: 84 })
        .toBuffer();
      fs.writeFileSync(dest, full);
      // a phone's frame is 342 wide: the 640 rendition keeps it sharp without sending the 960 file
      await sharp(full).resize({ width: 640 }).webp({ quality: 80 }).toFile(small);
    }
  }

  // 3. nav menu photograph cards (600x338 landscape attention crops, four distinct films).
  for (const item of MENU_ART_IDS) {
    const g = gallery.find((x) => x.id === item.id);
    const src = g && path.join(root, 'public', g.imageUrl);
    if (!src || !fs.existsSync(src)) continue;
    const hash = hashText(`${item.key}:${fs.statSync(src).size}:${fs.statSync(src).mtimeMs}`);
    nextState[item.key] = hash;
    const dest = path.join(outDir, `${item.key}.webp`);
    if (force || state[item.key] !== hash || !fs.existsSync(dest)) {
      await sharp(src).rotate().resize(600, 338, { fit: 'cover', position: 'attention' }).webp({ quality: 80 }).toFile(dest);
    }
  }

  fs.writeFileSync(stateFile, JSON.stringify(nextState, null, 2));
}

export async function prepareMedia({ root = DEFAULT_ROOT, force = false, now = new Date() } = {}) {
  const movies = JSON.parse(fs.readFileSync(path.join(root, 'src/data/movies.json'), 'utf8'));
  prepareKit(root);
  await Promise.all([prepareThumbs(root, force), prepareArt(root, force, movies), prepareLandingArt(root, force, movies, now)]);
  writeReactMovieData(root, movies);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await prepareMedia({ force: process.argv.includes('--force') });
}

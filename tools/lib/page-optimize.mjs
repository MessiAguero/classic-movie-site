import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

export function toId(base) {
  const m =
    base.match(/^(\d{4})-(\d{2})-(\d{2})(?:-([A-Za-z0-9-]+))?$/) ||
    base.match(/^(\d{8})(?:-([A-Za-z0-9-]+))?$/);
  if (!m) return base;
  const date = m[1].length === 4 ? m[1] + m[2] + m[3] : m[1];
  const suffix = m[1].length === 8 ? m[2] : m[4];
  return date + (suffix ? '-' + suffix : '');
}

export function hashText(text) {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

export function escHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Mask scripts, styles and comments while keeping character offsets intact. */
function maskHtml(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, (m) => ' '.repeat(m.length))
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, (m) =>
      m.replace(/[^\n]/g, ' '),
    );
}

/** Extract top-level SVG blocks without being confused by nested <svg> or scripts. */
export function extractTopSvgs(html) {
  const mask = maskHtml(html);
  const stack = [];
  const out = [];
  const tagRe = /<\/?([a-zA-Z][\w:-]*)(?:\s[^<>]*?)?>/g;
  let m;
  let openSvg = null;
  let depth = 0;

  while ((m = tagRe.exec(mask))) {
    const name = m[1].toLowerCase();
    const closing = m[0][1] === '/';
    const selfClosing = m[0].endsWith('/>');

    if (name === 'svg') {
      if (!closing && !selfClosing) {
        if (depth === 0) openSvg = { start: m.index, ancestors: stack.slice() };
        depth++;
      } else if (closing && depth > 0) {
        depth--;
        if (depth === 0 && openSvg) {
          const end = m.index + m[0].length;
          out.push({
            start: openSvg.start,
            end,
            svg: html.slice(openSvg.start, end),
            ancestors: openSvg.ancestors,
          });
          openSvg = null;
        }
      }
      continue;
    }
    if (depth > 0) continue;
    if (closing) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].name === name) {
          stack.length = i;
          break;
        }
      }
    } else if (!selfClosing && !VOID_TAGS.has(name)) {
      const cls = (m[0].match(/\sclass\s*=\s*"([^"]*)"/) || [])[1] || '';
      stack.push({ name, cls });
    }
  }
  return out;
}

export function svgMeta(svg, ancestors = []) {
  const open = svg.match(/<svg[^>]*>/)?.[0] || '';
  const cls = (open.match(/\sclass\s*=\s*"([^"]*)"/) || [])[1] || '';
  const id = (open.match(/\sid\s*=\s*"([^"]*)"/) || [])[1] || '';
  const aria = (open.match(/\saria-label\s*=\s*"([^"]*)"/) || [])[1] || '';
  const vb = ((open.match(/\sviewBox\s*=\s*"([^"]*)"/) || [])[1] || '')
    .split(/[\s,]+/)
    .map(Number);
  const w = vb.length === 4 && vb[2] > 0 ? vb[2] : Number((open.match(/\swidth="([\d.]+)"/) || [])[1]) || 560;
  const h = vb.length === 4 && vb[3] > 0 ? vb[3] : Number((open.match(/\sheight="([\d.]+)"/) || [])[1]) || 760;
  return { open, cls, id, aria, width: Math.round(w), height: Math.round(h), ancestors };
}

/** Conservative predicate: only heavy, static, non-hero poster illustrations. */
export function isOptimizablePoster(svg, ancestors, scriptsText) {
  if (svg.length < 8000) return false;
  if (/<animate\b|<script\b/i.test(svg)) return false;
  const meta = svgMeta(svg, ancestors);
  if (meta.cls.includes('hero-svg')) return false;
  if (ancestors.some((a) => a.name === 'header')) return false;
  if (meta.id && scriptsText.includes(meta.id)) return false;
  const inPoster =
    meta.cls.includes('poster') || ancestors.some((a) => a.cls.includes('poster'));
  const portrait = meta.height > meta.width * 1.15;
  return inPoster || (portrait && svg.length >= 12000);
}

function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

function roundNumbers(svgPart) {
  return svgPart.replace(/-?\d+\.\d{3,}/g, (n) => String(Math.round(Number(n) * 100) / 100));
}

/** Minify SVG geometry safely without touching <text> content. */
export function minifySvg(svg) {
  const texts = [];
  const masked = svg.replace(/<text\b[\s\S]*?<\/text>/gi, (m) => {
    texts.push(m);
    return `@@CMP_TEXT_${texts.length - 1}@@`;
  });
  const out = roundNumbers(masked)
    .replace(/>\s+</g, '><')
    .replace(/\s{2,}/g, ' ')
    .replace(/@@CMP_TEXT_(\d+)@@/g, (_, i) => texts[Number(i)]);
  return out;
}

export function minifyInlineStyles(html) {
  let out = html.replace(
    /<style\b([^>]*)>([\s\S]*?)<\/style>/gi,
    (_, attrs, css) => `<style${attrs}>${minifyCss(css)}</style>`,
  );
  for (const item of extractTopSvgs(out)) {
    const min = minifySvg(item.svg);
    if (min.length < item.svg.length) out = out.slice(0, item.start) + min + out.slice(item.end);
  }
  return out;
}

/** Replace pre-rendered poster SVGs with cached WebP <img> tags (when files exist). */
export function replacePosterArt(html, prefix, manifest) {
  const scriptsText = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((m) => m[1])
    .join('\n');
  const replacements = [];
  for (const item of extractTopSvgs(html)) {
    if (!isOptimizablePoster(item.svg, item.ancestors, scriptsText)) continue;
    const hash = hashText(item.svg);
    const art = manifest[hash];
    if (!art) continue;
    const { cls, aria, width, height } = svgMeta(item.svg);
    const clsAttr = cls ? ` class="${escHtml(cls)}"` : '';
    const img =
      `<img${clsAttr} src="${prefix}${art.file}" alt="${escHtml(aria || '电影概念海报')}" ` +
      `width="${width}" height="${height}" loading="lazy" decoding="async">`;
    replacements.push({ start: item.start, end: item.end, img });
  }
  let out = html;
  for (let i = replacements.length - 1; i >= 0; i--) {
    const r = replacements[i];
    out = out.slice(0, r.start) + r.img + out.slice(r.end);
  }
  return { html: out, replaced: replacements.length };
}

export function readArtManifest(root) {
  const file = path.join(root, '.cache/media/art-manifest.json');
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

/** Write React's external movie data: big static posters become WebP URLs. */
export function writeReactMovieData(root, movies) {
  const manifest = readArtManifest(root);
  const slim = movies.map((m) => {
    const next = { ...m };
    if (next.posterSvg) {
      const hash = hashText(next.posterSvg);
      if (manifest[hash]) {
        next.posterArt = manifest[hash].file;
        delete next.posterSvg;
      }
    }
    return next;
  });
  const dir = path.join(root, 'public/data');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'movies.json'), JSON.stringify(slim));
  return slim;
}

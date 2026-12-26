import { escHtml, minifyInlineStyles, replacePosterArt } from './page-optimize.mjs';

function addBodyClass(html, cls) {
  return html.replace(/<body([^>]*)>/i, (_, attrs) => {
    const m = attrs.match(/\sclass\s*=\s*"([^"]*)"/i);
    if (m) return `<body${attrs.replace(m[0], ` class="${m[1]} ${cls}"`)}>`;
    return `<body${attrs} class="${cls}">`;
  });
}

function beforeHeadEnd(html, snippet) {
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${snippet}\n</head>`) : `${snippet}\n${html}`;
}

function afterBodyOpen(html, snippet) {
  return /<body[^>]*>/i.test(html)
    ? html.replace(/<body[^>]*>/i, (tag) => `${tag}\n${snippet}`)
    : `${snippet}\n${html}`;
}

function beforeBodyEnd(html, snippet) {
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${snippet}\n</body>`) : html + snippet;
}

/** Shared enhancer for daily original pages (production dist and Vite public/daily). */
export function enhanceDailyHtml(html, options) {
  const {
    prefix = '',
    movieId = '',
    cssHref,
    jsHref,
    navHtml = '',
    pagerHtml = '',
    siteFootHtml = '',
    scriptsHtml = '',
    extraHead = '',
    manifest = {},
  } = options;

  let out = replacePosterArt(html, prefix, manifest).html;
  out = minifyInlineStyles(out);
  out = addBodyClass(out, 'cmp-daily');
  out = out.replace(/<main(\s|>)/i, '<main id="main-content"$1');
  out = beforeHeadEnd(
    out,
    [
      `<meta name="cmp-root" content="${prefix}">`,
      movieId ? `<meta name="cmp-movie-id" content="${escHtml(movieId)}">` : '',
      `<link rel="icon" type="image/svg+xml" href="${prefix}favicon.svg">`,
      `<link rel="stylesheet" href="${cssHref}">`,
      extraHead,
    ].filter(Boolean).join('\n'),
  );
  out = afterBodyOpen(out, navHtml);
  out = beforeBodyEnd(out, `${siteFootHtml}\n${pagerHtml}\n${scriptsHtml}`);
  if (jsHref) out = beforeBodyEnd(out, `<script src="${jsHref}" defer></script>`);
  return out;
}

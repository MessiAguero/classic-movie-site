/** Daily rotation of high-rated films for the landing page's peek-list.
 *  Deterministic for a given Asia/Shanghai calendar date, so a rebuild on the
 *  same day produces the same five films, their copy and their stills.
 */

export function ratingScore(m) {
  let best = 0;
  for (const r of m?.ratings || []) {
    const source = String(r.source || '');
    const value = parseFloat(String(r.value || '').replace(/,/g, ''));
    if (!Number.isFinite(value) || value <= 0) continue;
    let n = 0;
    if (/豆瓣|imdb/i.test(source)) n = value <= 10 ? value * 10 : value;
    else if (/letterboxd/i.test(source)) n = value <= 5 ? value * 20 : value;
    else if (/烂番茄|rotten|metacritic/i.test(source)) n = value;
    if (n > best) best = n;
  }
  return best;
}

const clean = (s) =>
  String(s || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[「『“"'《\s]+|[」』”"'》,，。；;：:\s]+$/g, '');

const firstClause = (s) => clean(s).split(/[，。！？；：、,.!?;:\n—–-]/)[0].trim();
// CJK ideographs alone also match Japanese kanji; rule out kana/hangul so a Chinese site never shows a Japanese tagline.
const isChinese = (s) => /[\u4e00-\u9fa5]/.test(s) && !/[\u3040-\u30ff\uac00-\ud7af]/.test(s);
const fit = (s) => {
  let t = s.length > 20 ? `${s.slice(0, 18)}…` : s;
  t = t.replace(/[「『“"《\s，、：:；;·]+$/, '').trim();
  // a clause cut can leave an unmatched closing mark behind
  for (const [open, close] of [['「', '」'], ['『', '』'], ['“', '”'], ['《', '》']]) {
    if (t.endsWith(close) && !t.includes(open)) t = t.slice(0, -1).trim();
  }
  if (t.endsWith('"') && (t.match(/"/g) || []).length % 2 === 1) t = t.slice(0, -1).trim();
  return t.replace(/[，、：:；;·\s]+$/, '');
};

/** One short, spoiler-free Chinese hook for the peek-list row (5–20 chars). */
export function featuredLine(m) {
  const titles = [];
  const clauses = [clean(m?.tagline)];
  for (const key of ['why', 'highlights']) {
    for (const item of m?.[key] || []) {
      if (typeof item === 'string') clauses.push(clean(item));
      else {
        titles.push(clean(item?.title));
        clauses.push(firstClause(item?.body));
      }
    }
  }
  clauses.push(firstClause(m?.review));
  for (const q of m?.quotes || []) clauses.push(firstClause(typeof q === 'string' ? q : q?.text));

  const balanced = (s) =>
    (s.match(/"/g) || []).length % 2 === 0 &&
    (s.split('「').length === s.split('」').length) &&
    (s.split('『').length === s.split('』').length);
  for (const s of [...titles, ...clauses]) {
    const line = fit(s);
    if (line.length >= 5 && line.length <= 20 && isChinese(line) && balanced(line)) return line;
  }
  return `${m?.year || '影史'} 年值得一再重看的经典`;
}

export function shanghaiDateKey(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Five high-rated films with posters, rotated by three places each day. */
export function selectDailyFeatured({ movies, galleryById, count = 5, now = new Date() }) {
  const key = shanghaiDateKey(now);
  const [y, mo, d] = key.split('-').map(Number);
  const dayIndex = Math.floor(Date.UTC(y, mo - 1, d) / 86400000);

  // Today's film needs no second appearance in the high-score list.
  const latest = movies.reduce((a, b) => (String(b.date || b.id) > String(a.date || a.id) ? b : a), movies[0]);
  const seen = new Set();
  const pool = [];
  for (const m of movies) {
    if (!galleryById.get(m.id)?.imageUrl || m.id === latest?.id) continue;
    const title = String(m.zhTitle || m.id).replace(/\s+/g, '').toLowerCase();
    if (seen.has(title)) continue;
    const score = ratingScore(m);
    if (score < 90) continue;
    seen.add(title);
    pool.push({ ...m, score });
  }
  pool.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const start = pool.length ? (dayIndex * 3) % pool.length : 0;
  const chosen = Array.from({ length: Math.min(count, pool.length) }, (_, i) => pool[(start + i) % pool.length]);
  return { key, dayIndex, chosen };
}

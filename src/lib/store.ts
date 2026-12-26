import { useEffect, useSyncExternalStore } from 'react';
import type { Movie } from '../types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const LS_KEY = 'cm_movies_v1';
const EMPTY: Movie[] = [];
let cache: Movie[] = [];
let defaultsCache: Movie[] | null = null;
let defaultsPromise: Promise<Movie[]> | null = null;
let initialized = false;
let storeLoaded = false;
let cloudStarted = false;
let cacheSource: 'default' | 'local' | 'cloud' = 'default';
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

export function subscribeStore(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function withDefaultStatus(arr: Movie[]): Movie[] {
  return arr.map((m) => ({ ...m, status: m.status || 'published' }));
}

function fetchDefaults(force = false): Promise<Movie[]> {
  if (!force && defaultsCache) return Promise.resolve(defaultsCache);
  if (!force && defaultsPromise) return defaultsPromise;
  const url = `${import.meta.env.BASE_URL || './'}data/movies.json`;
  defaultsPromise = fetch(url, { cache: force ? 'reload' : 'default' })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<Movie[]>;
    })
    .then((rows) => {
      defaultsCache = withDefaultStatus(rows);
      return defaultsCache;
    })
    .catch((err) => {
      console.warn('电影数据加载失败:', err);
      return defaultsCache || EMPTY;
    })
    .finally(() => {
      if (!force) defaultsPromise = null;
    });
  return defaultsPromise;
}

function initStore() {
  if (initialized) return;
  initialized = true;
  let hasSaved = false;
  try {
    const saved = localStorage.getItem(LS_KEY);
    if (saved) {
      cache = JSON.parse(saved) as Movie[];
      cacheSource = 'local';
      hasSaved = true;
      storeLoaded = true;
    }
  } catch {
    /* ignore corrupted local cache */
  }
  fetchDefaults().then((defaults) => {
    if (cacheSource === 'default') cache = defaults;
    storeLoaded = true;
    notify();
  });
  if (!hasSaved && SUPABASE_URL && SUPABASE_ANON && !cloudStarted) {
    cloudStarted = true;
    fetchFromSupabase();
  }
}

function mapRow(row: Record<string, unknown>): Movie {
  return {
    id: String(row.id ?? ''),
    date: String(row.date ?? ''),
    zhTitle: String(row.zh_title ?? ''),
    enTitle: (row.en_title as string) || undefined,
    year: (row.year as string) || undefined,
    tagline: (row.tagline as string) || undefined,
    meta: (row.meta as string) || undefined,
    ratings: (row.ratings as Movie['ratings']) || [],
    plot: (row.plot as Movie['plot']) || [],
    spoilerNote: (row.spoiler_note as string) || undefined,
    highlights: (row.highlights as Movie['highlights']) || [],
    quotes: (row.quotes as Movie['quotes']) || [],
    why: (row.why as Movie['why']) || [],
    honors: (row.honors as Movie['honors']) || [],
    archive: (row.archive as Movie['archive']) || [],
    review: (row.review as string) || undefined,
    reviewBy: (row.review_by as string) || undefined,
    reviewStars: (row.review_stars as number) || 5,
    posterSvg: (row.poster_svg as string) || undefined,
    posterCaption: (row.poster_caption as string) || undefined,
    status: (row.status as Movie['status']) || 'published',
  };
}

async function fetchFromSupabase() {
  try {
    const base = (SUPABASE_URL || '').replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
    const res = await fetch(`${base}/rest/v1/movies?select=*&status=eq.published&order=date.desc`, {
      headers: { apikey: SUPABASE_ANON || '', Authorization: `Bearer ${SUPABASE_ANON || ''}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = (await res.json()) as Record<string, unknown>[];
    if (!Array.isArray(rows) || rows.length === 0) return;
    cache = rows.map(mapRow);
    cacheSource = 'cloud';
    storeLoaded = true;
    notify();
  } catch (e) {
    console.warn('Supabase 数据加载失败，使用本地数据:', e);
  }
}

function persist() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(cache));
  } catch {
    /* Storage quota exceeded: keep in-memory updates working. */
  }
}

function getSnapshot(): Movie[] {
  return cache;
}

export function useMovies(): Movie[] {
  useEffect(() => {
    initStore();
  }, []);
  const movies = useSyncExternalStore(subscribeStore, getSnapshot, getSnapshot);
  return movies;
}

export function isStoreLoaded(): boolean {
  return storeLoaded;
}

function sortDesc(a: Movie, b: Movie): number {
  if (a.date === b.date) return a.id < b.id ? 1 : -1;
  return a.date < b.date ? 1 : -1;
}

export function getSortedMovies(): Movie[] {
  return cache.slice().sort(sortDesc);
}

export function getPublishedMovies(): Movie[] {
  return cache.filter((m) => m.status !== 'draft').sort(sortDesc);
}

export function getMovieById(id: string): Movie | undefined {
  return cache.find((m) => m.id === id);
}

export function todayStr(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

export function getTodayMovie(): Movie | undefined {
  const published = getPublishedMovies();
  const today = todayStr();
  return published.find((m) => m.date === today) ?? published[0];
}

export function formatDate(dateStr: string): string {
  if (!/^\d{8}$/.test(dateStr)) return dateStr;
  return `${dateStr.slice(0, 4)}年${Number(dateStr.slice(4, 6))}月${Number(dateStr.slice(6, 8))}日`;
}

export function ratingPercent(value: string): number {
  const m = value.match(/(\d+(?:\.\d+)?)/);
  if (!m) return 80;
  const n = parseFloat(m[1]);
  if (value.includes('/100')) return Math.min(100, n);
  if (value.includes('%')) return Math.min(100, n);
  if (n <= 10) return Math.min(100, Math.round(n * 10));
  return Math.min(100, Math.round(n));
}

export function getNeighbors(id: string): { prev?: Movie; next?: Movie } {
  const sorted = getPublishedMovies();
  const idx = sorted.findIndex((m) => m.id === id);
  if (idx < 0) return {};
  return { prev: sorted[idx + 1], next: sorted[idx - 1] };
}

export function quoteSource(m: Movie): string {
  return m.zhTitle + (m.year ? ` · ${m.year}` : '');
}

export function saveMovie(id: string, patch: Partial<Movie>): void {
  const idx = cache.findIndex((m) => m.id === id);
  if (idx < 0) return;
  const updated = { ...cache[idx], ...patch, status: patch.status || cache[idx].status || 'published' };
  cache = cache.map((m, i) => (i === idx ? updated : m));
  cacheSource = 'local';
  persist();
  notify();
  pushToSupabase(updated);
}

export function setMovieStatus(id: string, status: 'published' | 'draft'): void {
  saveMovie(id, { status });
}

export function resetMovieData(): void {
  try { localStorage.removeItem(LS_KEY); } catch { /* ignore */ }
  cacheSource = 'default';
  storeLoaded = false;
  fetchDefaults(true).then((defaults) => {
    cache = defaults.slice();
    storeLoaded = true;
    notify();
  });
}

async function pushToSupabase(movie: Movie) {
  if (!SUPABASE_URL || !SUPABASE_ANON) return;
  try {
    const { createClient } = await import('@supabase/supabase-js');
    const sb = createClient(SUPABASE_URL, SUPABASE_ANON);
    const { error } = await sb.from('movies').upsert(
      {
        id: movie.id,
        date: movie.date,
        slug: movie.id,
        zh_title: movie.zhTitle,
        en_title: movie.enTitle || null,
        year: movie.year || null,
        tagline: movie.tagline || null,
        meta: movie.meta || null,
        ratings: movie.ratings,
        plot: movie.plot,
        spoiler_note: movie.spoilerNote || null,
        highlights: movie.highlights,
        quotes: movie.quotes,
        why: movie.why,
        honors: movie.honors,
        archive: movie.archive,
        review: movie.review || null,
        review_by: movie.reviewBy || null,
        review_stars: movie.reviewStars || 5,
        poster_svg: movie.posterSvg || null,
        poster_caption: movie.posterCaption || null,
        status: movie.status || 'published',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
    if (error) console.warn('同步到 Supabase 失败:', error.message);
  } catch (e) {
    console.warn('同步到 Supabase 失败:', e);
  }
}

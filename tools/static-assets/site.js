/* Classic Movie Archive — zero-dependency progressive enhancement. */
(function () {
  'use strict';
  var rootMeta = document.querySelector('meta[name="cmp-root"]');
  var ROOT = rootMeta ? rootMeta.getAttribute('content') || '' : '';
  var FAV_KEY = 'cm_favorites_v1';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtDate(d) {
    d = String(d || '');
    if (/^\d{8}$/.test(d)) return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8);
    return d;
  }
  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || '') || fallback; } catch { return fallback; }
  }

  var toastTimer = 0;
  function toast(text) {
    var el = document.getElementById('cmp-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'cmp-toast';
      el.className = 'cmp-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 1800);
  }

  /* ---------- Favorites ---------- */
  var favSet = new Set(readJson(FAV_KEY, []));
  function saveFavs() {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(Array.from(favSet))); } catch {}
  }
  function syncFavButtons() {
    document.querySelectorAll('[data-fav-id]').forEach(function (btn) {
      var on = favSet.has(btn.getAttribute('data-fav-id'));
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.textContent = on ? '★' : '☆';
      btn.title = on ? '取消收藏' : '收藏本片';
    });
    document.querySelectorAll('[data-fav-label]').forEach(function (btn) {
      var on = favSet.has(btn.getAttribute('data-fav-id'));
      btn.textContent = on ? '★ 已收藏' : '☆ 收藏本片';
      btn.classList.toggle('is-on', on);
    });
    var counters = document.querySelectorAll('[data-fav-count]');
    counters.forEach(function (el) { el.textContent = String(favSet.size); });
  }
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-fav-id]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    var id = btn.getAttribute('data-fav-id');
    if (favSet.has(id)) { favSet.delete(id); toast('已取消收藏'); }
    else { favSet.add(id); toast('已加入我的片单'); }
    saveFavs();
    syncFavButtons();
    document.dispatchEvent(new CustomEvent('cmp:favchange'));
  });

  /* ---------- Mobile navigation for the injected paper bar (daily + tool pages) ----------
     Mirrors the kit contract: .is-open on the bar, body.nav-locked, aria-expanded, bars/cross swap,
     a 44px .cmp-navbar__expand button for menu items on narrow screens, Escape closes. */
  (function initNavbar() {
    var nav = document.querySelector('header.cmp-navbar');
    if (!nav) return;
    var toggle = nav.querySelector('.cmp-navbar__toggle');
    var bars = '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    var cross = '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4l10 10M14 4L4 14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    function setOpen(open) {
      nav.classList.toggle('is-open', open);
      document.body.classList.toggle('nav-locked', open);
      if (toggle) {
        toggle.setAttribute('aria-expanded', String(open));
        toggle.innerHTML = open ? cross : bars;
      }
    }
    if (toggle) toggle.addEventListener('click', function () { setOpen(!nav.classList.contains('is-open')); });
    nav.querySelectorAll('.cmp-navbar__item').forEach(function (item) {
      var link = item.querySelector('.cmp-navbar__link');
      if (!item.querySelector('.cmp-navbar__menu') || !link) return;
      var btn = item.querySelector('.cmp-navbar__expand');
      if (!btn) {
        btn = document.createElement('button');
        btn.className = 'cmp-navbar__expand';
        btn.type = 'button';
        btn.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        link.after(btn);
      }
      btn.setAttribute('aria-label', '展开' + (link.textContent.trim() || '菜单') + '子菜单');
      btn.setAttribute('aria-expanded', 'false');
      btn.addEventListener('click', function () {
        var open = !item.classList.contains('is-expanded');
        item.classList.toggle('is-expanded', open);
        btn.setAttribute('aria-expanded', String(open));
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !nav.classList.contains('is-open')) return;
      setOpen(false);
      if (toggle) toggle.focus();
    });
    nav.addEventListener('click', function (e) {
      if (nav.classList.contains('is-open') && e.target.closest && e.target.closest('a[href]')) setOpen(false);
    });
    var mq = window.matchMedia('(min-width: 1024px)');
    if (mq.addEventListener) mq.addEventListener('change', function (e) { if (e.matches) setOpen(false); });
  })();

  /* ---------- Global search palette (lazy index) ---------- */
  var searchDialog = null;
  var searchInput = null;
  var searchResults = null;
  var searchDataPromise = null;
  var flatResults = [];
  var activeIndex = -1;

  function ensureSearchDialog() {
    if (searchDialog) return;
    searchDialog = document.createElement('dialog');
    searchDialog.className = 'cmp-dialog';
    searchDialog.id = 'cmp-search-dialog';
    searchDialog.setAttribute('aria-label', '全站搜索');
    searchDialog.innerHTML =
      '<div class="cmp-search-box">' +
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--p-action);flex:none"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>' +
        '<label for="cmp-global-q">搜索</label>' +
        '<input id="cmp-global-q" type="search" autocomplete="off" placeholder="搜索片名、导演、年代或一句台词…" aria-label="搜索关键词">' +
        '<button class="cmp-esc" type="button" data-close-search>ESC</button>' +
      '</div>' +
      '<div class="cmp-search-results" id="cmp-search-results"></div>' +
      '<div class="cmp-search-foot"><span>↑ ↓ 选择 · Enter 打开</span><span>支持中 / 英片名与台词关键词</span></div>';
    document.body.appendChild(searchDialog);
    searchInput = searchDialog.querySelector('input');
    searchResults = searchDialog.querySelector('#cmp-search-results');
    searchDialog.querySelector('[data-close-search]').addEventListener('click', function () { searchDialog.close(); });
    searchDialog.addEventListener('click', function (e) {
      if (e.target === searchDialog) {
        var r = searchDialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) searchDialog.close();
      }
    });
    searchInput.addEventListener('input', runGlobalSearch);
    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); moveActive(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(-1); }
      else if (e.key === 'Enter' && activeIndex >= 0 && flatResults[activeIndex]) {
        e.preventDefault();
        location.href = ROOT + flatResults[activeIndex].h;
      }
    });
  }

  function loadSearchData() {
    if (!searchDataPromise) {
      searchDataPromise = fetch(ROOT + 'assets/search-index.json', { cache: 'force-cache' })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (raw) {
          (raw.m || []).forEach(function (m) { m.s = (m.t + ' ' + (m.e || '') + ' ' + (m.y || '') + ' ' + (m.k || '')).toLowerCase(); });
          (raw.q || []).forEach(function (q) { q.s = (q.t + ' ' + (q.w || '') + ' ' + (q.m || '')).toLowerCase(); });
          return raw;
        });
    }
    return searchDataPromise;
  }

  function matchTokens(s, tokens) {
    for (var i = 0; i < tokens.length; i++) if (s.indexOf(tokens[i]) < 0) return false;
    return true;
  }

  function renderGlobalResults(html) {
    searchResults.innerHTML = html;
    flatResults = Array.prototype.slice.call(searchResults.querySelectorAll('.cmp-sr-item'));
    activeIndex = flatResults.length ? 0 : -1;
    if (activeIndex === 0) flatResults[0].classList.add('is-active');
  }

  function moveActive(delta) {
    if (!flatResults.length) return;
    flatResults[activeIndex].classList.remove('is-active');
    activeIndex = (activeIndex + delta + flatResults.length) % flatResults.length;
    var el = flatResults[activeIndex];
    el.classList.add('is-active');
    el.scrollIntoView({ block: 'nearest' });
  }

  function runGlobalSearch() {
    var q = searchInput.value.trim().toLowerCase();
    loadSearchData().then(function (data) {
      if (!q) {
        renderGlobalResults('<div class="cmp-empty" style="border:0;padding:36px 20px">输入关键词即刻搜索全站影片与台词</div>');
        return;
      }
      var tokens = q.split(/\s+/).filter(Boolean);
      var movies = (data.m || []).filter(function (m) { return matchTokens(m.s, tokens); }).slice(0, 12);
      var quotes = (data.q || []).filter(function (t) { return matchTokens(t.s, tokens); }).slice(0, 16);
      var html = '';
      if (movies.length) {
        html += '<div class="cmp-search-group">影片 · ' + movies.length + '</div>' + movies.map(function (m) {
          return '<a class="cmp-sr-item" href="' + esc(ROOT + m.h) + '"><div><b>' + esc(m.t) + '</b><span>' +
            esc((m.e ? m.e + ' · ' : '') + (m.y || '') + ' · ' + fmtDate(m.d)) + '</span></div><em class="cmp-sr-badge">影片</em></a>';
        }).join('');
      }
      if (quotes.length) {
        html += '<div class="cmp-search-group">台词 · ' + quotes.length + '</div>' + quotes.map(function (t) {
          return '<a class="cmp-sr-item" href="' + esc(ROOT + t.h) + '"><div><b>' + esc(t.t.length > 58 ? t.t.slice(0, 58) + '…' : t.t) + '</b><span>《' + esc(t.m) + '》' + esc(t.w ? ' · ' + t.w : '') + '</span></div><em class="cmp-sr-badge">台词</em></a>';
        }).join('');
      }
      renderGlobalResults(html || '<div class="cmp-empty" style="border:0;padding:36px 20px">没有找到「' + esc(q) + '」相关内容</div>');
    }).catch(function () {
      searchResults.innerHTML = '<div class="cmp-empty" style="border:0;padding:36px 20px">搜索索引加载失败，请检查网络后重试</div>';
    });
  }

  function openGlobalSearch() {
    ensureSearchDialog();
    if (!searchDialog.open) searchDialog.showModal();
    searchInput.focus();
    runGlobalSearch();
  }
  document.querySelectorAll('[data-global-search]').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      openGlobalSearch();
    });
  });

  /* Daily page table of contents */
  document.querySelectorAll('.cmp-toc-trigger').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var dlg = document.getElementById('cmp-toc-dialog');
      if (!dlg) {
        var headings = Array.prototype.filter.call(document.querySelectorAll('h2, section h3'), function (h) {
          return !h.closest('header') && !h.closest('.cmp-pager') && !h.closest('.cmp-site-foot') && h.textContent.trim().length > 1;
        });
        dlg = document.createElement('dialog');
        dlg.className = 'cmp-dialog';
        dlg.id = 'cmp-toc-dialog';
        var listHtml = headings.map(function (h, i) {
          var sec = h.closest('section[id]') || h.closest('[id]');
          if (!h.id && !(sec && sec.id)) h.id = 'cmp-section-' + (i + 1);
          var target = h.id || (sec && sec.id);
          return '<a class="cmp-sr-item" href="#' + esc(target) + '" data-toc-target="' + esc(target) + '"><div><b>' + esc(h.textContent.trim().slice(0, 60)) + '</b></div><em class="cmp-sr-badge">跳转</em></a>';
        }).join('');
        dlg.innerHTML = '<div class="cmp-search-box"><strong style="flex:1;font-family:var(--cmp-display);font-weight:500;font-size:20px">本页目录</strong><button class="cmp-esc" type="button">关闭 ESC</button></div><div class="cmp-toc-list">' + (listHtml || '<div class="cmp-empty">本页暂无小标题</div>') + '</div>';
        document.body.appendChild(dlg);
        dlg.querySelector('.cmp-esc').addEventListener('click', function () { dlg.close(); });
        dlg.addEventListener('click', function (e) {
          var a = e.target.closest('[data-toc-target]');
          if (a) {
            e.preventDefault();
            dlg.close();
            var t = document.getElementById(a.getAttribute('data-toc-target'));
            if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
      }
      dlg.showModal();
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var openDlg = document.querySelector('dialog[open]');
      if (openDlg) { e.preventDefault(); openDlg.close(); }
      return;
    }
    var tag = (e.target && e.target.tagName || '').toLowerCase();
    var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openGlobalSearch(); }
    else if (e.key === '/' && !typing && !(searchDialog && searchDialog.open)) { e.preventDefault(); openGlobalSearch(); }
  });
  syncFavButtons();

  /* ---------- Reusable toolbar bindings ---------- */
  function bindSearchClear(input, onInput) {
    var wrap = input.closest('.cmp-search');
    var clear = wrap ? wrap.querySelector('.cmp-search-clear') : null;
    function sync() { if (clear) clear.hidden = !input.value; }
    input.addEventListener('input', function () { sync(); onInput(); });
    if (clear) clear.addEventListener('click', function () { input.value = ''; sync(); onInput(); input.focus(); });
    sync();
  }
  function bindFilterChips(container, onPick) {
    if (!container) return;
    container.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-val]');
      if (!b) return;
      container.querySelectorAll('button[data-val]').forEach(function (x) { x.classList.toggle('is-on', x === b); });
      onPick(b.getAttribute('data-val'));
    });
  }

  function thumbOf(full) {
    var m = /^posters\/([^/]+)\.(jpe?g|png|webp)$/i.exec(full || '');
    return m ? 'posters/thumb/' + m[1] + '.webp' : (full || '');
  }
  function downloadName(x) {
    var ext = (String(x.f || '').match(/\.(jpe?g|png|webp)$/i) || ['.jpg'])[0];
    return x.t.replace(/[\\/:*?"<>|]/g, '') + (x.y ? '-' + x.y : '') + '-海报' + ext;
  }

  /* ---------- Archive: batched data-driven list, instant filter/sort, view modes ---------- */
  (function initArchive() {
    var root = document.getElementById('archive-list');
    var dataEl = document.getElementById('archive-data');
    if (!root || !dataEl) return;
    var all = JSON.parse(dataEl.textContent).map(function (r) {
      var x = { i: r[0], t: r[1], e: r[2] || '', y: r[3] || '', d: r[4] || '', f: r[5] || '', r: r[6] || '', k: r[7] || '' };
      x.s = (x.t + ' ' + x.e + ' ' + x.y + ' ' + x.d + ' ' + x.r + ' ' + x.k).toLowerCase();
      x.th = thumbOf(x.f);
      return x;
    });
    var input = document.getElementById('archive-q');
    var sortSel = document.getElementById('archive-sort');
    var favBtn = document.getElementById('archive-fav-only');
    var moreBtn = document.getElementById('archive-more');
    var moreWrap = document.getElementById('archive-more-wrap');
    var countOut = document.getElementById('archive-count');
    var empty = document.getElementById('archive-empty');
    var viewBtns = document.querySelectorAll('[data-view]');
    var INIT_LIMIT = Number(root.getAttribute('data-init-limit')) || 36;
    /* one full row of cards on every width: 2 columns on a phone, 3 on a tablet, 4 on a desktop */
    if (window.matchMedia) {
      if (window.matchMedia('(max-width: 639px)').matches) INIT_LIMIT = 6;
      else if (window.matchMedia('(max-width: 1023px)').matches) INIT_LIMIT = 9;
    }
    var onBtn = document.querySelector('[data-view].is-on');
    var state = { q: '', decade: 'all', fav: false, sort: 'date-desc', grid: !!onBtn && onBtn.getAttribute('data-view') === 'grid', limit: INIT_LIMIT };
    var matched = all.slice();

    function rowHtml(x, idx) {
      var thumbImg = state.grid && x.th ? '<img class="cmp-row-thumb" src="' + esc(ROOT + x.th) + '" alt="" loading="lazy" decoding="async" width="320" height="427">' : '';
      return '<div class="cmp-row cmp-archive-item" data-id="' + esc(x.i) + '">' + thumbImg +
        '<span class="cmp-row-idx">' + String(idx + 1).padStart(3, '0') + '</span>' +
        '<a class="cmp-row-main" href="' + ROOT + 'daily/' + esc(x.i) + '.html">' +
          '<span class="d">' + esc(fmtDate(x.d)) + '</span>' +
          '<span class="cmp-row-info"><span class="t">' + esc(x.t) + '</span>' + (x.e ? '<span class="e">' + esc(x.e) + '</span>' : '') + '</span>' +
        '</a><span class="cmp-row-side">' +
          (x.r ? '<span class="cmp-row-rating">' + esc(x.r) + '</span>' : '') +
          '<span class="y">' + esc(x.y) + '</span>' +
          '<button class="cmp-fav" type="button" data-fav-id="' + esc(x.i) + '" aria-label="收藏本片"></button>' +
          '<span class="cmp-arrow">→</span>' +
        '</span></div>';
    }

    function apply(reset) {
      if (reset) state.limit = INIT_LIMIT;
      var tokens = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
      matched = all.filter(function (x) {
        if (state.fav && !favSet.has(x.i)) return false;
        if (state.decade !== 'all' && Math.floor(Number(x.y || 0) / 10) * 10 !== Number(state.decade)) return false;
        return !tokens.length || matchTokens(x.s, tokens);
      });
      matched.sort(function (a, b) {
        if (state.sort === 'year-desc') return Number(b.y || 0) - Number(a.y || 0) || b.i.localeCompare(a.i);
        if (state.sort === 'year-asc') return Number(a.y || 0) - Number(b.y || 0) || a.i.localeCompare(b.i);
        if (state.sort === 'title') return a.t.localeCompare(b.t, 'zh-CN');
        return b.i.localeCompare(a.i);
      });
      root.innerHTML = matched.slice(0, state.limit).map(rowHtml).join('');
      syncFavButtons();
      if (countOut) countOut.innerHTML = '找到 <b>' + matched.length + '</b> 部影片 · 显示 ' + Math.min(matched.length, state.limit) + ' 部';
      if (empty) empty.hidden = matched.length !== 0;
      if (moreWrap && moreBtn) {
        var rest = matched.length - Math.min(matched.length, state.limit);
        moreWrap.hidden = rest <= 0;
        moreBtn.textContent = '加载更多（剩余 ' + rest + ' 部）';
      }
    }

    if (input) bindSearchClear(input, function () { state.q = input.value; apply(true); });
    bindFilterChips(document.getElementById('archive-decades'), function (val) { state.decade = val; apply(true); });
    if (sortSel) sortSel.addEventListener('change', function () { state.sort = sortSel.value; apply(true); });
    if (favBtn) favBtn.addEventListener('click', function () { state.fav = !state.fav; favBtn.classList.toggle('is-on', state.fav); favBtn.setAttribute('aria-pressed', state.fav ? 'true' : 'false'); apply(true); });
    if (moreBtn) moreBtn.addEventListener('click', function () { state.limit += 36; apply(false); });
    viewBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.grid = btn.getAttribute('data-view') === 'grid';
        viewBtns.forEach(function (b) { b.classList.toggle('is-on', b === btn); b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
        root.classList.toggle('is-grid', state.grid);
        apply(false);
      });
    });
    document.addEventListener('cmp:favchange', function () { if (state.fav) apply(true); });
    root.classList.toggle('is-grid', state.grid);
    apply(false);
  })();

  /* ---------- Gallery: batched rendering + filter/sort + high-res lightbox ---------- */
  (function initGallery() {
    var gridEl = document.getElementById('gallery-grid');
    var dataEl = document.getElementById('gallery-data');
    if (!gridEl || !dataEl) return;
    var all = JSON.parse(dataEl.textContent).map(function (r) {
      return { i: r[0], t: r[1], e: r[2] || '', y: r[3] || '', f: r[4] || '', th: thumbOf(r[4] || ''), dl: '' };
    });
    all.forEach(function (x) { x.dl = downloadName(x); });
    var input = document.getElementById('gallery-q');
    var sortSel = document.getElementById('gallery-sort');
    var favBtn = document.getElementById('gallery-fav-only');
    var moreBtn = document.getElementById('gallery-more');
    var empty = document.getElementById('gallery-empty');
    var countOut = document.getElementById('gallery-count');
    var state = { q: '', decade: 'all', fav: false, sort: 'date-desc', limit: 16 };
    var filtered = all.slice();

    all.forEach(function (x) { x.s = (x.t + ' ' + (x.e || '') + ' ' + (x.y || '') + ' ' + (x.d || '')).toLowerCase(); });

    function cardHtml(x) {
      var full = /^https?:/.test(x.f) ? x.f : ROOT + x.f;
      var thumb = /^https?:/.test(x.th) ? x.th : ROOT + x.th;
      return '<div class="cmp-poster cmp-card" data-id="' + esc(x.i) + '">' +
        '<div class="cmp-poster-media">' +
          '<a class="cmp-poster-link" href="' + ROOT + 'daily/' + esc(x.i) + '.html">' +
            '<img src="' + esc(thumb) + '" alt="' + esc(x.t + ' 海报') + '" width="320" height="427" loading="lazy" decoding="async">' +
          '</a>' +
          '<button class="cmp-fav" type="button" data-fav-id="' + esc(x.i) + '" aria-label="收藏"></button>' +
          '<div class="cmp-poster-ops"><button class="cmp-mini-pill" type="button" data-preview="' + esc(x.i) + '">预览</button></div>' +
          '<a class="dl" href="' + esc(full) + '" download="' + esc(x.dl) + '" title="下载高清原图">↓ 下载</a>' +
        '</div>' +
        '<a class="cmp-poster-link" href="' + ROOT + 'daily/' + esc(x.i) + '.html"><div class="cap"><b>' + esc(x.t) + '</b><span>' + esc((x.y ? x.y + ' · ' : '') + (x.e || '')) + '</span></div></a>' +
      '</div>';
    }

    function apply(resetLimit) {
      if (resetLimit) state.limit = 16;
      var tokens = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
      filtered = all.filter(function (x) {
        if (state.fav && !favSet.has(x.i)) return false;
        if (state.decade !== 'all' && Math.floor(Number(x.y || 0) / 10) * 10 !== Number(state.decade)) return false;
        return !tokens.length || matchTokens(x.s, tokens);
      });
      filtered.sort(function (a, b) {
        if (state.sort === 'year-desc') return Number(b.y || 0) - Number(a.y || 0) || b.i.localeCompare(a.i);
        if (state.sort === 'year-asc') return Number(a.y || 0) - Number(b.y || 0) || a.i.localeCompare(b.i);
        if (state.sort === 'title') return a.t.localeCompare(b.t, 'zh-CN');
        return b.i.localeCompare(a.i);
      });
      var slice = filtered.slice(0, state.limit);
      gridEl.innerHTML = slice.map(cardHtml).join('');
      syncFavButtons();
      if (countOut) countOut.innerHTML = '共 <b>' + filtered.length + '</b> 张海报 · 当前显示 ' + slice.length + ' 张';
      if (empty) empty.hidden = filtered.length !== 0;
      if (moreBtn) {
        var rest = filtered.length - slice.length;
        moreBtn.parentElement.hidden = rest <= 0;
        moreBtn.textContent = '加载更多（剩余 ' + Math.max(0, rest) + ' 张）';
      }
    }

    if (input) bindSearchClear(input, function () { state.q = input.value; apply(true); });
    bindFilterChips(document.getElementById('gallery-decades'), function (val) { state.decade = val; apply(true); });
    if (sortSel) sortSel.addEventListener('change', function () { state.sort = sortSel.value; apply(true); });
    if (favBtn) favBtn.addEventListener('click', function () { state.fav = !state.fav; favBtn.classList.toggle('is-on', state.fav); apply(true); });
    if (moreBtn) moreBtn.addEventListener('click', function () { state.limit += 24; apply(false); });
    document.addEventListener('cmp:favchange', function () { if (state.fav) apply(true); });

    // High-res preview dialog
    var lb = null, lbIndex = 0;
    function ensureLb() {
      if (lb) return;
      lb = document.createElement('dialog');
      lb.className = 'cmp-lightbox';
      lb.innerHTML =
        '<button class="cmp-lb-close" type="button" aria-label="关闭预览">×</button>' +
        '<button class="cmp-lb-nav cmp-lb-prev" type="button" aria-label="上一张">‹</button>' +
        '<button class="cmp-lb-nav cmp-lb-next" type="button" aria-label="下一张">›</button>' +
        '<div class="cmp-lb-grid"><div class="cmp-lb-img-wrap"><img alt="海报高清预览"></div>' +
        '<div class="cmp-lb-info"><h3></h3><div class="en"></div><p>正在查看高清原图。点击进入当日完整推荐，阅读剧情解析、评分与经典台词。</p>' +
        '<div class="cmp-lb-actions"><a class="cmp-btn cmp-lb-daily" href="' + ROOT + 'archive.html">查看当日推荐</a><a class="cmp-btn cmp-btn--ghost cmp-lb-dl" href="' + ROOT + 'archive.html" download>下载高清原图</a></div></div></div>';
      document.body.appendChild(lb);
      lb.querySelector('.cmp-lb-close').addEventListener('click', function () { lb.close(); });
      lb.querySelector('.cmp-lb-prev').addEventListener('click', function () { stepLb(-1); });
      lb.querySelector('.cmp-lb-next').addEventListener('click', function () { stepLb(1); });
      lb.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowLeft') stepLb(-1);
        else if (e.key === 'ArrowRight') stepLb(1);
      });
      lb.addEventListener('click', function (e) {
        if (e.target !== lb) return;
        var r = lb.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) lb.close();
      });
    }
    function renderLb() {
      var x = filtered[lbIndex];
      if (!x) return;
      var full = /^https?:/.test(x.f) ? x.f : ROOT + x.f;
      lb.querySelector('.cmp-lb-img-wrap img').src = full;
      lb.querySelector('.cmp-lb-info h3').textContent = x.t + (x.y ? ' · ' + x.y : '');
      lb.querySelector('.cmp-lb-info .en').textContent = x.e || '';
      var daily = lb.querySelector('.cmp-lb-daily');
      daily.href = ROOT + 'daily/' + x.i + '.html';
      var dl = lb.querySelector('.cmp-lb-dl');
      dl.href = full; dl.setAttribute('download', x.dl);
    }
    function stepLb(d) { if (!filtered.length) return; lbIndex = (lbIndex + d + filtered.length) % filtered.length; renderLb(); }
    gridEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-preview]');
      if (!b) return;
      var id = b.getAttribute('data-preview');
      lbIndex = filtered.findIndex(function (x) { return x.i === id; });
      if (lbIndex < 0) return;
      ensureLb();
      renderLb();
      if (!lb.open) lb.showModal();
    });
  })();

  /* ---------- Quotes: in-place fast search, copy, random spotlight ---------- */
  (function initQuotes() {
    var wrap = document.getElementById('quotes-grid');
    if (!wrap) return;
    var cards = Array.prototype.map.call(wrap.querySelectorAll('.cmp-quote'), function (el) {
      var textEl = el.querySelector('p');
      var text = textEl ? textEl.textContent.trim() : '';
      var copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'cmp-copy';
      copy.textContent = '复制';
      copy.setAttribute('data-copy-text', text);
      var foot = el.querySelector('.cmp-quote-foot');
      if (foot) foot.appendChild(copy);
      return { el: el, text: (text + ' ' + el.textContent).toLowerCase() };
    });
    var input = document.getElementById('quotes-q');
    var countOut = document.getElementById('quotes-count');
    var empty = document.getElementById('quotes-empty');
    var spotText = document.getElementById('quote-spot-text');
    var spotMeta = document.getElementById('quote-spot-meta');
    var randomBtns = document.querySelectorAll('[data-random-quote]');
    var visible = cards.slice();

    function apply() {
      var q = (input ? input.value : '').trim().toLowerCase();
      var tokens = q.split(/\s+/).filter(Boolean);
      visible = [];
      cards.forEach(function (c) {
        var ok = !tokens.length || matchTokens(c.text, tokens);
        c.el.hidden = !ok;
        if (ok) visible.push(c);
      });
      if (countOut) countOut.innerHTML = '找到 <b>' + visible.length + '</b> 句台词';
      if (empty) empty.hidden = visible.length !== 0;
    }
    if (input) bindSearchClear(input, apply);

    function copyText(text) {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { toast('台词已复制'); }).catch(function () { fallbackCopy(text); });
      } else fallbackCopy(text);
    }
    function fallbackCopy(text) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('台词已复制'); } catch { toast('复制失败，请手动复制'); }
      document.body.removeChild(ta);
    }
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-copy-text]');
      if (b) copyText(b.getAttribute('data-copy-text'));
    });
    randomBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pool = visible.length ? visible : cards;
        if (!pool.length) return;
        var c = pool[Math.floor(Math.random() * pool.length)];
        var p = c.el.querySelector('p');
        var w = c.el.querySelector('.w');
        var f = c.el.querySelector('.f a');
        if (spotText && p) spotText.textContent = p.textContent;
        if (spotMeta && f) {
          spotMeta.innerHTML = '<a href="' + esc(f.getAttribute('href')) + '">' + esc((w ? w.textContent + ' · ' : '') + f.textContent) + '</a>';
        }
        cards.forEach(function (x) { x.el.classList.remove('is-highlight'); });
        c.el.classList.add('is-highlight');
        c.el.hidden = false;
        if (btn.getAttribute('data-random-quote') === 'scroll') c.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(function () { c.el.classList.remove('is-highlight'); }, 2600);
      });
    });
  })();

  /* ---------- Analyses: in-place search, year filter, random ---------- */
  (function initAnalyses() {
    var wrap = document.getElementById('analyses-grid');
    if (!wrap) return;
    var cards = Array.prototype.map.call(wrap.querySelectorAll('.cmp-review'), function (el) {
      return { el: el, text: el.textContent.toLowerCase(), year: el.getAttribute('data-year') || '' };
    });
    var input = document.getElementById('analyses-q');
    var yearSel = document.getElementById('analyses-year');
    var countOut = document.getElementById('analyses-count');
    var empty = document.getElementById('analyses-empty');
    function apply() {
      var tokens = (input ? input.value : '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      var yr = yearSel ? yearSel.value : 'all';
      var n = 0;
      cards.forEach(function (c) {
        var ok = (yr === 'all' || c.year === yr) && matchTokens(c.text, tokens);
        c.el.hidden = !ok;
        if (ok) n++;
      });
      if (countOut) countOut.innerHTML = '找到 <b>' + n + '</b> 篇解析';
      if (empty) empty.hidden = n !== 0;
    }
    if (input) bindSearchClear(input, apply);
    if (yearSel) yearSel.addEventListener('change', apply);
    var randomBtn = document.getElementById('analyses-random');
    if (randomBtn) randomBtn.addEventListener('click', function () {
      var pool = cards.filter(function (c) { return !c.el.hidden; });
      if (!pool.length) return;
      var pick = pool[Math.floor(Math.random() * pool.length)].el;
      pick.scrollIntoView({ behavior: 'smooth', block: 'center' });
      pick.style.borderColor = 'var(--p-accent)';
      setTimeout(function () { pick.style.borderColor = ''; }, 2000);
    });
  })();
})();

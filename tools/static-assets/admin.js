(function () {
  'use strict';
  var SB = '__CMP_SB_URL__';
  var K = '__CMP_SB_ANON__';
  var LS = 'cm_admin_ses';
  var MOVIES = {};
  var dataEl = document.getElementById('adm-movies-data');
  if (dataEl) { try { MOVIES = JSON.parse(dataEl.textContent) || {}; } catch {} }
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ses() { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch { return null; } }
  function showLogin() { $('adm-login').style.display = ''; $('adm-dash').style.display = 'none'; }
  function showDash() { $('adm-login').style.display = 'none'; $('adm-dash').style.display = ''; }

  async function api(path, opt) {
    opt = opt || {};
    var s = ses();
    var h = { apikey: K, Authorization: 'Bearer ' + (s ? s.access_token : K) };
    if (opt.body !== undefined) h['Content-Type'] = 'application/json';
    var r = await fetch(SB + path, { method: opt.method || 'GET', headers: h, body: opt.body !== undefined ? JSON.stringify(opt.body) : undefined });
    if (r.status === 401) { localStorage.removeItem(LS); showLogin(); throw new Error('登录已过期，请重新登录'); }
    var t = await r.text(), d = null;
    try { d = t ? JSON.parse(t) : null; } catch { d = t; }
    if (!r.ok) throw new Error((d && (d.message || d.error_description || d.error)) || ('请求失败 ' + r.status));
    return d;
  }

  // Exact UTC+8 (Asia/Shanghai has no DST) day formatting without per-call Intl overhead.
  var DAY = 86400000, SH_OFFSET = 8 * 3600000;
  function shanghaiDayFromTs(ts) { return new Date(ts + SH_OFFSET).toISOString().slice(0, 10); }
  var fmtTime = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  var PT = { '/index.html': '今日推荐（首页）', '/archive.html': '往期推荐', '/gallery.html': '电影海报', '/quotes.html': '经典台词', '/analyses.html': '经典解析', '/contact.html': '联系我们', '/admin.html': '管理后台' };
  function pathLabel(p) {
    if (PT[p]) return PT[p];
    var m = /^\/daily\/(.+)\.html$/.exec(p);
    if (m) return '《' + (MOVIES[m[1]] || m[1]) + '》当日推荐页';
    if (p.indexOf('/posters/') === 0) return '海报图片';
    return p;
  }
  function refLabel(ref) {
    if (!ref) return '直接访问';
    if (ref === 'internal') return '站内跳转';
    try { return new URL(ref).host.replace(/^www\./, ''); } catch { return String(ref).slice(0, 40); }
  }
  function sum(list) {
    var vids = new Set(), sids = new Set();
    for (var i = 0; i < list.length; i++) {
      if (list[i].visitor_id) vids.add(list[i].visitor_id);
      if (list[i].session_id) sids.add(list[i].session_id);
    }
    return { pv: list.length, uv: vids.size, ses: sids.size };
  }
  function uniqSetSize(list, key) {
    var s = new Set();
    for (var i = 0; i < list.length; i++) if (list[i][key]) s.add(list[i][key]);
    return s.size;
  }

  async function fetchViews() {
    var offsets = [];
    for (var off = 0; off < 20000; off += 1000) offsets.push(off);
    // Fetch 4 pages concurrently in waves to cut sequential network round-trips.
    var out = [];
    for (var i = 0; i < offsets.length; i += 4) {
      var batch = await Promise.all(offsets.slice(i, i + 4).map(function (off) {
        return api('/rest/v1/page_views?select=created_at,path,referrer,visitor_id,session_id&order=created_at.desc&limit=1000&offset=' + off);
      }));
      var done = false;
      for (var j = 0; j < batch.length; j++) {
        var b = batch[j] || [];
        if (!b.length) { done = true; break; }
        out = out.concat(b);
        if (b.length < 1000) { done = true; break; }
      }
      if (done) break;
    }
    out.sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; });
    return out;
  }

  function statCard(label, s) {
    return '<div class="adm-stat cmp-card"><b>' + label + '</b><strong>' + s.pv + '</strong><small>PV · UV ' + s.uv + ' · 会话 ' + s.ses + '</small></div>';
  }

  async function render() {
    $('adm-user').textContent = '当前登录：' + (ses() ? ses().email : '');
    var rows = await fetchViews();
    var now = Date.now(), c7 = new Date(now - 7 * DAY).toISOString(), c30 = new Date(now - 30 * DAY).toISOString();
    var todayStr = shanghaiDayFromTs(now);
    var today = [], d7 = [], d30 = [];
    var days = [], by = {};
    for (var i = 13; i >= 0; i--) { var d = shanghaiDayFromTs(now - i * DAY); days.push(d); by[d] = []; }

    for (var j = 0; j < rows.length; j++) {
      var r = rows[j];
      var day = shanghaiDayFromTs(new Date(r.created_at).getTime());
      if (day === todayStr) today.push(r);
      if (r.created_at >= c7) d7.push(r);
      if (r.created_at >= c30) d30.push(r);
      if (by[day]) by[day].push(r);
    }
    $('adm-cards').innerHTML = statCard('今日', sum(today)) + statCard('近 7 天', sum(d7)) + statCard('近 30 天', sum(d30)) + statCard('累计', sum(rows));

    var max = 1;
    days.forEach(function (d) { if (by[d].length > max) max = by[d].length; });
    $('adm-trend').innerHTML = days.map(function (d) {
      var l = by[d], w = Math.round(l.length / max * 100);
      return '<div class="adm-trow"><span class="d">' + d + '</span><span class="bar"><i style="width:' + w + '%"></i></span><span class="v">' + l.length + ' PV · ' + uniqSetSize(l, 'visitor_id') + ' UV</span></div>';
    }).join('');

    var pm = new Map();
    d30.forEach(function (r) { var arr = pm.get(r.path); if (!arr) { arr = []; pm.set(r.path, arr); } arr.push(r); });
    var pages = Array.from(pm, function (entry) { return { p: entry[0], pv: entry[1].length, uv: uniqSetSize(entry[1], 'visitor_id') }; })
      .sort(function (a, b) { return b.pv - a.pv; }).slice(0, 15);
    $('adm-pages').innerHTML = pages.length ? '<div class="adm-list">' + pages.map(function (x) { return '<div class="r"><span class="n">' + esc(pathLabel(x.p)) + '</span><span>' + x.pv + ' PV · ' + x.uv + ' UV</span></div>'; }).join('') + '</div>' : '<div class="cmp-empty">暂无数据</div>';

    var rm = new Map();
    d30.forEach(function (r) { var k = refLabel(r.referrer); var arr = rm.get(k); if (!arr) { arr = []; rm.set(k, arr); } arr.push(r); });
    var refs = Array.from(rm, function (entry) { return { k: entry[0], pv: entry[1].length, uv: uniqSetSize(entry[1], 'visitor_id') }; })
      .sort(function (a, b) { return b.pv - a.pv; }).slice(0, 10);
    $('adm-refs').innerHTML = refs.length ? '<div class="adm-list">' + refs.map(function (x) { return '<div class="r"><span class="n">' + esc(x.k) + '</span><span>' + x.pv + ' PV · ' + x.uv + ' UV</span></div>'; }).join('') + '</div>' : '<div class="cmp-empty">暂无数据</div>';

    var recent = rows.slice(0, 20);
    $('adm-recent').innerHTML = recent.length ? '<div class="adm-table-wrap"><table class="adm-tbl"><tr><th>时间</th><th>页面</th><th>来源</th><th>访客</th></tr>' + recent.map(function (r) {
      return '<tr><td>' + esc(fmtTime.format(new Date(r.created_at))) + '</td><td>' + esc(pathLabel(r.path)) + '</td><td>' + esc(refLabel(r.referrer)) + '</td><td>' + esc((r.visitor_id || '—').slice(0, 8)) + '</td></tr>';
    }).join('') + '</table></div>' : '<div class="cmp-empty">暂无访问记录</div>';
  }

  async function loadMsgs() {
    var rows = await api('/rest/v1/messages?select=*&order=created_at.desc');
    $('adm-msgs').innerHTML = (rows && rows.length) ? rows.map(function (m) {
      return '<div class="adm-msg"><div class="top"><b>' + esc(m.name || '匿名') + '</b><span>' + esc(m.contact || '') + '</span><span>' + esc(fmtTime.format(new Date(m.created_at))) + '</span><span class="adm-tag">' + esc(m.status) + '</span></div><div class="txt">' + esc(m.content) + '</div><div class="ops"><button class="cmp-btn adm-mini" type="button" data-msg="' + m.id + '" data-st="approved">通过</button><button class="cmp-btn adm-mini" type="button" data-msg="' + m.id + '" data-st="archived">归档</button></div></div>';
    }).join('') : '<div class="cmp-empty">暂无留言</div>';
    Array.prototype.forEach.call($('adm-msgs').querySelectorAll('button[data-msg]'), function (b) {
      b.onclick = async function () {
        b.disabled = true;
        try { await api('/rest/v1/messages?id=eq.' + b.getAttribute('data-msg'), { method: 'PATCH', body: { status: b.getAttribute('data-st') } }); await loadMsgs(); }
        catch (e) { alert(e.message); b.disabled = false; }
      };
    });
  }

  async function refreshAll() {
    try { await Promise.all([render(), loadMsgs()]); }
    catch (e) { if (ses()) alert(e.message); }
  }

  $('adm-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var f = e.target, email = f.email.value.trim(), pw = f.pw.value, msg = $('adm-msg');
    msg.textContent = '登录中…';
    try {
      var r = await fetch(SB + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: K, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, password: pw }) });
      var d = await r.json();
      if (!r.ok) { msg.textContent = '账号或密码错误'; return; }
      localStorage.setItem(LS, JSON.stringify({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + d.expires_in * 1000, email: email }));
      var ok = await api('/rest/v1/rpc/is_admin', { method: 'POST', body: {} });
      if (ok !== true) { localStorage.removeItem(LS); msg.textContent = '该账号不是管理员'; return; }
      msg.textContent = ''; f.reset(); showDash(); refreshAll();
    } catch (err) { msg.textContent = '登录失败：' + (err.message || err); }
  });
  $('adm-logout').addEventListener('click', function () { localStorage.removeItem(LS); showLogin(); });
  $('adm-refresh').addEventListener('click', refreshAll);

  (async function () {
    if (!ses()) { showLogin(); return; }
    try {
      var ok = await api('/rest/v1/rpc/is_admin', { method: 'POST', body: {} });
      if (ok !== true) { localStorage.removeItem(LS); showLogin(); return; }
      showDash(); refreshAll();
    } catch { showLogin(); }
  })();
})();

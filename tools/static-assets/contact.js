(function () {
  'use strict';
  var SB_URL = '__CMP_SB_URL__';
  var SB_KEY = '__CMP_SB_ANON__';
  var H = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY };
  var list = document.getElementById('cmp-msgs');
  var flash = document.getElementById('cmp-flash');
  var form = document.getElementById('cmp-msg-form');
  if (!form || !list) return;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtTime(iso) {
    try {
      return new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
    } catch { return ''; }
  }

  async function loadMsgs() {
    try {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, 10000);
      var r = await fetch(SB_URL + '/rest/v1/messages?select=name,content,created_at&status=eq.approved&order=created_at.desc&limit=30', { headers: H, signal: ctrl.signal });
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var rows = await r.json();
      list.innerHTML = rows && rows.length
        ? rows.map(function (m) {
            return '<div class="cmp-msg-item"><b>' + esc(m.name || '匿名') + '</b><time>' + esc(fmtTime(m.created_at)) + '</time><p>' + esc(m.content || '') + '</p></div>';
          }).join('')
        : '<div class="cmp-empty" style="padding:28px 10px;margin-top:12px">暂无公开留言，来留下第一句吧</div>';
    } catch {
      list.innerHTML = '<div class="cmp-empty" style="padding:28px 10px;margin-top:12px">留言暂时加载失败，请稍后刷新重试</div>';
    }
  }

  var ta = form.querySelector('textarea[name="content"]');
  var counter = document.getElementById('cmp-char-count');
  if (ta && counter) ta.addEventListener('input', function () { counter.textContent = ta.value.length + ' / 500'; });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var f = e.target;
    var name = f.elements.namedItem('name').value.trim();
    var contact = f.elements.namedItem('contact').value.trim();
    var content = f.elements.namedItem('content').value.trim();
    if (!name || content.length < 5) { flash.textContent = '请填写称呼，留言至少 5 个字'; return; }
    var btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    flash.textContent = '提交中…';
    try {
      var r = await fetch(SB_URL + '/rest/v1/messages', {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, H),
        body: JSON.stringify({ name: name, contact: contact, content: content, status: 'pending' }),
      });
      if (r.ok) {
        flash.textContent = '留言已提交，审核通过后将公开展示，感谢你的支持！';
        f.reset();
        if (counter) counter.textContent = '0 / 500';
      } else flash.textContent = '提交失败，请稍后再试';
    } catch {
      flash.textContent = '网络繁忙，提交未完成，请稍后再试';
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll('[data-copy-value]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var val = btn.getAttribute('data-copy-value');
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(val).then(function () {
        btn.textContent = '已复制';
        setTimeout(function () { btn.textContent = '复制'; }, 1500);
      }).catch(function () {});
    });
  });

  loadMsgs();
})();

'use strict';
const $ = (id) => document.getElementById(id);
// Telegram Mini App: expand full screen, auto-login as admin (no password).
const tgApp = window.Telegram?.WebApp;
if (tgApp) { tgApp.ready(); tgApp.expand(); }
async function enterApp() { $('login').hidden = true; $('app').hidden = false; await refresh(); }
(async () => {
  try {
    if (tgApp?.initData) {
      await api('/api/telegram-login', { method: 'POST', body: JSON.stringify({ initData: tgApp.initData }) });
      await enterApp(); return;
    }
    await api('/api/state'); // existing session?
    await enterApp();
  } catch { /* stay on password login */ }
})();
let draft = null;
async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'content-type': 'application/json' }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}
async function refresh() {
  const s = await api('/api/state');
  $('channels').innerHTML = s.channels.length
    ? s.channels.map((c) => `<li>${c.title || ''} ${c.id}<button data-del="${c.id}">Remove</button></li>`).join('')
    : '<li>No channels yet.</li>';
  document.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    await api(`/api/channels/${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' }); refresh();
  });
  $('postsSent').textContent = s.postsSent ?? 0;
  if (s.auto) {
    $('autoPeriod').value = String(s.auto.periodHours);
    $('autoCount').value = s.auto.count;
    $('autoStatus').textContent = s.auto.enabled
      ? `✅ Auto ON: ${s.auto.count} post / ${s.auto.periodHours} ghonta · mot geche ${s.auto.sentTotal} · porer post ${s.auto.nextAt ? new Date(s.auto.nextAt).toLocaleString() : '—'}`
      : `⏸ Auto OFF · mot geche ${s.auto.sentTotal}`;
  }
  $('history').innerHTML = s.drafts.length
    ? s.drafts.map((d) => `<li>${d.created_at} — ${d.post_count} post(s), <b>${d.status}</b>, sent ${d.sent_count}, failed ${d.failed_count}</li>`).join('')
    : '<li>No history yet.</li>';
}
$('loginBtn').onclick = async () => {
  try {
    await api('/api/login', { method: 'POST', body: JSON.stringify({ password: $('password').value }) });
    $('login').hidden = true; $('app').hidden = false; refresh();
  } catch (e) { $('loginErr').textContent = e.message; }
};
$('file').onchange = async (e) => { if (e.target.files[0]) $('list').value = await e.target.files[0].text(); };
$('generate').onclick = async () => {
  $('genMsg').textContent = 'Generating…';
  try {
    const r = await api('/api/drafts', { method: 'POST', body: JSON.stringify({ text: $('list').value }) });
    draft = r.draft;
    $('genMsg').textContent = `✅ ${draft.posts.length} product(s) detected.` +
      (r.skipped.length ? ` Skipped: ${r.skipped.join(' | ')}` : '');
    $('count').textContent = `(${draft.posts.length})`;
    $('posts').innerHTML = '';
    for (const p of draft.posts) {
      const ta = document.createElement('textarea');
      ta.className = 'post'; ta.rows = 16; ta.value = p.text; ta.dataset.id = p.id;
      $('posts').appendChild(ta);
    }
    $('previewCard').hidden = false; $('pubMsg').textContent = '';
    refresh();
  } catch (e) { $('genMsg').textContent = `❌ ${e.message}`; }
};
$('publish').onclick = async () => {
  if (!draft) return;
  $('pubMsg').textContent = 'Saving edits & starting…';
  try {
    for (const ta of document.querySelectorAll('textarea.post')) {
      await api(`/api/posts/${ta.dataset.id}`, { method: 'PUT', body: JSON.stringify({ text: ta.value }) });
    }
    const r = await api(`/api/drafts/${draft.id}/publish`, {
      method: 'POST', body: JSON.stringify({ mode: $('delayMode').value }) });
    if (r.result?.alreadyPublished) { $('pubMsg').textContent = 'ℹ️ Already published — nothing sent again.'; return; }
    $('pubMsg').textContent = '🚀 Publishing started with random gaps — not all at once. Checking progress…';
    const poll = setInterval(async () => {
      try {
        const { draft: d } = await api(`/api/drafts/${draft.id}`);
        draft = d;
        const sent = d.deliveries.filter((x) => x.status === 'sent').length;
        const failed = d.deliveries.filter((x) => x.status === 'failed').length;
        $('pubMsg').textContent = `⏳ ${d.status}: sent ${sent}, failed ${failed}…`;
        if (d.status !== 'publishing') { clearInterval(poll); $('pubMsg').textContent = `Done (${d.status}): ✅ sent ${sent}, ❌ failed ${failed}`; refresh(); }
      } catch { clearInterval(poll); }
    }, 5000);
  } catch (e) { $('pubMsg').textContent = `❌ ${e.message}`; }
};
$('cancel').onclick = async () => {
  if (!draft) return;
  await api(`/api/drafts/${draft.id}/cancel`, { method: 'POST', body: '{}' });
  draft = null; $('previewCard').hidden = true; refresh();
};
$('addChannel').onclick = async () => {
  try { await api('/api/channels', { method: 'POST', body: JSON.stringify({ id: $('channelId').value.trim() }) }); $('channelId').value = ''; refresh(); }
  catch (e) { alert(e.message); }
};

$('fetchApi').onclick = async () => {
  $('genMsg').textContent = 'Fetching from store API…';
  try {
    const r = await api('/api/fetch', { method: 'POST', body: '{}' });
    draft = r.draft;
    $('genMsg').textContent = `✅ ${draft.posts.length} product(s) fetched from store API.`;
    $('count').textContent = `(${draft.posts.length})`;
    $('posts').innerHTML = '';
    for (const p of draft.posts) {
      const ta = document.createElement('textarea');
      ta.className = 'post'; ta.rows = 16; ta.value = p.text; ta.dataset.id = p.id;
      $('posts').appendChild(ta);
    }
    $('previewCard').hidden = false; $('pubMsg').textContent = '';
    refresh();
  } catch (e) { $('genMsg').textContent = `❌ ${e.message}`; }
};

async function saveAuto(enabled) {
  try {
    const r = await api('/api/auto', { method: 'POST', body: JSON.stringify({
      enabled, count: Number($('autoCount').value), periodHours: Number($('autoPeriod').value),
    }) });
    $('autoStatus').textContent = r.auto.enabled
      ? `✅ Auto ON: ${r.auto.count} post / ${r.auto.periodHours} ghonta · porer post ${new Date(r.auto.nextAt).toLocaleString()}`
      : '⏸ Auto OFF kore deya hoiche.';
    refresh();
  } catch (e) { $('autoStatus').textContent = `❌ ${e.message}`; }
}
$('autoStart').onclick = () => saveAuto(true);
$('autoStop').onclick = () => saveAuto(false);

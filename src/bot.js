'use strict';
const { createDraftFromText, createDraftFromProducts, createDepositDraft } = require('./service');
const { fetchProducts } = require('./productsApi');
const { publishDraft, resolveDelay } = require('./publisher');
const { sleep } = require('./telegram');

const HELP = [
  '🤖 AI Tools BD — Post Generator (admin only)',
  '',
  'Send a product list (text or .txt file), one per line:',
  'CapCut Pro 1M - 1.77 USDT',
  'ChatGPT Plus 1M - 3.50 USDT',
  '',
  'Commands:',
  '/admin — admin panel (buttons)',
  '/channels — list channels',
  '/addchannel @name or -100… — add channel (bot must be channel admin)',
  '/removechannel @name or -100…',
  '/fetch — store API products + random deposits, preview',
  '/deposit 10 — only deposit posts (random)',
  '/history — recent drafts',
  '/cancel — cancel current edit',
].join('\n');

function startBot(db, tg, config) {
  const isAdmin = (id) => config.adminIds.has(String(id));
  const lastMsg = new Map();
  const reply = async (chatId, text, extra) => {
    const prev = lastMsg.get(chatId);
    if (prev) { try { await tg.call('deleteMessage', { chat_id: chatId, message_id: prev }); } catch {} }
    const m = await tg.sendMessage(chatId, text, extra).catch((e) => console.error('reply failed:', e.message));
    if (m && m.message_id) lastMsg.set(chatId, m.message_id);
    return m;
  };


  // Publish buttons: random gap by default, or a fixed gap.
  const publishRows = (draft) => [
    [{ text: `🚀 Publish — random ${config.delayMinSeconds ?? 30}s–${config.delayMaxSeconds ?? 300}s`, callback_data: `publish:${draft.id}:random` }],
    [{ text: '30s por por', callback_data: `publish:${draft.id}:30s` },
     { text: '1 min por por', callback_data: `publish:${draft.id}:1m` },
     { text: '5 min por por', callback_data: `publish:${draft.id}:5m` }],
    [{ text: '❌ Cancel', callback_data: `cancel:${draft.id}` }],
  ];

  async function showPreview(chatId, draft, skipped = []) {
    await reply(chatId, `✅ ${draft.posts.length} product(s) detected. Preview:` +
      (skipped.length ? `\n⚠️ Skipped ${skipped.length} line(s): ${skipped.slice(0, 5).join(' | ')}` : ''));
    for (const post of draft.posts) {
      if (post.image_url) await tg.sendPhoto(chatId, post.image_url, post.text).catch(() => reply(chatId, post.text));
      else await reply(chatId, post.text);
      await sleep(150);
    }
    const editRows = [];
    for (let i = 0; i < draft.posts.length; i += 4) {
      editRows.push(draft.posts.slice(i, i + 4).map((p) => ({ text: `✏️ Edit ${p.idx + 1}`, callback_data: `edit:${p.id}` })));
    }
    const chans = db.channels(true).map((c) => c.title ? `${c.title} (${c.id})` : c.id).join(', ') || '⚠️ none configured';
    await reply(chatId, `Publish ${draft.posts.length} post(s) to: ${chans}`, {
      reply_markup: { inline_keyboard: [...publishRows(draft), ...editRows] },
    });
  }

  // In-bot Admin Panel: /start, /admin, /panel or /menu opens these buttons.
  const appUrl = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || 'https://shadhin-auto-post-bot.onrender.com';
  const panelRows = (autoOn) => [
    [{ text: '🚀 Open App', web_app: { url: appUrl }, style: 'success' }],
    [{ text: '➕ Channel Add', callback_data: 'menu:addchannel', style: 'primary' }, { text: '⏱ Auto Post', callback_data: 'menu:rate', style: 'success' }],
    [{ text: '🛍 Purchase Post', callback_data: 'menu:fetch', style: 'danger' }, { text: '💰 Deposit Post', callback_data: 'menu:deposit', style: 'success' }],
    [{ text: '👀 Sample Dekho', callback_data: 'menu:sample', style: 'success' }, { text: '🕘 History', callback_data: 'menu:history', style: 'danger' }],
    [{ text: '🔀 Mix Post', callback_data: 'menu:mix', style: 'primary' }, { text: '🎉 API Purchase', callback_data: 'menu:api', style: 'success' }],
    [{ text: '📢 Channels ON/OFF', callback_data: 'menu:channels', style: 'danger' }],
    [{ text: autoOn ? '⏸ Auto STOP' : '▶️ Auto ON', callback_data: 'menu:toggle', style: autoOn ? 'danger' : 'success' }],
  ];
  async function showAdminPanel(chatId) {
    const chans = db.channels(true);
    const drafts = db.listDrafts(50);
    const sent = drafts.reduce((n, d) => n + (d.sent_count || 0), 0);
    let autoLine = '⏸ Auto: বন্ধ আছে'; let autoOn = false;
    try {
      const { getAuto } = require('./auto');
      const a = getAuto(db);
      if (a.enabled) { autoOn = true; autoLine = `▶️ Auto: চালু আছে (${a.type}) — ${a.count} post / ${a.periodHours} ghonta`; }
    } catch {}
    await reply(chatId, [
      '🛠 Admin Panel',
      '',
      chans.length ? `📢 Channel: ${chans.map((c) => c.title || c.id).join(', ')}` : '📢 Channel: nai — age Channel Add koro',
      autoLine,
      `✅ Mot post geche: ${sent}`,
      `🕘 Bangladesh time: ${new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' })}`,
      '',
      'Nicher button chaplei kaj hobe.',
    ].join('\n'), { reply_markup: { inline_keyboard: panelRows(autoOn) } });
    await reply(chatId, '👇 Nicher menu button:', { reply_markup: {
      keyboard: [
        [{ text: '➕ Channel Add', style: 'primary' }, { text: '⏱ Auto Post', style: 'success' }],
        [{ text: '🛍 Purchase Post', style: 'danger' }, { text: '💰 Deposit Post', style: 'success' }],
        [{ text: '👀 Sample Dekho', style: 'primary' }, { text: '🕘 History', style: 'danger' }],
        [{ text: '🔀 Mix Post', style: 'primary' }, { text: '🎉 API Purchase', style: 'danger' }],
        [{ text: autoOn ? '⏸ Auto STOP' : '▶️ Auto ON', style: autoOn ? 'danger' : 'success' }],
      ], resize_keyboard: true, is_persistent: true } });
  }
  const hisab = (count, periodHours) => {
    const perDay = count / (periodHours / 24);
    const perHour = count / periodHours;
    const gapMin = (periodHours * 60) / count;
    const fmt = (n) => (Math.round(n * 10) / 10).toString().replace(/\.0$/, '');
    return `Hisab: dine ${fmt(perDay)}ta, ghontay ${fmt(perHour)}ta, minute-e ${fmt(perHour/60)}ta, second-e ${fmt(perHour/3600)}ta — gore ${fmt(gapMin)} minute por por 1ta (random time)`;
  };
  const backRow = [{ text: '⬅️ Admin Panel', callback_data: 'menu:home' }];


  function rateScreen(chatId, type, title) {
    const { getAuto } = require('./auto');
    const a = getAuto(db);
    const next = a.enabled && a.nextAt ? new Date(a.nextAt).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }) : '—';
    const btn = (label, count, period) => ({ text: label, callback_data: `rate:${type}:${count}:${period}`, style: 'success' });
    return reply(chatId, [
      title,
      a.enabled ? `✅ Auto ON (${a.type}): ${a.count} post / ${a.periodHours} ghonta` : '⏸ Auto OFF ache.',
      ...(a.enabled ? [hisab(a.count, a.periodHours), `Ekhon cholche: ${a.type} — geche ${a.sentTotal}ta, baki pray ${Math.max(0, a.count - a.sentTotal)}ta`] : []),
      `Mot auto post geche: ${a.sentTotal} · Porer post: ${next} (BD time)`,
      '',
      'Koy dine koyta diba select koro — hisab show hobe, oi onujayi random time-e jabe.',
      'Shudhu stock product. Channel add na thakle post jabe na.',
    ].join('\n'), { reply_markup: { inline_keyboard: [
      [btn('1 ghontay 6',6,1), btn('1 ghontay 30',30,1), btn('1 ghontay 60',60,1)],
      [btn('1 dine 24',24,24), btn('1 dine 48',48,24), btn('1 dine 96',96,24)],
      [btn('3 dine 90',90,72), btn('3 dine 150',150,72), btn('3 dine 300',300,72)],
      [btn('10 dine 300',300,240), btn('10 dine 500',500,240), btn('10 dine 1000',1000,240)],
      [{ text: '✏️ Custom Select — din + post', callback_data: `menu:custom:${type}`, style: 'primary' }],
      [{ text: '⏸ Auto Off', callback_data: 'rate:off', style: 'danger' }],
      backRow,
    ] } });
  }
  async function handleText(msg) {
    const chatId = msg.chat.id, text = (msg.text || '').trim();
    const state = db.adminState(msg.from.id);
    if (state?.mode === 'addchannel' && !text.startsWith('/')) {
      db.clearAdminState(msg.from.id);
      const id = text.split(/\s+/)[0].replace(/^https?:\/\/t\.me\//, '@');
      try {
        const chat = await tg.call('getChat', { chat_id: id });
        if (!['channel', 'supergroup'].includes(chat.type)) return reply(chatId, `⚠️ ${id} is a ${chat.type}, not a channel.`);
        db.addChannel(chat.id, chat.title || chat.username || '');
        await reply(chatId, `✅ Channel added: ${chat.title || ''} (${chat.id})`);
        return showAdminPanel(chatId);
      } catch (e) { return reply(chatId, `❌ Could not add ${id}: ${e.message}\nAge bot-take oi channel-er admin banao (Post messages permission), tarpor abar try koro.`); }
    }
    if (state?.mode === 'customrate' && !text.startsWith('/')) {
      db.clearAdminState(msg.from.id);
      const m = text.toLowerCase().match(/(\d+)\s*(?:post)?\s*(\d+)\s*(din|day|ghonta|hour|h|d)/);
      if (!m) return reply(chatId, '❌ Bujhi nai. Emon likho: 300 3din  ba  60 1ghonta');
      const count = Number(m[1]);
      const periodHours = ['din','day','d'].includes(m[3]) ? Number(m[2]) * 24 : Number(m[2]);
      const { setAuto } = require('./auto');
      const a = setAuto(db, { enabled: true, count, periodHours, type: state.draft_id || 'promo' });
      const next = new Date(a.nextAt).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' });
      return reply(chatId, `✅ Auto ON (${a.type}): ${a.count} post / ${a.periodHours} ghonta\n${hisab(a.count, a.periodHours)}\nRandom second-e channel-e jabe. Porer post: ${next} (BD time)${db.channels(true).length ? '' : '\n⚠️ Channel add nai — age channel add koro.'}`, { reply_markup: { inline_keyboard: [backRow] } });
    }
    if (state?.mode === 'edit' && !text.startsWith('/')) {
      db.updatePostText(state.post_id, msg.text);
      db.clearAdminState(msg.from.id);
      await reply(chatId, '✏️ Post updated:');
      await reply(chatId, msg.text);
      const draft = db.getDraft(state.draft_id);
      if (draft && draft.status === 'draft') await showPreviewButtonsOnly(chatId, draft);
      return;
    }
    if (text === '/start' || text === '/admin' || text === '/panel' || text === '/menu') return showAdminPanel(chatId);
    if (text === '/help') return reply(chatId, HELP, { reply_markup: { inline_keyboard: [backRow] } });
    if (text === '/cancel') { db.clearAdminState(msg.from.id); return reply(chatId, 'Cancelled.'); }
    if (text === '/channels') {
      const rows = db.channels();
      return reply(chatId, rows.length ? rows.map((c) => `• ${c.title || ''} ${c.id}${c.enabled ? '' : ' (disabled)'}`).join('\n') : 'No channels yet. /addchannel @yourchannel');
    }
    if (text.startsWith('/addchannel')) {
      const id = text.split(/\s+/)[1];
      if (!id) return reply(chatId, 'Usage: /addchannel @yourchannel  (bot must be an admin of the channel)');
      try {
        const chat = await tg.call('getChat', { chat_id: id });
        if (!['channel', 'supergroup'].includes(chat.type)) return reply(chatId, `⚠️ ${id} is a ${chat.type}, not a channel.`);
        db.addChannel(chat.id, chat.title || chat.username || '');
        return reply(chatId, `✅ Channel added: ${chat.title || ''} (${chat.id})`);
      } catch (e) { return reply(chatId, `❌ Could not add ${id}: ${e.message}\nMake sure the bot is an admin of that channel.`); }
    }
    if (text.startsWith('/removechannel')) {
      const id = text.split(/\s+/)[1];
      const byTitle = db.channels().find((c) => c.id === id || `@${c.title}` === id);
      const removed = db.removeChannel(byTitle ? byTitle.id : id);
      return reply(chatId, removed ? `🗑 Removed ${id}` : `Not found: ${id}`);
    }
    if (text === '/fetch' || text === '/products') {
      try {
        await reply(chatId, '⏳ Fetching products from store API…');
        const products = await fetchProducts(config);
        const { draft } = createDraftFromProducts(db, config, products, 'store-api', { includeDeposits: true });
        await showPreview(chatId, draft);
      } catch (e) { await reply(chatId, `❌ ${e.message}`); }
      return;
    }
    if (text.startsWith('/deposit')) {
      const n = Math.min(100, Math.max(1, Number(text.split(/\s+/)[1]) || 10));
      const { draft } = createDepositDraft(db, config, n);
      await showPreview(chatId, draft);
      return;
    }
    if (text === '/history') {
      const rows = db.listDrafts(10);
      return reply(chatId, rows.length
        ? rows.map((d) => `• ${d.created_at} — ${d.post_count} post(s), ${d.status}, sent ${d.sent_count}, failed ${d.failed_count} (${d.id})`).join('\n')
        : 'No history yet.');
    }
    const menuMap = { '➕ Channel Add': 'addchannel', '⏱ Auto Post': 'rate', '🛍 Purchase Post': 'fetch', '💰 Deposit Post': 'deposit', '👀 Sample Dekho': 'sample', '🕘 History': 'history', '🔀 Mix Post': 'mix', '🎉 API Purchase': 'api', '▶️ Auto ON': 'toggle', '⏸ Auto STOP': 'toggle' };
    if (menuMap[text]) return handleCallback({ id: '0', data: `menu:${menuMap[text]}`, message: { chat: { id: chatId } }, from: msg.from });
    if (text.startsWith('/')) return reply(chatId, HELP);
    // Otherwise: treat as a product list.
    try {
      const { draft, skipped } = createDraftFromText(db, config, msg.text, 'telegram');
      await showPreview(chatId, draft, skipped);
    } catch (e) { await reply(chatId, `❌ ${e.message}`); }
  }

  async function showPreviewButtonsOnly(chatId, draft) {
    await reply(chatId, `Ready: ${draft.posts.length} post(s).`, {
      reply_markup: { inline_keyboard: publishRows(draft) },
    });
  }

  async function handleDocument(msg) {
    const doc = msg.document;
    if (!/\.txt$/i.test(doc.file_name || '') && doc.mime_type !== 'text/plain') {
      return reply(msg.chat.id, 'Please send a .txt file or paste the list as text.');
    }
    try {
      const text = await tg.downloadTextFile(doc.file_id);
      const { draft, skipped } = createDraftFromText(db, config, text, 'telegram-file');
      await showPreview(msg.chat.id, draft, skipped);
    } catch (e) { await reply(msg.chat.id, `❌ ${e.message}`); }
  }

  async function handleCallback(cb) {
    const chatId = cb.message.chat.id;
    const [action, id, mode, extra] = (cb.data || '').split(':');
    const ack = (text) => tg.call('answerCallbackQuery', { callback_query_id: cb.id, text }).catch(() => {});
    if (action === 'rate') {
      const { setAuto } = require('./auto');
      await ack();
      if (id === 'off') {
        const { getAuto } = require('./auto');
        const cur = getAuto(db);
        setAuto(db, { enabled: false, count: cur.count, periodHours: cur.periodHours });
        return reply(chatId, '⏸ Auto post OFF kore dilam.', { reply_markup: { inline_keyboard: [backRow] } });
      }
      const type = ['purchase','deposit','promo','mix','api'].includes(id) ? id : 'promo';
      const a = setAuto(db, { enabled: true, count: Number(type === id ? mode : id), periodHours: Number(type === id ? extra : mode), type });
      const next = new Date(a.nextAt).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' });
      return reply(chatId, `✅ Auto ON (${a.type}): ${a.count} post / ${a.periodHours} ghonta.\n${hisab(a.count, a.periodHours)}\nRandom stock product, random time-e channel-e jabe.\nPorer post: ${next} (BD time)${db.channels(true).length ? '' : '\n⚠️ Channel add nai — age channel add koro, naile post jabe na.'}`,
        { reply_markup: { inline_keyboard: [backRow] } });
    }
    if (action === 'menu') {
      await ack();
      if (id === 'home') return showAdminPanel(chatId);
      if (id === 'help') return reply(chatId, HELP, { reply_markup: { inline_keyboard: [backRow] } });
      if (id === 'channels') {
        const rows = db.channels();
        return reply(chatId, rows.length ? '📢 Channel ON/OFF select koro:' : 'No channels yet.', { reply_markup: { inline_keyboard: [
          ...rows.map((c) => [{ text: `${c.enabled ? '✅ ON' : '⏸ OFF'} — ${c.title || c.id}`, callback_data: `menu:togglechannel:${c.id}`, style: c.enabled ? 'success' : 'danger' }]),
          [{ text: '➕ Add Channel', callback_data: 'menu:addchannel' }], backRow] } });
      }
      if (id === 'togglechannel') {
        db.toggleChannel(mode);
        return handleCallback({ id: '0', data: 'menu:channels', message: { chat: { id: chatId } }, from: cb.from });
      }
      if (id === 'addchannel') {
        db.setAdminState(cb.from.id, 'addchannel', null, null);
        return reply(chatId, '📢 Channel-er link ba username pathao, jemon:\nhttps://t.me/yourchannel\nba @yourchannel\n\nAge bot-take oi channel-er admin banao (Post messages permission). Cancel: /cancel');
      }
      if (id === 'history') {
        const rows = db.listDrafts(10);
        return reply(chatId, rows.length
          ? rows.map((d) => `• ${d.created_at} — ${d.post_count} post(s), ${d.status}, sent ${d.sent_count}, failed ${d.failed_count}`).join('\n')
          : 'No history yet.', { reply_markup: { inline_keyboard: [backRow] } });
      }
      if (id === 'toggle') {
        const { getAuto, setAuto } = require('./auto');
        const cur = getAuto(db);
        const a = setAuto(db, { enabled: !cur.enabled, count: cur.count, periodHours: cur.periodHours, type: cur.type });
        await reply(chatId, a.enabled
          ? `▶️ চালু করে দিলাম (${a.type}): ${a.count} post / ${a.periodHours} ghonta\n${hisab(a.count, a.periodHours)}`
          : '⏸ বন্ধ করে দিলাম।', { reply_markup: { inline_keyboard: [backRow] } });
        return;
      }
      if (id === 'custom') {
        const type = mode || 'promo';
        const dbtn = (label, hours) => ({ text: label, callback_data: `menu:customcount:${type}:${hours}`, style: 'success' });
        return reply(chatId, '✏️ Custom Select\nAge somoy select koro:', { reply_markup: { inline_keyboard: [
          [dbtn('1 ghonta',1), dbtn('6 ghonta',6), dbtn('12 ghonta',12)],
          [dbtn('1 din',24), dbtn('2 din',48), dbtn('3 din',72)],
          [dbtn('5 din',120), dbtn('7 din',168), dbtn('10 din',240)],
          backRow,
        ] } });
      }
      if (id === 'customcount') {
        const type = mode || 'promo'; const hours = Number(extra) || 24;
        const cbtn = (n) => ({ text: `${n} post`, callback_data: `rate:${type}:${n}:${hours}`, style: 'success' });
        return reply(chatId, `✏️ ${hours} ghontay koyta post select koro:`, { reply_markup: { inline_keyboard: [
          [cbtn(10), cbtn(24), cbtn(48)],
          [cbtn(60), cbtn(90), cbtn(100)],
          [cbtn(150), cbtn(200), cbtn(300)],
          [cbtn(500), cbtn(700), cbtn(1000)],
          backRow,
        ] } });
      }
      if (id === 'rate') return rateScreen(chatId, 'promo', '⏱ Auto Post — Product Promo');
      if (id === 'fetch') return rateScreen(chatId, 'purchase', '🛍 Purchase Post — koy dine koyta?');
      if (id === 'deposit') return rateScreen(chatId, 'deposit', '💰 Deposit Post — koy dine koyta?');
      if (id === 'mix') {
        const on = (k) => db.getSetting(k) !== '0';
        return reply(chatId, '🔀 Mix Post — konta konta jabe select koro, tarpor rate:', { reply_markup: { inline_keyboard: [
          [{ text: `${on('mix_deposit') ? '✅' : '⏸'} Deposit`, callback_data: 'menu:mixtoggle:mix_deposit', style: on('mix_deposit') ? 'success' : 'danger' },
           { text: `${on('mix_purchase') ? '✅' : '⏸'} Purchase`, callback_data: 'menu:mixtoggle:mix_purchase', style: on('mix_purchase') ? 'success' : 'danger' },
           { text: `${on('mix_api') ? '✅' : '⏸'} API Purchase`, callback_data: 'menu:mixtoggle:mix_api', style: on('mix_api') ? 'success' : 'danger' }],
          [{ text: `API koyta: ${db.getSetting('mix_api_pct') || 25}%`, callback_data: 'menu:mixapi', style: 'primary' }],
          [{ text: '⏱ Rate Select Koro', callback_data: 'menu:mixrate', style: 'primary' }],
          backRow] } });
      }
      if (id === 'mixtoggle') {
        db.setSetting(mode, db.getSetting(mode) === '0' ? '1' : '0');
        return handleCallback({ id: '0', data: 'menu:mix', message: { chat: { id: chatId } }, from: cb.from });
      }
      if (id === 'mixapi') {
        return reply(chatId, '🎉 API Purchase koyta jabe select koro:', { reply_markup: { inline_keyboard: [
          [10, 25, 50, 75].map((n) => ({ text: `${n}%`, callback_data: `menu:mixapipct:${n}`, style: 'success' })),
          [{ text: '⬅️ Mix', callback_data: 'menu:mix' }]] } });
      }
      if (id === 'mixapipct') {
        db.setSetting('mix_api_pct', mode);
        return handleCallback({ id: '0', data: 'menu:mix', message: { chat: { id: chatId } }, from: cb.from });
      }
      if (id === 'mixrate') return rateScreen(chatId, 'mix', '🔀 Mix Post — koy dine koyta?');
      if (id === 'api') return rateScreen(chatId, 'api', '🎉 API Purchase Post — koy dine koyta?');
      if (id === 'fetchx') {
        try {
          await reply(chatId, '⏳ Fetching products from store API…');
          const products = await fetchProducts(config);
          const { draft } = createDraftFromProducts(db, config, products, 'store-api', { includeDeposits: true });
          await showPreview(chatId, draft);
        } catch (e) { await reply(chatId, `❌ ${e.message}`); }
        return;
      }
      if (id === 'sample') {
        return reply(chatId, '👀 Kiser sample chao select koro:', { reply_markup: { inline_keyboard: [
          [{ text: '💰 Deposit Sample', callback_data: 'menu:sampledeposit', style: 'success' }],
          [{ text: '🛍 Purchase Sample', callback_data: 'menu:samplepurchase', style: 'primary' }],
          [{ text: '🎉 API Purchase Sample', callback_data: 'menu:sampleapi', style: 'success' }],
          [{ text: '🔀 Mix Sample', callback_data: 'menu:samplemix', style: 'primary' }],
          backRow] } });
      }
      if (id === 'samplemix') {
        const pick = ['sampledeposit', 'samplepurchase', 'sampleapi'][Math.floor(Math.random() * 3)];
        return handleCallback({ id: '0', data: `menu:${pick}`, message: { chat: { id: chatId } }, from: cb.from });
      }
      if (id === 'sampleapi') {
        try {
          const { formatApiPost } = require('./generator');
          const products = (await fetchProducts(config)).filter((p) => p.image);
          const p = products[Math.floor(Math.random() * products.length)];
          const text = formatApiPost({ product: p.name }, config);
          const buttons = { reply_markup: { inline_keyboard: [[
            { text: '🚀 Open in App', url: config.miniAppUrl || 'https://t.me/AIToolsBDStoreBot?startapp', style: 'success' },
            { text: '🛒 Buy in Bot', url: config.buyUrl || 'https://t.me/AIToolsBDStoreBot', style: 'primary' },
          ]] } };
          const targets = [chatId, ...db.channels(true).map((c) => c.id)];
          let sent = 0;
          for (const t of targets) { try { await tg.sendPhoto(t, p.image, text, buttons); sent += 1; } catch { try { await tg.sendMessage(t, text, buttons); sent += 1; } catch {} } }
          await reply(chatId, `✅ API sample sob jaygay geche: ${sent} jaygay`);
        } catch (e) { await reply(chatId, `❌ ${e.message}`); }
        return;
      }
      if (id === 'samplepurchase') {
        // One sample post exactly as it will look in the channel: photo, caption, buttons.
        try {
          const { generateIdentities, formatPost } = require('./generator');
          const products = (await fetchProducts(config)).filter((p) => p.image);
          const p = products[Math.floor(Math.random() * products.length)];
          // Same name that deposited buys next: reuse the sample deposit identity once.
          const savedBuyer = db.getSetting('sample_buyer');
          const savedId = db.getSetting('sample_user_id');
          const [identity] = savedBuyer && savedId
            ? [{ buyer: savedBuyer, userId: savedId }]
            : generateIdentities(1, db.usedUserIds());
          db.setSetting('sample_buyer', ''); db.setSetting('sample_user_id', '');
          const text = formatPost({ product: p.name, price: p.price, ...identity }, config);
          const buttons = { reply_markup: { inline_keyboard: [[
            { text: '🚀 Open in App', url: config.miniAppUrl || 'https://t.me/AIToolsBDStoreBot?startapp', style: 'success' },
            { text: '🛒 Buy in Bot', url: config.buyUrl || 'https://t.me/AIToolsBDStoreBot', style: 'primary' },
          ]] } };
          const targets = [chatId, ...db.channels(true).map((c) => c.id)];
          let sent = 0;
          for (const t of targets) {
            try { await tg.sendPhoto(t, p.image, text, buttons); sent += 1; }
            catch { try { await tg.sendMessage(t, text, buttons); sent += 1; } catch {} }
          }
          await reply(chatId, `✅ Sample sob jaygay geche: ${sent} jaygay (channel ${db.channels(true).length}ta)`);
        } catch (e) { await reply(chatId, `❌ ${e.message}`); }
        return;
      }
      if (id === 'sampledeposit') {
        try {
          const { generateIdentities, formatDepositPost, randomDepositAmount } = require('./generator');
          const [identity] = generateIdentities(1, db.usedUserIds());
          db.setSetting('sample_buyer', identity.buyer);
          db.setSetting('sample_user_id', identity.userId);
          const text = formatDepositPost({ amount: randomDepositAmount(), ...identity }, config);
          const buttons = { reply_markup: { inline_keyboard: [[
            { text: '🚀 Open in App', url: config.miniAppUrl || 'https://t.me/AIToolsBDStoreBot?startapp', style: 'success' },
            { text: '🛒 Buy in Bot', url: config.buyUrl || 'https://t.me/AIToolsBDStoreBot', style: 'primary' },
          ]] } };
          const targets = [chatId, ...db.channels(true).map((c) => c.id)];
          let sent = 0;
          for (const t of targets) { try { await tg.sendPhoto(t, config.depositImageUrl, text, buttons); sent += 1; } catch { try { await tg.sendMessage(t, text, buttons); sent += 1; } catch {} } }
          await reply(chatId, `✅ Deposit sample sob jaygay geche: ${sent} jaygay`);
        } catch (e) { await reply(chatId, `❌ ${e.message}`); }
        return;
      }
      if (id === 'deposit') {
        const { draft } = createDepositDraft(db, config, 1);
        await showPreview(chatId, draft);
        return;
      }
      return showAdminPanel(chatId);
    }
    if (action === 'cancel') {
      const d = db.getDraft(id);
      if (d && d.status === 'draft') db.setDraftStatus(id, 'cancelled');
      await ack('Cancelled'); return reply(chatId, '❌ Draft cancelled. Nothing published.');
    }
    if (action === 'edit') {
      const draft = db.listDrafts(50).map((d) => db.getDraft(d.id)).find((d) => d?.posts.some((p) => p.id === id));
      if (!draft || draft.status !== 'draft') { await ack('Not editable'); return; }
      db.setAdminState(cb.from.id, 'edit', draft.id, id);
      await ack('Send the new post text');
      return reply(chatId, '✏️ Send the full replacement text for this post (or /cancel).');
    }
    if (action === 'publish') {
      await ack('Publishing started…');
      const label = resolveDelay(mode, config).label;
      await reply(chatId, `🚀 Publishing started — posts will go ${label}, not all at once. I will message you when done.`);
      // Background: gaps can take minutes; keep the bot responsive.
      publishDraft(db, tg, id, { mode, config }).then((r) => {
        if (r.alreadyPublished) return reply(chatId, 'ℹ️ Already published — nothing sent again.');
        return reply(chatId, `Done: ✅ sent ${r.sent}, ❌ failed ${r.failed}${r.skipped ? `, ⏭ already sent ${r.skipped}` : ''} (status: ${r.status})` +
          (r.errors.length ? `\nErrors:\n${[...new Set(r.errors)].slice(0, 5).join('\n')}` : '') +
          (r.failed ? '\nTap Publish again to retry only the failed ones.' : ''));
      }).catch((e) => reply(chatId, `❌ ${e.message}`));
      return;
    }
  }

  // Mini App menu button next to the message box, like other bots: "Open App".
  tg.call('setChatMenuButton', {
    menu_button: { type: 'web_app', text: 'Open App', web_app: { url: appUrl } },
  }).then(() => console.log('Menu button set: Open App ->', appUrl))
    .catch((e) => console.error('setChatMenuButton failed:', e.message));

  let offset = Number(db.getSetting('tg_offset') || 0);
  (async () => {
    console.log('Telegram bot polling started.');
    for (;;) {
      try {
        const updates = await tg.call('getUpdates', { offset, timeout: 30, allowed_updates: ['message', 'callback_query', 'my_chat_member'] });
        for (const u of updates) {
          offset = u.update_id + 1; db.setSetting('tg_offset', offset);
          try {
            if (u.my_chat_member) {
              const m = u.my_chat_member;
              if (['channel','supergroup'].includes(m.chat.type)) {
                if (m.new_chat_member.status === 'administrator') {
                  db.addChannel(m.chat.id, m.chat.title || m.chat.username || '');
                  console.log('Channel auto-added:', m.chat.title, m.chat.id);
                  for (const adminId of config.adminIds || []) await reply(adminId, `✅ Channel auto add hoise: ${m.chat.title || m.chat.id}\nEkhon auto post ei channel-e jabe.`).catch(()=>{});
                } else if (['left','kicked'].includes(m.new_chat_member.status)) {
                  db.removeChannel?.(m.chat.id);
                }
              }
            } else if (u.callback_query) {
              if (isAdmin(u.callback_query.from.id)) await handleCallback(u.callback_query);
              else await tg.call('answerCallbackQuery', { callback_query_id: u.callback_query.id, text: 'Admin only.' }).catch(() => {});
            } else if (u.message) {
              if (!isAdmin(u.message.from?.id)) {
                if (u.message.chat.type === 'private') await reply(u.message.chat.id, '⛔ Admin only.');
                continue;
              }
              if (u.message.document) await handleDocument(u.message);
              else if (u.message.text) await handleText(u.message);
            }
          } catch (e) { console.error('update failed:', e.message); }
        }
      } catch (e) {
        console.error('polling error:', e.message);
        await sleep(e.code === 409 ? 10000 : 3000); // 409 = another instance polling
      }
    }
  })();
}
module.exports = { startBot };

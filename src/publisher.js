'use strict';
const { sleep } = require('./telegram');

// Delay modes chosen at publish time. 'random' = random gap between
// config.delayMinSeconds and config.delayMaxSeconds (default 30s–5min).
function resolveDelay(mode, config = {}) {
  const min = config.delayMinSeconds ?? 30;
  const max = Math.max(min, config.delayMaxSeconds ?? 300);
  switch (mode) {
    case '30s': return { minMs: 30_000, maxMs: 30_000, label: 'every 30 seconds' };
    case '1m': return { minMs: 60_000, maxMs: 60_000, label: 'every 1 minute' };
    case '5m': return { minMs: 300_000, maxMs: 300_000, label: 'every 5 minutes' };
    case 'instant': return { minMs: 0, maxMs: 0, label: 'instantly' };
    default: return { minMs: min * 1000, maxMs: max * 1000, label: `random ${min}s–${max}s apart` };
  }
}

// Publishes every post of a draft to every enabled channel, waiting a
// (random) gap between posts — never all at once unless mode='instant'.
// Idempotent: a (post, channel) pair already recorded as sent is never
// re-sent, so retrying a partial/failed draft only fills the gaps.
async function publishDraft(db, tg, draftId, opts = {}) {
  const delay = opts.delay || resolveDelay(opts.mode, opts.config);
  const sleepFn = opts.sleepFn || sleep;
  const random = opts.random || Math.random;
  const channels = db.channels(true);
  if (!channels.length) throw new Error('No channel configured. Add one first (/addchannel @yourchannel).');
  const before = db.getDraft(draftId);
  if (!before) throw new Error('Draft not found.');
  if (before.status === 'published') return { alreadyPublished: true, sent: 0, failed: 0, skipped: 0 };
  if (before.status === 'cancelled') throw new Error('This draft was cancelled.');
  if (!db.claimDraft(draftId)) throw new Error('This draft is already being published.');

  let sent = 0, failed = 0, skipped = 0, firstPost = true;
  const errors = [];
  try {
    for (const post of before.posts) {
      const alreadyEverywhere = channels.every((ch) => db.delivery(post.id, ch.id)?.status === 'sent');
      if (!firstPost && !alreadyEverywhere && delay.maxMs > 0) {
        const waitMs = Math.round(delay.minMs + random() * (delay.maxMs - delay.minMs));
        opts.onWait?.(waitMs, post);
        await sleepFn(waitMs);
      }
      firstPost = false;
      for (const ch of channels) {
        if (db.delivery(post.id, ch.id)?.status === 'sent') { skipped++; continue; }
        try {
          // Same buttons as the store channel posts: green Open in App, blue Buy in Bot.
          const mkButtons = (styled) => ({ reply_markup: { inline_keyboard: [[
            { text: '🚀 Open in App', url: opts.config?.miniAppUrl || 'https://t.me/AIToolsBDStoreBot?startapp', ...(styled ? { style: 'success' } : {}) },
            { text: '🛒 Buy in Bot', url: opts.config?.buyUrl || 'https://t.me/AIToolsBDStoreBot', ...(styled ? { style: 'primary' } : {}) },
          ]] } });
          const send = (buttons, asText = false) => (post.image_url && tg.sendPhoto && !asText)
            ? tg.sendPhoto(ch.id, post.image_url, post.text, buttons)
            : tg.sendMessage(ch.id, post.text, buttons);
          let msg;
          try {
            msg = await send(mkButtons(true));
          } catch (e) {
            if (e.code === 429 && e.retryAfter) { // rate limited: wait once, retry once
              await sleepFn(Math.min(e.retryAfter, 60) * 1000);
              msg = await send(mkButtons(true));
            } else {
              // Older Bot API may reject button style; photo may fail too. Retry plain, then text.
              try { msg = await send(mkButtons(false)); }
              catch { msg = await send(mkButtons(false), true); }
            }
          }
          db.recordDelivery(post.id, ch.id, 'sent', msg.message_id, null);
          sent++;
        } catch (e) {
          db.recordDelivery(post.id, ch.id, 'failed', null, e.message);
          failed++; errors.push(`${ch.id}: ${e.message}`);
        }
        await sleepFn(350); // stay well under Telegram flood limits
      }
      opts.onProgress?.({ sent, failed, skipped, total: before.posts.length });
    }
  } finally {
    const d = db.getDraft(draftId);
    const total = d.posts.length * channels.length;
    const sentTotal = d.deliveries.filter((x) => x.status === 'sent').length;
    db.setDraftStatus(draftId, sentTotal >= total ? 'published' : sentTotal > 0 ? 'partial' : 'failed');
  }
  return { sent, failed, skipped, errors, status: db.getDraft(draftId).status };
}
module.exports = { publishDraft, resolveDelay };

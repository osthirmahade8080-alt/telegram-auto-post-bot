'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

class Db {
  constructor(file) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS channels(
        id TEXT PRIMARY KEY, title TEXT DEFAULT '', enabled INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE IF NOT EXISTS drafts(
        id TEXT PRIMARY KEY, source TEXT, status TEXT DEFAULT 'draft',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP, published_at TEXT);
      CREATE TABLE IF NOT EXISTS posts(
        id TEXT PRIMARY KEY, draft_id TEXT REFERENCES drafts(id), idx INTEGER,
        product TEXT, price TEXT, buyer TEXT, user_id TEXT, text TEXT,
        content_hash TEXT, image_url TEXT);
      CREATE TABLE IF NOT EXISTS deliveries(
        post_id TEXT, channel_id TEXT, status TEXT, message_id INTEGER,
        error TEXT, attempts INTEGER DEFAULT 0, updated_at TEXT,
        PRIMARY KEY(post_id, channel_id));
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
      CREATE TABLE IF NOT EXISTS admin_state(
        admin_id TEXT PRIMARY KEY, mode TEXT, draft_id TEXT, post_id TEXT);
    `);
    const cols = this.db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
    if (!cols.includes('image_url')) this.db.exec('ALTER TABLE posts ADD COLUMN image_url TEXT');
  }
  getSetting(k) { return this.db.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value; }
  setSetting(k, v) { this.db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, String(v)); }

  addChannel(id, title = '') {
    this.db.prepare('INSERT INTO channels(id,title,enabled) VALUES(?,?,1) ON CONFLICT(id) DO UPDATE SET title=excluded.title, enabled=1').run(String(id), title);
  }
  toggleChannel(id) { return this.db.prepare('UPDATE channels SET enabled=CASE WHEN enabled=1 THEN 0 ELSE 1 END WHERE id=?').run(String(id)).changes; }
  removeChannel(id) { return this.db.prepare('DELETE FROM channels WHERE id=?').run(String(id)).changes; }
  channels(enabledOnly = false) {
    return this.db.prepare(`SELECT * FROM channels ${enabledOnly ? 'WHERE enabled=1' : ''} ORDER BY created_at`).all();
  }
  usedUserIds() {
    return new Set(this.db.prepare('SELECT user_id FROM posts').all().map((r) => r.user_id));
  }
  createDraft(source, items) { // items: {product,price,buyer,userId,text}
    const id = crypto.randomUUID().slice(0, 8);
    const ins = this.db.prepare('INSERT INTO posts(id,draft_id,idx,product,price,buyer,user_id,text,content_hash,image_url) VALUES(?,?,?,?,?,?,?,?,?,?)');
    this.db.exec('BEGIN');
    try {
      this.db.prepare('INSERT INTO drafts(id,source) VALUES(?,?)').run(id, source);
      items.forEach((it, i) => ins.run(crypto.randomUUID().slice(0, 8), id, i, it.product, it.price, it.buyer, it.userId, it.text,
        crypto.createHash('sha256').update(it.text).digest('hex'), it.image || null));
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
    return this.getDraft(id);
  }
  getDraft(id) {
    const draft = this.db.prepare('SELECT * FROM drafts WHERE id=?').get(id);
    if (!draft) return null;
    draft.posts = this.db.prepare('SELECT * FROM posts WHERE draft_id=? ORDER BY idx').all(id);
    draft.deliveries = this.db.prepare(
      'SELECT d.* FROM deliveries d JOIN posts p ON p.id=d.post_id WHERE p.draft_id=?').all(id);
    return draft;
  }
  sentCount() {
    return this.db.prepare("SELECT COUNT(*) AS n FROM deliveries WHERE status='sent'").get().n;
  }
  listDrafts(limit = 30) {
    return this.db.prepare(`SELECT d.*,
      (SELECT COUNT(*) FROM posts p WHERE p.draft_id=d.id) AS post_count,
      (SELECT COUNT(*) FROM deliveries x JOIN posts p ON p.id=x.post_id WHERE p.draft_id=d.id AND x.status='sent') AS sent_count,
      (SELECT COUNT(*) FROM deliveries x JOIN posts p ON p.id=x.post_id WHERE p.draft_id=d.id AND x.status='failed') AS failed_count
      FROM drafts d ORDER BY d.created_at DESC LIMIT ?`).all(limit);
  }
  updatePostText(postId, text) {
    return this.db.prepare('UPDATE posts SET text=?, content_hash=? WHERE id=?')
      .run(text, crypto.createHash('sha256').update(text).digest('hex'), postId).changes;
  }
  setDraftStatus(id, status) {
    const extra = status === 'published' ? ", published_at=CURRENT_TIMESTAMP" : '';
    this.db.prepare(`UPDATE drafts SET status=?${extra} WHERE id=?`).run(status, id);
  }
  // Atomically claim a draft for publishing; false if already claimed/published/cancelled.
  claimDraft(id) {
    return this.db.prepare("UPDATE drafts SET status='publishing' WHERE id=? AND status IN ('draft','partial','failed')").run(id).changes === 1;
  }
  recordDelivery(postId, channelId, status, messageId, error) {
    this.db.prepare(`INSERT INTO deliveries(post_id,channel_id,status,message_id,error,attempts,updated_at)
      VALUES(?,?,?,?,?,1,CURRENT_TIMESTAMP)
      ON CONFLICT(post_id,channel_id) DO UPDATE SET status=excluded.status,
        message_id=excluded.message_id, error=excluded.error,
        attempts=deliveries.attempts+1, updated_at=CURRENT_TIMESTAMP`)
      .run(postId, String(channelId), status, messageId ?? null, error ?? null);
  }
  delivery(postId, channelId) {
    return this.db.prepare('SELECT * FROM deliveries WHERE post_id=? AND channel_id=?').get(postId, String(channelId));
  }
  setAdminState(adminId, mode, draftId, postId) {
    this.db.prepare('INSERT INTO admin_state(admin_id,mode,draft_id,post_id) VALUES(?,?,?,?) ON CONFLICT(admin_id) DO UPDATE SET mode=excluded.mode,draft_id=excluded.draft_id,post_id=excluded.post_id')
      .run(String(adminId), mode, draftId || null, postId || null);
  }
  adminState(adminId) { return this.db.prepare('SELECT * FROM admin_state WHERE admin_id=?').get(String(adminId)); }
  clearAdminState(adminId) { this.db.prepare('DELETE FROM admin_state WHERE admin_id=?').run(String(adminId)); }
}
module.exports = { Db };

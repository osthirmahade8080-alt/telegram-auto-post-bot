'use strict';
class TelegramError extends Error {
  constructor(message, { code, retryAfter } = {}) { super(message); this.code = code; this.retryAfter = retryAfter; }
}
class Telegram {
  constructor(token) { this.token = token; this.base = `https://api.telegram.org/bot${token}`; }
  async call(method, params = {}) {
    let res;
    try {
      res = await fetch(`${this.base}/${method}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      });
    } catch (e) { throw new TelegramError(`Network error calling ${method}: ${e.message}`); }
    const data = await res.json().catch(() => ({}));
    if (!data.ok) {
      throw new TelegramError(data.description || `Telegram HTTP ${res.status}`, {
        code: data.error_code, retryAfter: data.parameters?.retry_after,
      });
    }
    return data.result;
  }
  sendMessage(chatId, text, extra = {}) { return this.call('sendMessage', { chat_id: chatId, text, ...extra }); }
  sendPhoto(chatId, photo, caption, extra = {}) { return this.call('sendPhoto', { chat_id: chatId, photo, caption, ...extra }); }
  async downloadTextFile(fileId) {
    const file = await this.call('getFile', { file_id: fileId });
    const res = await fetch(`https://api.telegram.org/file/bot${this.token}/${file.file_path}`);
    if (!res.ok) throw new TelegramError(`File download failed (HTTP ${res.status})`);
    const text = await res.text();
    if (text.length > 200_000) throw new TelegramError('File too large (max ~200 KB of text).');
    return text;
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
module.exports = { Telegram, TelegramError, sleep };

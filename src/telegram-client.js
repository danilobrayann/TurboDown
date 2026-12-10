'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Cliente Telegram nativo sem dependências externas.
 * Utiliza a API oficial de bots do Telegram (HTTPS/fetch) para evitar bugs de empacotamento
 * com módulos legados (node-telegram-bot-api, request, call-bind-apply-helpers).
 */
class TelegramClient {
  constructor(token) {
    this.token = String(token || '').trim();
    this.baseUrl = `https://api.telegram.org/bot${this.token}`;
    this.polling = false;
    this.pollingTimer = null;
    this.textHandlers = [];
    this.docHandlers = [];
    this.mediaHandlers = [];
    this.lastUpdateId = 0;
  }

  async getMe() {
    const res = await fetch(`${this.baseUrl}/getMe`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.description || 'Falha ao conectar com o Telegram');
    return data.result;
  }

  async sendMessage(chatId, text) {
    const res = await fetch(`${this.baseUrl}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: String(chatId), text: String(text) })
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.description || 'Falha ao enviar mensagem');
    return data.result;
  }

  async sendVideo(chatId, filePath, options = {}) {
    return this._sendFile('sendVideo', 'video', chatId, filePath, options);
  }

  async sendAudio(chatId, filePath, options = {}) {
    return this._sendFile('sendAudio', 'audio', chatId, filePath, options);
  }

  async sendDocument(chatId, filePath, options = {}) {
    return this._sendFile('sendDocument', 'document', chatId, filePath, options);
  }

  async getFile(fileId) {
    const res = await fetch(`${this.baseUrl}/getFile?file_id=${encodeURIComponent(fileId)}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.description || 'Falha ao obter arquivo');
    return data.result;
  }

  fileDownloadUrl(filePath) {
    return `https://api.telegram.org/file/bot${this.token}/${filePath}`;
  }

  // Reenvia um documento já existente no Telegram (por file_id) — sem upload
  async sendDocumentById(chatId, fileId, options = {}) {
    const body = { chat_id: String(chatId), document: fileId };
    if (options.caption) body.caption = String(options.caption).slice(0, 1024);
    const res = await fetch(`${this.baseUrl}/sendDocument`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.description || 'Falha ao enviar documento');
    return data.result;
  }

  async deleteMessage(chatId, messageId) {
    const res = await fetch(`${this.baseUrl}/deleteMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: String(chatId), message_id: Number(messageId) })
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.description || 'Falha ao deletar mensagem');
    return data.result;
  }

  async _sendFile(endpoint, fieldName, chatId, filePath, options = {}) {
    const fileName = options.filename || path.basename(filePath);
    const fileSize = fs.statSync(filePath).size;
    const boundary = `----TD${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    const caption = options.caption ? String(options.caption).slice(0, 1024) : '';

    // Multipart manual — ordem: chat_id, caption, arquivo por último
    const headLines = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="chat_id"',
      '',
      String(chatId)
    ];
    if (caption) {
      headLines.push(
        `--${boundary}`,
        'Content-Disposition: form-data; name="caption"',
        '',
        caption
      );
    }
    // Thumbnail (sendVideo/sendAudio aceitam campo "thumb")
    let thumbBuf = null;
    if (options.thumb && fs.existsSync(options.thumb)) {
      try { thumbBuf = fs.readFileSync(options.thumb); } catch (_) {}
    }
    const parts = [Buffer.from(headLines.join('\r\n'), 'utf8')];
    if (thumbBuf) {
      parts.push(Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="thumb"; filename="thumb.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`, 'utf8'));
      parts.push(thumbBuf);
      parts.push(Buffer.from('\r\n', 'utf8'));
    }
    parts.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${fileName.replace(/["\r\n]/g, '')}"\r\nContent-Type: application/octet-stream\r\n\r\n`, 'utf8'));
    const head = Buffer.concat(parts);
    const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
    const total = head.length + fileSize + tail.length;

    const url = new URL(`${this.baseUrl}/${endpoint}`);
    const https = require('https');

    return new Promise((resolve, reject) => {
      const req = https.request({
        hostname: url.hostname,
        path: url.pathname,
        method: 'POST',
        headers: {
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': total
        }
      }, (res) => {
        let body = '';
        res.on('data', (c) => { body += c; });
        res.on('end', () => {
          try {
            if (!body) return reject(new Error(`Resposta vazia do Telegram (HTTP ${res.statusCode})`));
            const data = JSON.parse(body);
            if (!data.ok) return reject(new Error(data.description || `Falha ao enviar ${fieldName}`));
            resolve(data.result);
          } catch (e) { reject(e); }
        });
      });
      req.on('error', reject);
      req.setTimeout(10 * 60 * 1000, () => { req.destroy(new Error('Timeout no upload')); });

      let sent = head.length;
      const report = () => {
        if (options.onProgress) options.onProgress(Math.min(sent, total), total);
      };
      req.write(head);
      report();
      const stream = fs.createReadStream(filePath);
      stream.on('data', (chunk) => {
        sent += chunk.length;
        if (!req.write(chunk)) stream.pause();
        report();
      });
      req.on('drain', () => stream.resume());
      stream.on('end', () => { req.write(tail); req.end(); });
      stream.on('error', reject);
    });
  }

  onText(regex, callback) {
    this.textHandlers.push({ regex, callback });
  }

  onDocument(callback) {
    this.docHandlers.push(callback);
  }

  // Dispara pra qualquer mensagem com mídia: document, photo, video, audio, voice, video_note
  onMedia(callback) {
    this.mediaHandlers.push(callback);
  }

  startPolling() {
    if (this.polling) return;
    this.polling = true;
    this._poll();
  }

  stopPolling() {
    this.polling = false;
    if (this.pollingTimer) {
      clearTimeout(this.pollingTimer);
      this.pollingTimer = null;
    }
  }

  async _poll() {
    if (!this.polling) return;
    try {
      const res = await fetch(`${this.baseUrl}/getUpdates?offset=${this.lastUpdateId + 1}&timeout=5`);
      const data = await res.json();
      if (data.ok && Array.isArray(data.result)) {
        for (const update of data.result) {
          if (update.update_id) {
            this.lastUpdateId = Math.max(this.lastUpdateId, update.update_id);
          }
          const msg = update.message;
          if (msg) {
            if (msg.text) {
              for (const { regex, callback } of this.textHandlers) {
                const match = msg.text.match(regex);
                if (match) {
                  callback(msg, match);
                }
              }
            }
            if (msg.document) {
              for (const callback of this.docHandlers) {
                try { callback(msg); } catch (_) {}
              }
            }
            if (msg.document || msg.photo || msg.video || msg.audio || msg.voice || msg.video_note) {
              for (const callback of this.mediaHandlers) {
                try { callback(msg); } catch (_) {}
              }
            }
          }
        }
      }
    } catch (_) {}

    if (this.polling) {
      this.pollingTimer = setTimeout(() => this._poll(), 1500);
    }
  }
}

module.exports = { TelegramClient };

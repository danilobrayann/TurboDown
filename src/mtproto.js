'use strict';
// ===== Nuvem 2 — conta de usuário via MTProto (GramJS) =====
// Login por QR code ou telefone+código. Indexa mídia dos chats escolhidos.
const { TelegramClient } = require('telegram');
const { StringSession } = require('telegram/sessions');
const { Api } = require('telegram/tl');
const fs = require('fs');
const path = require('path');

let client = null;
let sessionString = '';
let cloudChat = null;      // { id, title, type } — chat escolhido como nuvem
let indexCache = null;     // entradas indexadas do chat nuvem
let storeRef = null;
let askUser = null;        // fn(tipo, dados) => Promise<resposta> — bridge pro renderer
const entityCache = new Map(); // id -> inputEntity (em memória)

const SESSION_KEY = 'mtproto.session';
const CREDS_KEYS = { apiId: 'mtproto.apiId', apiHash: 'mtproto.apiHash' };
const CLOUD_KEY = 'mtproto.cloudChat';
const INDEX_KEY = 'mtproto.index';

// Credenciais públicas do app (my.telegram.org) — usuário pode sobrescrever
// com as próprias via tela de login ("trocar credenciais").
const DEFAULT_CREDS = { apiId: 38992762, apiHash: '19c82039fa7eaed1b9296af7dc3fa159' };

function init(deps) {
  storeRef = deps.store;
  askUser = deps.askUser || (async () => null);
  sessionString = storeRef.get(SESSION_KEY, '');
  cloudChat = storeRef.get(CLOUD_KEY, null);
  indexCache = storeRef.get(INDEX_KEY, null);
}

function creds() {
  const apiId = parseInt(storeRef.get(CREDS_KEYS.apiId, ''), 10);
  const apiHash = String(storeRef.get(CREDS_KEYS.apiHash, '') || '').trim();
  if (apiId && apiHash) return { apiId, apiHash };
  return DEFAULT_CREDS;
}

function getClient() {
  const c = creds();
  if (!c) throw new Error('apiId/apiHash não configurados — preencha na tela de login da Nuvem 2');
  if (!client) {
    client = new TelegramClient(new StringSession(sessionString), c.apiId, c.apiHash, {
      connectionRetries: 5
    });
  }
  return client;
}

async function ensureConnected() {
  const c = getClient();
  if (!c.connected) await c.connect();
  return c;
}

// Resolve o inputEntity do chat nuvem (cache → getEntity → scan de dialogs)
async function cloudEntity(c) {
  if (entityCache.has(cloudChat.id)) return entityCache.get(cloudChat.id);
  try {
    const e = await c.getEntity(cloudChat.id);
    entityCache.set(cloudChat.id, e);
    return e;
  } catch (_) {}
  // Fallback: varre dialogs procurando o id
  const dialogs = await c.getDialogs({ limit: 200 });
  for (const d of dialogs) {
    const id = String(d.id?.toString() || '');
    entityCache.set(id, d.inputEntity);
    if (id === cloudChat.id) return d.inputEntity;
  }
  throw new Error('Chat nuvem não encontrado — escolha outro');
}

// ── Login ────────────────────────────────────────────────────────────────────
async function login(method) {
  const c = creds();
  if (!c) throw new Error('Configure apiId e apiHash primeiro (my.telegram.org)');
  client = new TelegramClient(new StringSession(''), c.apiId, c.apiHash, { connectionRetries: 5 });
  await client.connect();

  const authParams = {
    apiId: c.apiId,
    apiHash: c.apiHash,
    onError: (err) => { throw err; },
    password: async () => {
      const pw = await askUser('password', {});
      if (!pw) throw new Error('Login cancelado');
      return pw;
    }
  };

  if (method === 'qr') {
    // client.start() sem phoneNumber cai no fluxo de BOT — pra QR de usuário
    // é preciso chamar signInUserWithQrCode diretamente
    authParams.qrCode = async ({ token }) => {
      const url = 'tg://login?token=' + Buffer.from(token).toString('base64url');
      await askUser('qr', { url });
    };
    await client.signInUserWithQrCode({ apiId: c.apiId, apiHash: c.apiHash }, authParams);
  } else {
    authParams.phoneNumber = async () => {
      const phone = await askUser('phone', {});
      if (!phone) throw new Error('Login cancelado');
      return String(phone).trim();
    };
    authParams.phoneCode = async () => {
      const code = await askUser('code', {});
      if (!code) throw new Error('Login cancelado');
      return String(code).trim();
    };
    await client.start(authParams);
  }
  sessionString = client.session.save();
  storeRef.set(SESSION_KEY, sessionString);
  indexCache = null;
  return { success: true };
}

async function logout() {
  try { if (client) await client.invoke(new Api.auth.LogOut()); } catch (e) {}
  try { if (client) await client.disconnect(); } catch (e) {}
  client = null;
  sessionString = '';
  cloudChat = null;
  indexCache = null;
  entityCache.clear();
  storeRef.set(SESSION_KEY, '');
  storeRef.set(CLOUD_KEY, null);
  storeRef.set(INDEX_KEY, null);
  return { success: true };
}

async function status() {
  const hasSession = !!sessionString;
  let authorized = false;
  let me = null;
  if (hasSession) {
    try {
      const c = await ensureConnected();
      if (await c.isUserAuthorized()) {
        authorized = true;
        const u = await c.getMe();
        me = { id: String(u.id || ''), name: [u.firstName, u.lastName].filter(Boolean).join(' '), username: u.username };
      }
    } catch (e) { authorized = false; }
  }
  return { hasSession, authorized, me, hasCreds: !!creds(), cloudChat };
}

// ── Chats ────────────────────────────────────────────────────────────────────
async function listChats() {
  const c = await ensureConnected();
  const dialogs = await c.getDialogs({ limit: 200 });
  const out = [];
  for (const d of dialogs) {
    const id = String(d.id?.toString() || '');
    if (!id) continue;
    entityCache.set(id, d.inputEntity);
    out.push({
      id,
      title: d.title || d.name || 'Chat',
      type: d.isChannel ? 'channel' : d.isGroup ? 'group' : 'private',
      unread: d.unreadCount || 0
    });
  }
  return out;
}

async function setCloudChat(chat) {
  cloudChat = chat || null;
  indexCache = null;
  storeRef.set(CLOUD_KEY, cloudChat);
  return { success: true, cloudChat };
}

// ── Indexação de mídia do chat nuvem ─────────────────────────────────────────
function photoSize(d) {
  const sizes = d && d.sizes;
  if (!sizes || !sizes.length) return 0;
  return Math.max(...sizes.map(s => s.size || 0));
}

function msgToEntry(m, chatTitle) {
  const media = m.document || m.photo || m.video;
  if (!media) return null;
  const isPhoto = !!m.photo;
  const attrName = m.document && m.document.attributes
    ? m.document.attributes.find(a => a.className === 'DocumentAttributeFilename')?.fileName : null;
  const name = attrName
    || (isPhoto ? `foto-${m.id}.jpg` : `video-${m.id}.mp4`);
  const size = m.document?.size || photoSize(media) || 0;
  return {
    id: `mt-${m.id}`,
    messageId: m.id,
    fileName: name,
    size,
    date: m.date ? m.date.getTime() : Date.now(),
    isLink: false,
    source: 'mtproto',
    chatTitle: chatTitle || '',
    mime: media.mimeType || ''
  };
}

async function getIndex(force = false) {
  if (!cloudChat) return { success: false, message: 'Nenhum chat nuvem escolhido' };
  if (indexCache && !force) return { success: true, files: indexCache, total: indexCache.length };
  const c = await ensureConnected();
  const entity = await cloudEntity(c);
  const files = [];
  for await (const m of c.iterMessages(entity, { limit: 1000 })) {
    const e = msgToEntry(m, cloudChat.title);
    if (e) files.push(e);
  }
  indexCache = files.sort((a, b) => b.date - a.date);
  storeRef.set(INDEX_KEY, indexCache);
  return { success: true, files: indexCache, total: indexCache.length };
}

async function downloadFile(id, destPath) {
  if (!cloudChat) return { success: false, message: 'Nenhum chat nuvem escolhido' };
  const c = await ensureConnected();
  const entity = await cloudEntity(c);
  const numId = parseInt(String(id).replace(/^mt-/, ''), 10);
  const msg = await c.getMessages(entity, { ids: numId });
  const message = Array.isArray(msg) ? msg[0] : msg;
  if (!message || !(message.document || message.photo || message.video)) {
    return { success: false, message: 'Mídia não encontrada nessa mensagem' };
  }
  const buffer = await c.downloadMedia(message, {});
  if (!buffer || !buffer.length) return { success: false, message: 'Download vazio' };
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buffer);
  return { success: true, path: destPath };
}

module.exports = {
  init,
  creds,
  login,
  logout,
  status,
  listChats,
  setCloudChat,
  getIndex,
  downloadFile,
  get client() { return client; }
};

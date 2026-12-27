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
const META_KEY = 'mtproto.entryMeta'; // id → { folder } — metadados que o Telegram não tem
const FOLDERS_KEY = 'mtproto.folderNames'; // pastas criadas (mesmo vazias)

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
  // Pasta virtual: uploads feitos pelo app levam "[Pasta] titulo" na legenda —
  // recupera a pasta original na indexação (vale pro índice da Nuvem 2 e pro
  // rebuild da Nuvem 1).
  const cap = typeof m.message === 'string' ? m.message : '';
  const fm = cap.match(/^\s*\[([^\]\n]{1,120})\]/);
  return {
    id: `mt-${m.id}`,
    messageId: m.id,
    fileName: name,
    size,
    date: m.date ? m.date.getTime() : Date.now(),
    isLink: false,
    source: 'mtproto',
    chatTitle: chatTitle || '',
    mime: media.mimeType || '',
    folder: fm ? fm[1].trim() : ''
  };
}

async function getIndex(force = false) {
  if (!cloudChat) return { success: false, message: 'Nenhum chat nuvem escolhido' };
  if (indexCache && !force) return { success: true, files: indexCache, total: indexCache.length };
  const c = await ensureConnected();
  const entity = await cloudEntity(c);
  const files = [];
  // Sem limite: varre o histórico inteiro do grupo (antes parava em 1000).
  // Em grupos muito grandes a 1ª indexação demora — o cache em INDEX_KEY
  // evita repetir a varredura nas próximas aberturas.
  for await (const m of c.iterMessages(entity)) {
    const e = msgToEntry(m, cloudChat.title);
    if (e) files.push(e);
  }
  indexCache = files.sort((a, b) => b.date - a.date);
  applyMeta(indexCache);
  storeRef.set(INDEX_KEY, indexCache);
  return { success: true, files: indexCache, total: indexCache.length };
}

// Mescla metadados locais (pastas virtuais) nas entradas do índice
function entryMeta() {
  return storeRef.get(META_KEY, {}) || {};
}
function applyMeta(files) {
  const meta = entryMeta();
  for (const f of files) {
    const m = meta[f.id];
    if (m && m.folder !== undefined) f.folder = m.folder;
  }
  return files;
}
function saveMeta(meta) { storeRef.set(META_KEY, meta); }

// Baixa uma mensagem direto pra arquivo em disco (streaming — não carrega na RAM)
async function downloadFileTo(id, destPath, onProgress) {
  if (!cloudChat) return { success: false, message: 'Nenhum chat nuvem escolhido' };
  const c = await ensureConnected();
  const entity = await cloudEntity(c);
  const numId = parseInt(String(id).replace(/^mt-/, ''), 10);
  const msg = await c.getMessages(entity, { ids: numId });
  const message = Array.isArray(msg) ? msg[0] : msg;
  if (!message || !(message.document || message.photo || message.video)) {
    return { success: false, message: 'Mídia não encontrada nessa mensagem' };
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  await c.downloadMedia(message, {
    outputFile: destPath,
    progressCallback: onProgress
      ? (done, total) => { try { onProgress(done, total); } catch (_) {} }
      : undefined
  });
  return { success: true, path: destPath };
}

async function downloadFile(id, destPath) {
  return downloadFileTo(id, destPath);
}

// ── Stream por range (reprodução direta na nuvem) ────────────────────────────
// Lê um trecho [start, end] (bytes, inclusivo) da mídia de uma mensagem via
// upload.getFile em chunks de 512KB. Retorna { data: Buffer, total, mime }.
// Só documentos (vídeo/áudio/arquivo) — fotos usam downloadFileTo.
const MT_CHUNK = 512 * 1024;
async function fetchMediaRange(id, start, end) {
  if (!cloudChat) return null;
  const c = await ensureConnected();
  const entity = await cloudEntity(c);
  const numId = parseInt(String(id).replace(/^mt-/, ''), 10);
  const msg = await c.getMessages(entity, { ids: numId });
  const message = Array.isArray(msg) ? msg[0] : msg;
  const doc = message && message.document;
  if (!doc || doc.size == null) return null;
  const location = new Api.InputDocumentFileLocation({
    id: doc.id,
    accessHash: doc.accessHash,
    fileReference: doc.fileReference,
    thumbSize: ''
  });
  const total = doc.size;
  const out = [];
  for (let off = start; off <= end; off += MT_CHUNK) {
    const limit = Math.min(MT_CHUNK, end - off + 1);
    const r = await c.invoke(new Api.upload.GetFile({ location, offset: off, limit }));
    if (!r || r.className !== 'upload.file' || !r.bytes) return null;
    const bytes = Buffer.from(r.bytes);
    out.push(bytes);
    if (bytes.length < limit) break;
  }
  return { data: Buffer.concat(out), total, mime: doc.mimeType || '' };
}

// ── Upload ───────────────────────────────────────────────────────────────────
async function uploadFile(filePath, { caption = '', onProgress } = {}) {
  if (!cloudChat) return { success: false, message: 'Nenhum chat nuvem escolhido' };
  if (!filePath || !fs.existsSync(filePath)) return { success: false, message: 'Arquivo não encontrado' };
  const c = await ensureConnected();
  const entity = await cloudEntity(c);
  const fileName = path.basename(filePath);
  const sent = await c.sendFile(entity, {
    file: filePath,
    caption: String(caption || '').slice(0, 1024) || undefined,
    progressCallback: onProgress
      ? (done, total) => { try { onProgress(done, total); } catch (_) {} }
      : undefined
  });
  // Indexa a mensagem enviada na hora (sem esperar re-scan)
  const entry = msgToEntry(sent, cloudChat.title);
  if (entry) {
    entry.folder = '';
    if (!indexCache) indexCache = [];
    indexCache.unshift(entry);
    indexCache = indexCache.slice(0, 2000);
    storeRef.set(INDEX_KEY, indexCache);
  }
  return { success: true, entry };
}

// ── Exclusão ─────────────────────────────────────────────────────────────────
async function deleteFiles(ids) {
  if (!cloudChat) return { success: false, message: 'Nenhum chat nuvem escolhido' };
  const c = await ensureConnected();
  const entity = await cloudEntity(c);
  const nums = (ids || []).map(id => parseInt(String(id).replace(/^mt-/, ''), 10)).filter(n => !isNaN(n));
  if (!nums.length) return { success: false, message: 'Nada pra excluir' };
  await c.deleteMessages(entity, nums);
  const gone = new Set((ids || []).map(String));
  if (indexCache) indexCache = indexCache.filter(f => !gone.has(String(f.id)));
  const meta = entryMeta();
  for (const id of gone) delete meta[id];
  saveMeta(meta);
  storeRef.set(INDEX_KEY, indexCache);
  return { success: true, deleted: nums.length };
}

// ── Pastas virtuais (metadado local — Telegram não tem pastas) ────────────────
function setEntryFolder(id, folder) {
  const meta = entryMeta();
  const key = String(id);
  if (folder) meta[key] = { ...(meta[key] || {}), folder: String(folder) };
  else if (meta[key]) { delete meta[key].folder; if (!Object.keys(meta[key]).length) delete meta[key]; }
  saveMeta(meta);
  if (indexCache) {
    const f = indexCache.find(x => String(x.id) === key);
    if (f) f.folder = folder ? String(folder) : '';
    storeRef.set(INDEX_KEY, indexCache);
  }
  return { success: true };
}

function ensureFolder(name) {
  const n = String(name || '').trim().replace(/^\/+|\/+$/g, '');
  if (!n) return { success: false, message: 'Nome vazio' };
  const list = storeRef.get(FOLDERS_KEY, []);
  if (!list.includes(n)) { list.push(n); storeRef.set(FOLDERS_KEY, list); }
  return { success: true, folder: n };
}

function listFolders() {
  const set = new Set(['', ...(storeRef.get(FOLDERS_KEY, []) || [])]);
  const all = indexCache || storeRef.get(INDEX_KEY, []) || [];
  for (const f of all) if (f.folder) set.add(f.folder);
  return [...set].sort();
}

// ── Pasta sincronizada ───────────────────────────────────────────────────────
// Espelha o chat nuvem numa pasta local: baixa o que falta e sobe o que é novo.
function* walkLocal(dir, base = dir) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* walkLocal(full, base);
    else if (e.isFile()) yield { full, rel: path.relative(base, full).replace(/\\/g, '/') };
  }
}

async function syncFolder(syncDir, { onProgress } = {}) {
  if (!cloudChat) return { success: false, message: 'Nenhum chat nuvem escolhido' };
  if (!syncDir || !fs.existsSync(syncDir)) return { success: false, message: 'Pasta de sincronização inválida' };
  const idx = await getIndex(false);
  if (!idx.success) return idx;
  const files = idx.files || [];
  const prog = (type, name, pct) => { try { onProgress && onProgress({ type, name, pct }); } catch (_) {} };

  let downloaded = 0, uploaded = 0;
  const errors = [];

  // 1) Baixa o que falta (preserva a estrutura de pastas virtuais)
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const rel = path.join(...String(f.folder || '').split('/').filter(Boolean), f.fileName);
    const dest = path.join(syncDir, rel);
    prog('scan', f.fileName, Math.round((i / Math.max(files.length, 1)) * 50));
    try {
      if (fs.existsSync(dest) && fs.statSync(dest).size === (f.size || 0)) continue;
      await downloadFile(f.id, dest);
      downloaded++;
    } catch (e) { errors.push(`${f.fileName}: ${e.message}`); }
  }

  // 2) Sobe arquivos locais que ainda não estão na nuvem
  const known = new Set(files.map(f => `${String(f.folder || '')}|${f.fileName}|${f.size || 0}`));
  const locals = [...walkLocal(syncDir)];
  for (let i = 0; i < locals.length; i++) {
    const { full, rel } = locals[i];
    prog('scan', rel, 50 + Math.round((i / Math.max(locals.length, 1)) * 50));
    const parts = rel.split('/');
    const name = parts.pop();
    const folder = parts.join('/');
    const size = fs.statSync(full).size;
    if (known.has(`${folder}|${name}|${size}`)) continue;
    try {
      const r = await uploadFile(full, { caption: '' });
      if (r.success && r.entry) setEntryFolder(r.entry.id, folder);
      uploaded++;
      known.add(`${folder}|${name}|${size}`);
    } catch (e) { errors.push(`${name}: ${e.message}`); }
  }

  prog('done', '', 100);
  return { success: true, downloaded, uploaded, errors: errors.slice(0, 10) };
}

function syncDirPath() { return storeRef.get('mtproto.syncDir', ''); }
function setSyncDirPath(dir) { storeRef.set('mtproto.syncDir', String(dir || '')); return { success: true, dir }; }

// ── Contatos (usuários) — busca e envio via conta MTProto ────────────────────
// O Bot API não enxerga contatos; aqui usamos a sessão de usuário da Nuvem 2.
// peerCache guarda InputPeerUser montado na busca (precisa do accessHash).
const peerCache = new Map(); // key -> Api.InputPeerUser

async function searchContacts(q) {
  const query = String(q || '').trim();
  if (query.length < 2) return { success: true, contacts: [] };
  const c = await ensureConnected();
  const r = await c.invoke(new Api.contacts.Search({ q: query, limit: 20 }));
  const users = (r && r.users) || [];
  const out = [];
  for (const u of users) {
    if (!u.accessHash) continue; // sem hash não dá pra iniciar conversa
    const key = `u${u.id}`;
    peerCache.set(key, new Api.InputPeerUser({ userId: u.id, accessHash: u.accessHash }));
    out.push({
      key,
      name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || `user ${u.id}`,
      username: u.username ? `@${u.username}` : '',
      phone: u.phone ? `+${u.phone}` : ''
    });
  }
  return { success: true, contacts: out };
}

async function sendTextToPeer(key, text) {
  const c = await ensureConnected();
  const peer = peerCache.get(String(key));
  if (!peer) return { success: false, message: 'Contato expirado — busque de novo' };
  await c.invoke(new Api.messages.SendMessage({
    peer,
    message: String(text || '').slice(0, 4096),
    randomId: BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000)),
    noWebpage: false
  }));
  return { success: true };
}

async function sendFileToPeer(key, filePath, { caption = '' } = {}) {
  const c = await ensureConnected();
  const peer = peerCache.get(String(key));
  if (!peer) return { success: false, message: 'Contato expirado — busque de novo' };
  if (!filePath || !fs.existsSync(filePath)) return { success: false, message: 'Arquivo não encontrado' };
  await c.sendFile(peer, {
    file: filePath,
    caption: String(caption || '').slice(0, 1024) || undefined
  });
  return { success: true };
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
  downloadFileTo,
  fetchMediaRange,
  uploadFile,
  deleteFiles,
  setEntryFolder,
  ensureFolder,
  listFolders,
  syncFolder,
  syncDirPath,
  setSyncDirPath,
  searchContacts,
  sendTextToPeer,
  sendFileToPeer,
  get client() { return client; }
};

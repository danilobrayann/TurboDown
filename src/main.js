'use strict';

// Remove a flag de automação do Chromium — sites como YouTube usam
// navigator.webdriver / AutomationControlled para detectar webviews.
const { app, BrowserWindow, ipcMain, dialog, shell, session, Tray, Menu, Notification } = require('electron');
app.setName('TurboDown');
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');
const path = require('path');
const fs = require('fs');
const os = require('os');
const https = require('https');
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const Store = require('electron-store');
const { autoUpdater } = require('electron-updater');
const { isAdRequest, isTrackerRequest, isYouTubeAdStream } = require('./browser-utils');
const { DiscordRPC } = require('./discord-rpc');
const { TelegramClient } = require('./telegram-client');
const mtproto = require('./mtproto');
const QRCode = require('qrcode');
const {
  AUDIO_FORMATS,
  VIDEO_FORMATS,
  formatDownloadError,
  getFormatArgs,
  validateDownloadRequest
} = require('./download-utils');
const { parsePartName, partGroupKey, prefixSizeBytes, isTooBigError } = require('./cloud-utils');

// Keep existing preferences and downloads settings after the product rename.
const userDataPath = path.join(app.getPath('appData'), 'YouTube Desktop');
fs.mkdirSync(userDataPath, { recursive: true });
app.setPath('userData', userDataPath);

const cacheRoot = process.platform === 'win32' && process.env.LOCALAPPDATA
  ? process.env.LOCALAPPDATA
  : app.getPath('appData');
const cachePath = path.join(cacheRoot, 'TurboDown', 'Cache');
fs.mkdirSync(cachePath, { recursive: true });
app.setPath('cache', cachePath);

// ─── Electron Store ──────────────────────────────────────────────────────────
const store = new Store({
  defaults: {
    theme: {
      accentColor: '#ff4444',
      bgColor: '#0f0f1a',
      gradientEnabled: true,
      gradientAngle: 135,
      gradientColor1: '#0f0f1a',
      gradientColor2: '#1a1a2e',
      glassBlur: 12,
      glassOpacity: 0.15,
      transparencyEnabled: true,
      backgroundImage: null,
      preset: 'dark'
    },
    downloadPath: null,
    defaultFormat: '720p',
    googleShieldsEnabled: false,
    customUserAgent: null,
    speedLimit: '5M',
    proxyUrl: null,
    cookiesFromBrowser: null,
    discordPresence: true,
    discordClientId: '1574051479168487525',
    scheduledDownloads: [],
    onboardingDone: false,
    youtubeAnonymous: true,
    telegram: {
      enabled: false,
      botToken: '',
      chatId: '',
      autoUpload: false,
      deleteAfterUpload: false
    }
  }
});

let googleShieldsEnabled = store.get('googleShieldsEnabled', false);
let adBlockEnabled = store.get('adBlockEnabled', false);
let googleBlockedRequestCount = 0;
const configuredBrowserSessions = new WeakSet();

// ─── Active downloads registry ───────────────────────────────────────────────
const activeDownloads = new Map(); // downloadId → child process
const downloadJobs = new Map();

// ─── Nuvem 2 — conta de usuário via MTProto ──────────────────────────────────
// Bridge main→renderer pra perguntas interativas do login (QR, telefone, código, senha)
let mtAskResolve = null;
function mtAskUser(type, data = {}) {
  return new Promise((resolve) => {
    mtAskResolve = resolve;
    const send = async () => {
      try {
        if (type === 'qr' && data.url) {
          data.qrDataUrl = await QRCode.toDataURL(data.url, { margin: 1, width: 320 });
          delete data.url;
        }
      } catch (e) {}
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('mtproto-ask', { type, ...data });
      } else {
        mtAskResolve = null;
        resolve(null);
      }
    };
    send();
  });
}
mtproto.init({ store, askUser: mtAskUser });

ipcMain.handle('mtproto-answer', (_e, { value } = {}) => {
  if (mtAskResolve) { const r = mtAskResolve; mtAskResolve = null; r(value); }
  return { success: true };
});
ipcMain.handle('mtproto-cancel-ask', () => {
  if (mtAskResolve) { const r = mtAskResolve; mtAskResolve = null; r(null); }
  return { success: true };
});

ipcMain.handle('mtproto-status', () => mtproto.status());
ipcMain.handle('mtproto-set-creds', (_e, { apiId, apiHash } = {}) => {
  store.set('mtproto.apiId', String(apiId || '').trim());
  store.set('mtproto.apiHash', String(apiHash || '').trim());
  return { success: true };
});
ipcMain.handle('mtproto-login', async (_e, { method } = {}) => {
  try { return await mtproto.login(method === 'phone' ? 'phone' : 'qr'); }
  catch (e) { return { success: false, message: e.message }; }
});
ipcMain.handle('mtproto-logout', () => mtproto.logout());
ipcMain.handle('mtproto-list-chats', async () => {
  try { return { success: true, chats: await mtproto.listChats() }; }
  catch (e) { return { success: false, message: e.message }; }
});
ipcMain.handle('mtproto-set-cloud', (_e, { chat } = {}) => mtproto.setCloudChat(chat));
ipcMain.handle('mtproto-get-index', (_e, { force } = {}) => mtproto.getIndex(!!force));
ipcMain.handle('mtproto-download', async (_e, { id, fileName } = {}) => {
  try {
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Baixar da Nuvem 2',
      defaultPath: path.join(app.getPath('downloads'), String(fileName || 'arquivo'))
    });
    if (canceled || !filePath) return { success: false, canceled: true };
    return await mtproto.downloadFile(id, filePath);
  } catch (e) { return { success: false, message: e.message }; }
});
ipcMain.handle('mtproto-upload', async (_e, { filePaths, caption } = {}) => {
  try {
    const paths = (Array.isArray(filePaths) ? filePaths : [filePaths]).filter(Boolean);
    if (!paths.length) return { success: false, message: 'Nenhum arquivo' };
    const results = [];
    for (const fp of paths) {
      const r = await mtproto.uploadFile(fp, {
        caption,
        onProgress: (done, total) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('mtproto-upload-progress', {
              file: path.basename(fp), done, total, pct: total ? Math.round(done / total * 100) : 0
            });
          }
        }
      });
      results.push({ file: path.basename(fp), ...r });
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('mtproto-upload-progress', { file: path.basename(fp), done: 1, total: 1, pct: 100, done2: true });
    }
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('telegram-files-changed');
    return { success: results.every(r => r.success), results };
  } catch (e) { return { success: false, message: e.message }; }
});
ipcMain.handle('mtproto-delete', async (_e, { ids } = {}) => {
  try { return await mtproto.deleteFiles(ids); }
  catch (e) { return { success: false, message: e.message }; }
});
ipcMain.handle('mtproto-set-folder', (_e, { id, folder } = {}) => mtproto.setEntryFolder(id, folder));
ipcMain.handle('mtproto-list-folders', () => ({ success: true, folders: mtproto.listFolders() }));
ipcMain.handle('mtproto-ensure-folder', (_e, { name } = {}) => mtproto.ensureFolder(name));
ipcMain.handle('mtproto-pick-files', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Enviar arquivos para a Nuvem 2',
    properties: ['openFile', 'multiSelections']
  });
  return canceled ? { success: false, canceled: true } : { success: true, filePaths };
});
ipcMain.handle('mtproto-pick-dir', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Escolher pasta de sincronização da Nuvem 2',
    properties: ['openDirectory', 'createDirectory']
  });
  return canceled || !filePaths.length ? { success: false, canceled: true } : { success: true, dir: filePaths[0] };
});
ipcMain.handle('mtproto-sync-status', () => ({ success: true, dir: mtproto.syncDirPath() }));
ipcMain.handle('mtproto-set-sync-dir', (_e, { dir } = {}) => mtproto.setSyncDirPath(dir));
ipcMain.handle('mtproto-sync-now', async () => {
  const dir = mtproto.syncDirPath();
  if (!dir) return { success: false, message: 'Escolha a pasta de sincronização primeiro' };
  try {
    return await mtproto.syncFolder(dir, {
      onProgress: (p) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('mtproto-sync-progress', p);
        }
      }
    });
  } catch (e) { return { success: false, message: e.message }; }
});

// ─── Discord Rich Presence ───────────────────────────────────────────────────
let discordRpc = null;
let discordEnabled = store.get('discordPresence', false);
let discordClientId = store.get('discordClientId', null);
// Pool de asset keys do Discord (Rich Presence > Art Assets no portal dev).
// A cada abertura do app sorteia um — inclua 'mascote-*' após subir os PNGs no portal.
const DISCORD_ASSET_POOL = store.get('discordAssetPool', [
  'turbodown',
  'mascote-azul', 'mascote-celeste', 'mascote-ciano', 'mascote-verde',
  'mascote-lima', 'mascote-amarelo', 'mascote-mostarda', 'mascote-laranja',
  'mascote-coral', 'mascote-vermelho', 'mascote-vinho', 'mascote-rosa',
  'mascote-magenta', 'mascote-roxo', 'mascote-violeta'
]);
let discordAssetKey = DISCORD_ASSET_POOL.length
  ? DISCORD_ASSET_POOL[Math.floor(Math.random() * DISCORD_ASSET_POOL.length)]
  : 'turbodown';
let discordDownloadActivity = null; // { details, state }
let discordMusicActivity = null;    // { details, state, timestamps }

function ensureDiscordRpc() {
  if (!discordRpc && discordEnabled && discordClientId) {
    discordRpc = new DiscordRPC(discordClientId);
    discordRpc.connect();
  }
  return discordRpc;
}

function pushDiscordActivity() {
  const rpc = ensureDiscordRpc();
  if (!rpc) return;
  const activity = discordDownloadActivity || discordMusicActivity;
  if (!activity) {
    rpc.clearActivity();
    return;
  }
  rpc.setActivity({
    details: activity.details,
    state: activity.state,
    type: activity.type || 0,
    timestamps: activity.timestamps,
    assets: {
      large_image: activity.image || discordAssetKey,
      large_text: activity.details || 'TurboDown'
    },
    instance: false
  });
}

function updateDiscordForJob(job, data = {}) {
  if (!discordEnabled) return;
  const status = data.status || job.status;
  if (status === 'downloading' || status === 'processing' || status === 'pausing') {
    const title = job.detectedTitle || 'mídia';
    const pct = Math.round(job.lastProgress || data.percent || 0);
    discordDownloadActivity = {
      details: `Baixando: ${title}`,
      state: pct > 0 ? `${pct}%${job.totalItems > 1 ? ` · ${job.currentItem}/${job.totalItems}` : ''}` : 'Iniciando...'
    };
    pushDiscordActivity();
  } else if (['complete', 'error', 'cancelled', 'paused'].includes(status)) {
    discordDownloadActivity = null;
    pushDiscordActivity();
    if (activeDownloads.size === 0 && tray) tray.setToolTip('TurboDown');
  }
}

// ─── Telegram Bot (auto-upload de downloads) ─────────────────────────────────
let telegramBot = null;
let telegramEnabled = false;
let telegramChatId = null;
let telegramAutoUpload = false;
let telegramDeleteAfterUpload = false;
let telegramBotUsername = null;
let telegramWaitingForStart = false;
let telegramPollingTimeout = null;

function ensureTelegramBot() {
  const config = store.get('telegram') || {};
  if (!config.enabled || !config.botToken) {
    if (telegramBot) {
      telegramBot.stopPolling();
      telegramBot = null;
    }
    telegramEnabled = false;
    telegramChatId = null;
    telegramAutoUpload = false;
    telegramDeleteAfterUpload = false;
    telegramBotUsername = null;
    return null;
  }
  if (telegramBot) return telegramBot;
  try {
    telegramBot = new TelegramClient(config.botToken);
    telegramEnabled = true;
    telegramChatId = config.chatId || null;
    telegramAutoUpload = config.autoUpload;
    telegramDeleteAfterUpload = config.deleteAfterUpload;
    telegramBotUsername = config.botUsername || null;
    registerTelegramCommands(telegramBot);
    try { registerTelegramIndexRestore(telegramBot); } catch (e) { console.warn('Telegram index restore:', e); }
    try { registerTelegramFileIndexer(telegramBot); } catch (e) { console.warn('Telegram file indexer:', e); }
    telegramBot.startPolling();
    return telegramBot;
  } catch (e) {
    console.warn('Failed to initialize Telegram bot:', e);
    return null;
  }
}

// Registra/atualiza um chat conhecido (destino de "Enviar cópia")
function rememberTelegramChat(entry) {
  try {
    const list = store.get('telegram.knownChats', []);
    const i = list.findIndex(c => c.id === entry.id);
    if (i >= 0) list[i] = { ...list[i], ...entry };
    else { list.unshift(entry); if (list.length > 50) list.pop(); }
    store.set('telegram.knownChats', list);
    // Primeiro GRUPO que o bot conhece vira a nuvem principal (se ainda não houver)
    if ((entry.type === 'group' || entry.type === 'supergroup') && !store.get('telegram.chatId')) {
      store.set('telegram.chatId', entry.id);
      store.set('telegram.chatType', entry.type);
      telegramChatId = entry.id;
      try {
        telegramBot && telegramBot.sendMessage(entry.id,
          '☁️ Este grupo agora é a **nuvem principal** do TurboDown — uploads e backups vêm pra cá.\nUse `/grupo Nome` pra nomear e outros grupos viram destinos de "Enviar cópia".'
        ).catch(() => {});
      } catch (e) {}
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('telegram-files-changed');
      }
    }
  } catch (e) {}
}

// Comandos do bot: /listar e /apagar — só respondem no chat configurado
function registerTelegramCommands(bot) {
  const isOwnChat = (msg) => String(msg.chat.id) === String(telegramChatId);

  // Aprende TODOS os chats que falam com o bot (grupos inclusos) —
  // vira a lista de destinos do "Enviar cópia para..."
  if (!bot._tdChatLearner) {
    bot._tdChatLearner = true;
    bot.onText(/[\s\S]/, (msg) => {
      const chat = msg.chat || {};
      const type = chat.type || 'private';
      if (!chat.id || type === 'channel') return;
      const title = chat.title
        || [chat.first_name, chat.last_name].filter(Boolean).join(' ')
        || (chat.username ? `@${chat.username}` : '')
        || String(chat.id);
      rememberTelegramChat({ id: String(chat.id), type, title });
    });
  }

  // /grupo [Nome] — executado DENTRO do grupo: registra ele como destino nomeado
  if (!bot._tdGroupCmd) {
    bot._tdGroupCmd = true;
    bot.onText(/\/grupo(?:\s+(.+))?$/i, (msg, match) => {
      const chat = msg.chat || {};
      if (!chat.id) return;
      const type = chat.type === 'private' ? 'private' : (chat.type || 'group');
      const label = (match && match[1] || '').trim() || chat.title || 'Grupo';
      rememberTelegramChat({ id: String(chat.id), type, title: label, manual: true });
      bot.sendMessage(chat.id, `📌 Registrado como "${label}" — agora dá pra mandar cópias pra cá pelo TurboDown.`).catch(() => {});
    });
  }

  // /privado [Nome] — no privado registra o próprio chat; no grupo registra o privado de quem mandou
  if (!bot._tdPrivCmd) {
    bot._tdPrivCmd = true;
    bot.onText(/\/privado(?:\s+(.+))?$/i, (msg, match) => {
      const chat = msg.chat || {};
      const label = (match && match[1] || '').trim();
      const isPrivateChat = (chat.type || 'private') === 'private';
      let target;
      if (isPrivateChat) {
        target = { id: String(chat.id), type: 'private', title: label || 'Meu privado', manual: true };
      } else {
        const uid = msg.from && msg.from.id;
        if (!uid) { bot.sendMessage(chat.id, '⚠️ Não identifiquei seu usuário.').catch(() => {}); return; }
        target = {
          id: String(uid), type: 'private', manual: true,
          title: label || [msg.from.first_name, msg.from.last_name].filter(Boolean).join(' ') || 'Privado'
        };
      }
      rememberTelegramChat(target);
      bot.sendMessage(chat.id, `📌 Privado registrado como "${target.title}".`).catch(() => {});
    });
  }

  bot.onText(/\/(listar|list|files)\b/i, (msg) => {
    if (!isOwnChat(msg)) return;
    const files = getTelegramFiles().slice(0, 15);
    if (!files.length) {
      bot.sendMessage(msg.chat.id, '☁️ Nenhum arquivo registrado na nuvem ainda.').catch(() => {});
      return;
    }
    const lines = files.map((f, i) =>
      `${i + 1}. ${f.fileName} (${formatBytesTg(f.size)})${f.folder ? ` [${f.folder}]` : ''}`
    );
    bot.sendMessage(msg.chat.id, `☁️ Últimos arquivos na nuvem:\n${lines.join('\n')}`).catch(() => {});
  });

  bot.onText(/\/(apagar|delete)(?:\s+(\d+))?/i, async (msg, match) => {
    if (!isOwnChat(msg)) return;
    const n = Math.max(1, parseInt(match[2], 10) || 1);
    const list = getTelegramFiles();
    const entry = list[n - 1];
    if (!entry) {
      bot.sendMessage(msg.chat.id, '⚠️ Nenhum arquivo encontrado nessa posição.').catch(() => {});
      return;
    }
    try {
      if (entry.messageId) await bot.deleteMessage(msg.chat.id, entry.messageId);
    } catch (e) {}
    saveTelegramFiles(list.filter(f => f.id !== entry.id));
    bot.sendMessage(msg.chat.id, `🗑️ Removido: ${entry.fileName}`).catch(() => {});
  });
}

// Auto-restore: se o usuário enviar o turbodown-indice.json pro bot, restaura tudo.
// Registrado em ensureTelegramBot — precisa existir sempre que o bot está rodando,
// não só durante o fluxo de login.
function registerTelegramIndexRestore(bot) {
  if (bot._tdDocRegistered) return;
  bot._tdDocRegistered = true;
  bot.onDocument(async (msg) => {
    try {
      const doc = msg.document;
      const dn = String(doc && doc.file_name || '');
      if (!doc || !dn.startsWith('turbodown-indice') || !dn.endsWith('.json')) return;
      if (telegramChatId && String(msg.chat.id) !== String(telegramChatId)) return;
      const info = await bot.getFile(doc.file_id);
      if (!info || !info.file_path) { bot.sendMessage(msg.chat.id, '❌ Não consegui baixar o índice.'); return; }
      const res = await fetch(bot.fileDownloadUrl(info.file_path));
      if (!res.ok) { bot.sendMessage(msg.chat.id, '❌ Falha ao baixar o índice.'); return; }
      const data = JSON.parse(await res.text());
      const RESTORE_KEYS = ['telegramFiles', 'telegramFolders', 'telegramFolderIcons', 'telegramFolderColors', 'telegramFavorites', 'telegram.watchFolders'];
      let count = 0;
      for (const k of RESTORE_KEYS) {
        if (data[k] !== undefined) { setCloudKey(k, data[k]); count++; }
      }
      startTelegramWatcher();
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('telegram-files-changed');
      bot.sendMessage(msg.chat.id, `✅ Índice da nuvem restaurado! (${count} seções) Pastas, favoritos e arquivos voltaram.`);
    } catch (e) {
      try { bot.sendMessage(msg.chat.id, `❌ Erro ao restaurar: ${e.message}`); } catch (_) {}
    }
  });
}

// Extrai {fileId, fileName, size} de qualquer tipo de mídia recebida
function extractIncomingMedia(msg) {
  const d = msg.document;
  if (d && d.file_id) {
    return { fileId: d.file_id, fileName: d.file_name || `arquivo-${msg.message_id || Date.now()}`, size: d.file_size || 0 };
  }
  if (msg.photo && msg.photo.length) {
    const p = msg.photo[msg.photo.length - 1]; // maior resolução
    return { fileId: p.file_id, fileName: `foto-${msg.message_id || Date.now()}.jpg`, size: p.file_size || 0 };
  }
  if (msg.video && msg.video.file_id) {
    const v = msg.video;
    return { fileId: v.file_id, fileName: v.file_name || `video-${msg.message_id || Date.now()}.mp4`, size: v.file_size || 0 };
  }
  if (msg.audio && msg.audio.file_id) {
    const a = msg.audio;
    return { fileId: a.file_id, fileName: a.file_name || a.title || `audio-${msg.message_id || Date.now()}.mp3`, size: a.file_size || 0 };
  }
  if (msg.voice && msg.voice.file_id) {
    return { fileId: msg.voice.file_id, fileName: `voz-${msg.message_id || Date.now()}.ogg`, size: msg.voice.file_size || 0 };
  }
  if (msg.video_note && msg.video_note.file_id) {
    return { fileId: msg.video_note.file_id, fileName: `video-note-${msg.message_id || Date.now()}.mp4`, size: msg.video_note.file_size || 0 };
  }
  return null;
}

// Indexa arquivos de mídia que CHEGAM ao bot em qualquer chat (grupo ou privado).
// O que você posta direto no Telegram aparece no painel da nuvem com a origem.
function registerTelegramFileIndexer(bot) {
  if (bot._tdFileIndexer) return;
  bot._tdFileIndexer = true;
  bot.onMedia((msg) => {
    try {
      const media = extractIncomingMedia(msg);
      if (!media) return;
      // O backup do índice é interno — não indexa como arquivo de nuvem
      if (media.fileName.startsWith('turbodown-indice') && media.fileName.endsWith('.json')) return;
      const chat = msg.chat || {};
      if (!chat.id) return;
      const chatId = String(chat.id);
      const chatTitle = chat.title
        || [chat.first_name, chat.last_name].filter(Boolean).join(' ')
        || (chat.username ? `@${chat.username}` : '')
        || chatId;
      // Aprende o chat também (mídia sem texto não dispara onText)
      rememberTelegramChat({ id: chatId, type: chat.type || 'private', title: chatTitle });
      // Dedup por file_id+chat — evita entrada dupla se o Telegram reentregar
      if (getTelegramFiles().some(f => f.fileId === media.fileId && String(f.chatId || '') === chatId)) return;
      recordTelegramFile({
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        fileName: media.fileName,
        title: msg.caption || media.fileName,
        folder: '',
        size: media.size,
        fileId: media.fileId,
        messageId: msg.message_id,
        chatId,
        chatTitle,
        chatType: chat.type || 'private',
        source: 'chat',
        date: (msg.date ? msg.date * 1000 : Date.now())
      });
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('telegram-files-changed');
      }
    } catch (e) {}
  });
}

function formatBytesTg(bytes) {
  if (!bytes) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), u.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${u[i]}`;
}

// ─── Telegram cloud index & management ───────────────────────────────────────
// Índice da nuvem SEM limite de entradas. Cache em memória + escrita
// debounced: sem isso cada mutação regravava o JSON inteiro no disco
// (e uploads em massa fariam isso por arquivo).
let tgFilesCache = null;
let tgFilesSaveTimer = null;
function getTelegramFiles() {
  if (tgFilesCache === null) tgFilesCache = store.get('telegramFiles') || [];
  return tgFilesCache;
}
function saveTelegramFiles(list) {
  tgFilesCache = list;
  if (tgFilesSaveTimer) return;
  tgFilesSaveTimer = setTimeout(() => {
    tgFilesSaveTimer = null;
    try { store.set('telegramFiles', tgFilesCache); } catch {}
  }, 800);
}
function flushTelegramFiles() {
  if (tgFilesSaveTimer) { clearTimeout(tgFilesSaveTimer); tgFilesSaveTimer = null; }
  if (tgFilesCache !== null) { try { store.set('telegramFiles', tgFilesCache); } catch {} }
}
app.on('will-quit', () => {
  flushTelegramFiles();
  if (cloudFsProc && !cloudFsProc.killed) { try { cloudFsProc.kill(); } catch (e) {} }
});

// Para chaves da nuvem em restore/import — telegramFiles passa pelo cache.
function setCloudKey(k, v) {
  if (k === 'telegramFiles') saveTelegramFiles(v);
  else store.set(k, v);
}

function recordTelegramFile(entry) {
  const list = getTelegramFiles();
  list.unshift(entry);
  saveTelegramFiles(list);
  // Backup automático do índice na nuvem a cada 25 arquivos
  telegramIndexBackupCounter++;
  if (telegramIndexBackupCounter >= 25) {
    telegramIndexBackupCounter = 0;
    backupTelegramIndex().catch(() => {});
  }
}
let telegramIndexBackupCounter = 0;

function detectTelegramMediaType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (['.mp3', '.m4a', '.ogg', '.opus', '.wav', '.flac', '.aac'].includes(ext)) return 'audio';
  if (['.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v'].includes(ext)) return 'video';
  return 'document';
}

// Paths salvos antes do fix de encoding (PYTHONUTF8) podem ter '�' no lugar
// de acentos ("V�deos"). Se o path não existe, procura na pasta um arquivo
// cujo nome bata ignorando diacríticos — e devolve o path real.
function resolveExistingPath(p) {
  if (!p || typeof p !== 'string') return p;
  if (fs.existsSync(p)) return p;
  try {
    const dir = path.dirname(p);
    const base = path.basename(p);
    const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const target = norm(base);
    const entries = fs.readdirSync(dir);
    let matches = entries.filter((f) => norm(f) === target);
    if (!matches.length && base.includes('�')) {
      // '�' = 1 char perdido: casa qualquer caractere não-separador
      const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp('^' + base.split('�').map(esc).join('[^\\\\/:*?"<>|]') + '$', 'i');
      matches = entries.filter((f) => re.test(f));
    }
    if (matches.length === 1) return path.join(dir, matches[0]);
    // Fallback tolerante: nome salvo pode divergir do real (yt-dlp renomeia,
    // '�' comeu chars, espaços extras). Casa por prefixo normalizado.
    if (!matches.length) {
      const squash = (s) => norm(s).replace(/[^a-z0-9]+/g, '');
      const t = squash(base);
      if (t.length >= 8) {
        const fuzzy = entries.filter((f) => {
          const s = squash(f);
          return s === t || s.startsWith(t) || t.startsWith(s) || s.includes(t);
        });
        if (fuzzy.length === 1) return path.join(dir, fuzzy[0]);
        // Vários candidatos: prefere o que tem a mesma extensão
        const sameExt = fuzzy.filter((f) => path.extname(f).toLowerCase() === path.extname(base).toLowerCase());
        if (sameExt.length === 1) return path.join(dir, sameExt[0]);
      }
    }
  } catch {}
  return p;
}

// Tipos que já são compactados — zipar só desperdiça tempo/disco; vai direto pro split
const NON_COMPRESS_EXT = new Set([
  '.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v', '.mp3', '.m4a', '.ogg', '.opus',
  '.wav', '.flac', '.aac', '.wma', '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp',
  '.zip', '.rar', '.7z', '.tar', '.gz', '.iso', '.img', '.apk', '.pdf', '.docx',
  '.xlsx', '.pptx', '.epub', '.mobi', '.psd', '.ai', '.sketch'
]);

const TRASH_TTL = 30 * 24 * 60 * 60 * 1000; // 30 dias na lixeira

ipcMain.handle('telegram-get-files', () => {
  const list = getTelegramFiles();
  // Purga automática da lixeira após 30 dias
  const now = Date.now();
  const alive = list.filter(f => !f.trashDate || (now - f.trashDate) < TRASH_TTL);
  if (alive.length !== list.length) saveTelegramFiles(alive);
  return alive;
});

ipcMain.handle('telegram-clear-index', () => {
  saveTelegramFiles([]);
  return true;
});

// ===== Backup do índice da nuvem (enviado como documento pro próprio Telegram) =====
function tgBackupLog(msg) {
  try {
    const logPath = path.join(app.getPath('userData'), 'turbodown-backup.log');
    fs.appendFileSync(logPath, `${new Date().toISOString()} ${msg}\n`, 'utf8');
  } catch (e) {}
}

async function backupTelegramIndex() {
  const bot = ensureTelegramBot();
  tgBackupLog(`início — bot=${!!bot} chatId=${telegramChatId || '(vazio)'}`);
  if (!bot || !telegramChatId) {
    tgBackupLog('FALHOU: bot não conectado ou chatId vazio');
    return { success: false, message: 'Bot não conectado' };
  }
  try {
    const snapshot = {
      _app: 'TurboDown',
      _kind: 'cloud-index',
      _exportedAt: new Date().toISOString(),
      telegramFiles: getTelegramFiles(),
      telegramFolders: store.get('telegramFolders', []),
      telegramFolderIcons: store.get('telegramFolderIcons', {}),
      telegramFolderColors: store.get('telegramFolderColors', {}),
      telegramFavorites: store.get('telegramFavorites', { folders: [], files: [] }),
      'telegram.watchFolders': store.get('telegram.watchFolders', [])
    };
    const tmp = path.join(os.tmpdir(), `turbodown-indice-${Date.now()}.json`);
    fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
    await bot.sendDocument(telegramChatId, tmp, {
      caption: '📋 Índice da nuvem TurboDown — não apagar (backup de restauração)',
      filename: 'turbodown-indice.json'
    });
    try { fs.unlinkSync(tmp); } catch (e) {}
    saveLocalIndexSnapshot(snapshot);
    tgBackupLog('SUCESSO — índice enviado');
    return { success: true };
  } catch (e) {
    tgBackupLog(`ERRO: ${e.message}`);
    return { success: false, message: e.message };
  }
}

ipcMain.handle('telegram-backup-index', () => backupTelegramIndex());

// ===== Snapshots locais do índice (permite restaurar sem depender do Telegram) =====
const INDEX_BACKUP_DIR = () => path.join(app.getPath('userData'), 'turbodown-backups');
const INDEX_RESTORE_KEYS = ['telegramFiles', 'telegramFolders', 'telegramFolderIcons', 'telegramFolderColors', 'telegramFavorites', 'telegram.watchFolders'];

function saveLocalIndexSnapshot(snapshot) {
  try {
    const dir = INDEX_BACKUP_DIR();
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(dir, `indice-${stamp}.json`);
    fs.writeFileSync(file, JSON.stringify(snapshot, null, 2), 'utf8');
    // Mantém só os 10 mais recentes
    const all = fs.readdirSync(dir).filter(f => f.startsWith('indice-') && f.endsWith('.json')).sort();
    while (all.length > 10) {
      try { fs.unlinkSync(path.join(dir, all.shift())); } catch (e) {}
    }
  } catch (e) {
    tgBackupLog(`snapshot local falhou: ${e.message}`);
  }
}

ipcMain.handle('telegram-list-index-backups', () => {
  try {
    const dir = INDEX_BACKUP_DIR();
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter(f => f.startsWith('indice-') && f.endsWith('.json'))
      .map(f => {
        const st = fs.statSync(path.join(dir, f));
        return { file: f, date: st.mtimeMs, size: st.size };
      })
      .sort((a, b) => b.date - a.date);
  } catch (e) { return []; }
});

ipcMain.handle('telegram-restore-index-backup', (_e, { file } = {}) => {
  try {
    const name = path.basename(String(file || ''));
    if (!/^indice-.*\.json$/.test(name)) return { success: false, message: 'Arquivo de backup inválido' };
    const fp = path.join(INDEX_BACKUP_DIR(), name);
    if (!fs.existsSync(fp)) return { success: false, message: 'Backup não encontrado' };
    const data = JSON.parse(fs.readFileSync(fp, 'utf8'));
    if (!data || data._kind !== 'cloud-index') return { success: false, message: 'Arquivo não é um índice TurboDown' };
    let count = 0;
    const restored = {};
    for (const k of INDEX_RESTORE_KEYS) {
      if (data[k] !== undefined) { setCloudKey(k, data[k]); restored[k] = Array.isArray(data[k]) ? data[k].length : Object.keys(data[k] || {}).length; count++; }
    }
    startTelegramWatcher();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('telegram-files-changed');
    tgBackupLog(`restore local ${name} — ${count} seções`);
    return { success: true, sections: count, restored };
  } catch (e) {
    return { success: false, message: e.message };
  }
});

// ===== Links salvos na nuvem =====
const LINK_URL_RE = /^https?:\/\//i;

// ── Product Hunter: coleta semanal de produtos gamer → links na nuvem ───────
const productHunter = require('./product-hunter').init({
  store,
  getFiles: getTelegramFiles,
  saveFiles: saveTelegramFiles,
  sendToCloud: async (text) => {
    const bot = ensureTelegramBot();
    if (bot && telegramChatId) await bot.sendMessage(telegramChatId, text);
  },
  notify: (msg) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('app-notify', { title: 'Product Hunter', body: msg });
    try { new Notification({ title: 'Product Hunter', body: msg }).show(); } catch (e) {}
  }
});
ipcMain.handle('product-hunter-status', () => ({ success: true, cfg: productHunter.getCfg(), nextRun: productHunter.nextRun() }));
ipcMain.handle('product-hunter-set', (_e, cfg) => { productHunter.setCfg(cfg || {}); return { success: true, cfg: productHunter.getCfg() }; });
ipcMain.handle('product-hunter-run', async () => {
  const r = await productHunter.runNow();
  return r;
});

ipcMain.handle('telegram-add-link', async (_e, { url, title, folder } = {}) => {
  const u = String(url || '').trim();
  if (!LINK_URL_RE.test(u)) return { success: false, message: 'URL inválida — use http:// ou https://' };
  const t = String(title || '').trim();
  const list = getTelegramFiles();
  const entry = {
    id: `link-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fileName: t || u,
    url: u,
    isLink: true,
    size: 0,
    date: Date.now(),
    folder: String(folder || '').trim(),
    source: 'link'
  };
  // Manda o link pro grupo da nuvem via bot — vira item real do Telegram
  const bot = ensureTelegramBot();
  let sentToCloud = false;
  if (bot && telegramChatId) {
    try {
      const sent = await bot.sendMessage(telegramChatId, t ? `🔗 ${t}\n${u}` : `🔗 ${u}`);
      entry.messageId = sent && sent.message_id;
      entry.chatId = String(telegramChatId);
      sentToCloud = true;
    } catch (e) { tgBackupLog(`add-link: falha ao enviar pro bot — ${e.message}`); }
  }
  list.push(entry);
  saveTelegramFiles(list);
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('telegram-files-changed');
  return { success: true, entry, sentToCloud };
});

ipcMain.handle('telegram-send-link', async (_e, { url, title, chatId } = {}) => {
  const u = String(url || '').trim();
  if (!LINK_URL_RE.test(u)) return { success: false, message: 'URL inválida' };
  if (!chatId) return { success: false, message: 'Destino não informado' };
  const bot = ensureTelegramBot();
  if (!bot) return { success: false, message: 'Bot não conectado' };
  try {
    const t = String(title || '').trim();
    await bot.sendMessage(String(chatId), t ? `🔗 ${t}\n${u}` : `🔗 ${u}`);
    return { success: true };
  } catch (e) {
    return { success: false, message: e.message };
  }
});

ipcMain.handle('open-external-url', (_e, url) => {
  const u = String(url || '').trim();
  if (!LINK_URL_RE.test(u)) return { success: false, message: 'URL inválida' };
  shell.openExternal(u);
  return { success: true };
});

// Traduz erros do Bot API do Telegram para mensagens claras
function tgDownloadError(e) {
  const m = String((e && e.message) || e || '');
  if (isTooBigError(m)) {
    return 'Arquivo maior que 20MB: o Bot API não baixa arquivos grandes. Se a Nuvem 2 estiver conectada no mesmo grupo o download tenta por ela automaticamente — caso contrário, reenvie o arquivo.';
  }
  return m;
}

function sendTelegramDownloadProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('telegram-download-progress', payload);
  }
}

// Estado de retomada de downloads fatiados: se o app fechar no meio, a
// próxima tentativa no mesmo destino continua da parte onde parou.
const TG_DL_STATES_KEY = 'tgDownloadStates';
function tgDlStates() { return store.get(TG_DL_STATES_KEY, {}) || {}; }
function tgDlSave(key, nextIndex, total) {
  const s = tgDlStates();
  s[key] = { nextIndex, total, date: Date.now() };
  store.set(TG_DL_STATES_KEY, s);
}
function tgDlClear(key) {
  const s = tgDlStates();
  if (s[key]) { delete s[key]; store.set(TG_DL_STATES_KEY, s); }
}

// Limpeza única na abertura: expira estados de retomada/upload velhos (>7d)
// e faz rotação dos logs de download (mantém os 30 mais recentes).
const TG_STATE_TTL = 7 * 24 * 60 * 60 * 1000;
function cleanupStaleAppState() {
  try {
    const now = Date.now();
    const dl = tgDlStates();
    let dlChanged = false;
    for (const [k, v] of Object.entries(dl)) {
      if (!v || now - (v.date || 0) > TG_STATE_TTL) { delete dl[k]; dlChanged = true; }
    }
    if (dlChanged) store.set(TG_DL_STATES_KEY, dl);
    const up = store.get('tgUploadState');
    if (up && up.date && now - up.date > TG_STATE_TTL) store.delete('tgUploadState');
  } catch {}
  try {
    const dir = getLogsDir();
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.log'))
      .map(f => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t);
    files.slice(30).forEach(x => { try { fs.unlinkSync(path.join(dir, x.f)); } catch {} });
  } catch {}
  // Previews da nuvem baixados pra temp (fallback do stream) — remove todos
  try {
    const tmp = os.tmpdir();
    for (const f of fs.readdirSync(tmp)) {
      if (f.startsWith('tdpreview-')) { try { fs.unlinkSync(path.join(tmp, f)); } catch {} }
    }
  } catch {}
}

// ── Fallback MTProto ─────────────────────────────────────────────────────────
// Quando o Bot API falha (ex.: "file is too big" em arquivos antigos >20MB),
// tenta baixar a mesma mensagem via Nuvem 2 — funciona se o usuário estiver
// logado na Nuvem 2 com o mesmo grupo/chat.
async function findMtprotoEntryByMessageId(messageId) {
  try {
    const mid = Number(messageId);
    if (!mid) return null;
    const st = await mtproto.status();
    if (!st || !st.authorized) return null;
    const idx = await mtproto.getIndex(false);
    if (!idx || !idx.success || !Array.isArray(idx.files)) return null;
    return idx.files.find(f => Number(f.messageId) === mid) || null;
  } catch (e) { return null; }
}

// Baixa a mensagem MTProto direto pra destPath (streaming via outputFile)
async function mtprotoDownloadMessageTo(messageId, destPath, onProgress) {
  const match = await findMtprotoEntryByMessageId(messageId);
  if (!match) return null;
  const r = await mtproto.downloadFileTo(match.id, destPath, onProgress);
  return r && r.success ? r : null;
}

// Baixa a mensagem MTProto pra um arquivo temp e escreve num WriteStream existente
// (usado nas mesclagens de partes, onde o destino já está aberto)
async function mtprotoPipeMessageTo(messageId, ws) {
  const match = await findMtprotoEntryByMessageId(messageId);
  if (!match) return false;
  const tmp = path.join(os.tmpdir(), `tdmt-${Date.now()}-${Math.random().toString(36).slice(2)}.bin`);
  try {
    const r = await mtproto.downloadFileTo(match.id, tmp);
    if (!r || !r.success) return false;
    const { Readable } = require('stream');
    for await (const chunk of Readable.from(fs.createReadStream(tmp))) {
      if (!ws.write(chunk)) await new Promise(r2 => ws.once('drain', r2));
    }
    return true;
  } catch (e) {
    return false;
  } finally {
    try { fs.unlinkSync(tmp); } catch (_) {}
  }
}

// ── Streaming local p/ assistir mídia da nuvem sem baixar o arquivo inteiro ───
// Um mini-servidor HTTP em 127.0.0.1 serve o conteúdo com suporte a Range
// (o <video>/<audio> pede trechos e começa a tocar quase na hora).
// Fontes: Bot API (arquivos ≤20MB e partes ≤19MB), partes mescladas
// (.partNNN / isSplit) e MTProto (arquivos grandes legados via Nuvem 2).
const STREAM_MIME = {
  '.mp4': 'video/mp4', '.m4v': 'video/x-m4v', '.mkv': 'video/x-matroska',
  '.webm': 'video/webm', '.mov': 'video/quicktime', '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav',
  '.flac': 'audio/flac', '.wma': 'audio/x-ms-wma'
};
let cloudStreamServer = null;
const partBufCache = new Map(); // fileId -> { buf, ts } — cache curto de partes
const fileInfoCache = new Map(); // fileId -> { info, ts } — evita getFile a cada Range

// getFile do Bot API é caro (~200-400ms por request) e o file_path é estável —
// cache de 15min elimina a ida ao Telegram em seeks e requests repetidos.
async function getFileCached(fileId) {
  const c = fileInfoCache.get(fileId);
  if (c && Date.now() - c.ts < 15 * 60000) return c.info;
  try {
    const info = await ensureTelegramBot().getFile(fileId);
    if (info && info.file_path) {
      if (fileInfoCache.size >= 500) fileInfoCache.delete(fileInfoCache.keys().next().value);
      fileInfoCache.set(fileId, { info, ts: Date.now() });
      return info;
    }
  } catch (e) {}
  return null;
}

function streamMimeFor(name) {
  return STREAM_MIME[path.extname(String(name || '')).toLowerCase()] || 'application/octet-stream';
}

function parseHttpRange(header, total) {
  if (!header || !total) return null;
  const m = String(header).match(/bytes=(\d*)-(\d*)/);
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? parseInt(m[1], 10) : Math.max(0, total - parseInt(m[2], 10));
  let end = m[1] ? (m[2] ? parseInt(m[2], 10) : total - 1) : total - 1;
  if (isNaN(start) || isNaN(end) || start > end || start >= total) return null;
  end = Math.min(end, total - 1);
  return { start, end };
}

// Segmentos ordenados de um arquivo multi-parte (isSplit ou .partNNN legado)
function cloudStreamSegments(entry) {
  if (entry.isSplit && Array.isArray(entry.parts) && entry.parts.length > 1) {
    const segs = entry.parts.filter(p => p.fileId)
      .map(p => ({ fileId: p.fileId, messageId: p.messageId, size: p.size || 0 }));
    return segs.length > 1 ? segs : null;
  }
  const p = parsePartName(entry.fileName);
  if (p) {
    const sibs = getTelegramFiles()
      .filter(f => f.fileId && (f.folder || '') === (entry.folder || ''))
      .map(f => ({ f, p: parsePartName(f.fileName) }))
      .filter(x => x.p && x.p.stem === p.stem && x.p.ext === p.ext)
      .sort((a, b) => a.p.num - b.p.num);
    if (sibs.length > 1) {
      return sibs.map(x => ({ fileId: x.f.fileId, messageId: x.f.messageId, size: x.f.size || 0 }));
    }
  }
  return null;
}

// Baixa uma parte inteira pra buffer (bot → fallback MTProto). Cache de ~60s.
async function fetchCloudPartBuffer(seg) {
  const cached = partBufCache.get(seg.fileId);
  if (cached && Date.now() - cached.ts < 60000) return cached.buf;
  let buf = null;
  try {
    const bot = ensureTelegramBot();
    const info = await getFileCached(seg.fileId);
    if (info && info.file_path) {
      const res = await fetch(bot.fileDownloadUrl(info.file_path));
      if (res.ok) buf = Buffer.from(await res.arrayBuffer());
    }
  } catch (e) {}
  if (!buf && seg.messageId) {
    const match = await findMtprotoEntryByMessageId(seg.messageId);
    if (match) {
      const tmp = path.join(os.tmpdir(), `tdmt-${Date.now()}-${Math.random().toString(36).slice(2)}.bin`);
      try {
        const r = await mtproto.downloadFileTo(match.id, tmp);
        if (r && r.success) buf = fs.readFileSync(tmp);
      } catch (e) {}
      try { fs.unlinkSync(tmp); } catch (_) {}
    }
  }
  if (buf) {
    if (partBufCache.size >= 4) partBufCache.delete(partBufCache.keys().next().value);
    partBufCache.set(seg.fileId, { buf, ts: Date.now() });
  }
  return buf;
}

// Escreve o range [a,b] de uma parte direto pro socket, consumindo o download
// do Telegram em streaming — o player recebe o 1º byte assim que o Telegram
// manda, sem esperar a parte inteira (~19MB) baixar. Fallback: MTProto temp.
async function streamCloudPartRange(seg, a, b, res) {
  const cached = partBufCache.get(seg.fileId);
  if (cached && Date.now() - cached.ts < 60000) {
    res.write(cached.buf.subarray(a, b + 1));
    return true;
  }
  try {
    const bot = ensureTelegramBot();
    const info = await getFileCached(seg.fileId);
    if (info && info.file_path) {
      const fres = await fetch(bot.fileDownloadUrl(info.file_path));
      if (fres.ok && fres.body) {
        const reader = fres.body.getReader();
        let pos = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const cStart = pos, cEnd = pos + value.length - 1;
          pos = cEnd + 1;
          const x = Math.max(a, cStart), y = Math.min(b, cEnd);
          if (x <= y && !res.write(Buffer.from(value.buffer, value.byteOffset + (x - cStart), y - x + 1))) {
            await new Promise(r => res.once('drain', r));
          }
          if (res.destroyed) { try { reader.cancel(); } catch (_) {} return false; }
        }
        return true;
      }
    }
  } catch (e) {}
  // Fallback MTProto: baixa a parte pra temp e faz stream do arquivo
  if (seg.messageId) {
    const match = await findMtprotoEntryByMessageId(seg.messageId);
    if (match) {
      const tmp = path.join(os.tmpdir(), `tdmt-${Date.now()}-${Math.random().toString(36).slice(2)}.bin`);
      try {
        const r = await mtproto.downloadFileTo(match.id, tmp);
        if (r && r.success && fs.existsSync(tmp) && fs.statSync(tmp).size > b) {
          const { Readable } = require('stream');
          const rs = fs.createReadStream(tmp, { start: a, end: b });
          for await (const chunk of Readable.from(rs)) {
            if (!res.write(chunk)) await new Promise(r2 => res.once('drain', r2));
            if (res.destroyed) return false;
          }
          return true;
        }
      } catch (e) {}
      try { fs.unlinkSync(tmp); } catch (_) {}
    }
  }
  return false;
}

async function handleCloudStream(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*'); // fetch() do renderer (capa/legendas)
  const u = new URL(req.url, 'http://127.0.0.1');
  const m = u.pathname.match(/^\/f\/(.+)$/);
  if (!m) { res.writeHead(404); res.end(); return; }
  const entry = getTelegramFiles().find(f => f.id === decodeURIComponent(m[1]));
  if (!entry) { res.writeHead(404); res.end(); return; }
  const mime = streamMimeFor(entry.fileName);
  const range = parseHttpRange(req.headers.range, entry.size || 0);
  const fail = (code, msg) => { try { res.writeHead(code, { 'Content-Type': 'text/plain' }); res.end(msg || ''); } catch (_) {} };

  // 1) Arquivo multi-parte: mapeia offset global → parte certa
  const segments = cloudStreamSegments(entry);
  if (segments && segments.length) {
    const starts = [];
    let acc = 0;
    for (const s of segments) { starts.push(acc); acc += s.size || 0; }
    const total = acc;
    const want = range || { start: 0, end: total - 1 };
    if (want.start >= total) { fail(416); return; }
    const outEnd = Math.min(want.end, total - 1);
    const headers = { 'Content-Type': mime, 'Accept-Ranges': 'bytes' };
    if (range) {
      headers['Content-Range'] = `bytes ${want.start}-${outEnd}/${total}`;
      headers['Content-Length'] = outEnd - want.start + 1;
      res.writeHead(206, headers);
    } else {
      headers['Content-Length'] = total;
      res.writeHead(200, headers);
    }
    for (let i = 0; i < segments.length; i++) {
      const segStart = starts[i];
      const segEnd = segStart + (segments[i].size || 0) - 1;
      const a = Math.max(want.start, segStart), b = Math.min(outEnd, segEnd);
      if (a > b) continue;
      // Stream progressivo: escreve conforme o Telegram entrega (1ª parte já
      // sai antes do download completo); partes seguintes seguem pré-aquecidas.
      if (i === 0 || !partBufCache.has(segments[i].fileId)) {
        const ok = await streamCloudPartRange(segments[i], a - segStart, b - segStart, res);
        if (!ok || res.destroyed) { try { res.destroy(); } catch (_) {} return; }
      } else {
        const buf = await fetchCloudPartBuffer(segments[i]);
        if (!buf) { try { res.destroy(); } catch (_) {} return; }
        if (!res.write(buf.subarray(a - segStart, b - segStart + 1))) {
          await new Promise(r => res.once('drain', r));
        }
        if (res.destroyed) return;
      }
      // Pré-aquece a próxima parte no cache enquanto o player consome esta —
      // buffer à frente igual streaming (YouTube/Netflix).
      if (i + 1 < segments.length) {
        fetchCloudPartBuffer(segments[i + 1]).catch(() => {});
      }
    }
    res.end();
    return;
  }

  // 2) Arquivo único via Bot API (encaminha Range se o Telegram suportar)
  if (entry.fileId) {
    try {
      const bot = ensureTelegramBot();
      const info = await getFileCached(entry.fileId);
      if (info && info.file_path) {
        const headers = {};
        if (range) headers.Range = `bytes=${range.start}-${range.end}`;
        const fres = await fetch(bot.fileDownloadUrl(info.file_path), { headers });
        if (fres.ok || fres.status === 206) {
          const h = { 'Content-Type': fres.headers.get('content-type') || mime, 'Accept-Ranges': 'bytes' };
          const cr = fres.headers.get('content-range');
          const cl = fres.headers.get('content-length');
          if (fres.status === 206 && cr) {
            h['Content-Range'] = cr;
            if (cl) h['Content-Length'] = cl;
            res.writeHead(206, h);
          } else {
            h['Content-Length'] = entry.size || cl || '';
            res.writeHead(200, h);
          }
          const { Readable } = require('stream');
          for await (const chunk of Readable.fromWeb(fres.body)) {
            if (!res.write(chunk)) await new Promise(r => res.once('drain', r));
            if (res.destroyed) return;
          }
          res.end();
          return;
        }
      }
    } catch (e) {}
    // getFile falhou (ex.: >20MB legado) → tenta MTProto abaixo
  }

  // 3) MTProto: chunks via upload.getFile com Range real
  const match = await findMtprotoEntryByMessageId(entry.messageId);
  if (match) {
    const total = match.size || entry.size || 0;
    const want = range || { start: 0, end: total ? total - 1 : 0 };
    if (total && want.start >= total) { fail(416); return; }
    const outEnd = total ? Math.min(want.end, total - 1) : want.end;
    const headers = { 'Content-Type': mime, 'Accept-Ranges': 'bytes' };
    if (range) {
      headers['Content-Range'] = `bytes ${want.start}-${outEnd}/${total}`;
      headers['Content-Length'] = outEnd - want.start + 1;
      res.writeHead(206, headers);
    } else if (total) {
      headers['Content-Length'] = total;
      res.writeHead(200, headers);
    } else {
      res.writeHead(200, headers);
    }
    const CH = 512 * 1024;
    // Pipeline: mantém 2 chunks em voo — esconde a latência de cada
    // upload.getFile do Telegram atrás da escrita do chunk anterior.
    const totalChunks = Math.ceil((outEnd - want.start + 1) / CH);
    const fetchAt = (i) => mtproto.fetchMediaRange(match.id, want.start + i * CH, Math.min(want.start + (i + 1) * CH - 1, outEnd));
    const pending = [fetchAt(0)];
    if (totalChunks > 1) pending.push(fetchAt(1));
    for (let i = 0; i < totalChunks; i++) {
      const part = await pending[i];
      if (i + 2 < totalChunks) pending.push(fetchAt(i + 2));
      if (!part || !part.data || !part.data.length) { try { res.destroy(); } catch (_) {} return; }
      if (!res.write(part.data)) await new Promise(r => res.once('drain', r));
      if (res.destroyed) return;
    }
    res.end();
    return;
  }

  fail(502, 'Fonte de stream indisponível');
}

// ── WebDAV: a nuvem como unidade do PC ──────────────────────────────────────
// O mesmo servidor local atende /dav/* via WebDAV — o usuário mapeia
// http://127.0.0.1:PORTA/dav no Explorer e navega/abre os arquivos sob
// demanda (cada GET passa pelo stream com Range, igual ao preview).
function davEscape(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function davHrefPath(folderPath) {
  const segs = String(folderPath || '').split('/').filter(Boolean).map(encodeURIComponent);
  return '/dav/' + segs.join('/') + (segs.length ? '/' : '');
}
function davFileSize(f) {
  if (f.isSplit && Array.isArray(f.parts) && f.parts.length) {
    return f.parts.reduce((s, p) => s + (p.size || 0), 0);
  }
  return f.size || 0;
}
// Filhos imediatos de um folderPath: subpastas (collections) + arquivos
function davList(folderPath) {
  const files = getTelegramFiles().filter(f => !f.trashDate);
  const fp = String(folderPath || '');
  const prefix = fp ? fp + '/' : '';
  const subSet = new Set();
  const outFiles = [];
  for (const f of files) {
    const fo = String(f.folder || '');
    if (fo === fp) { outFiles.push(f); continue; }
    if (fp === '' ? fo.includes('/') : fo.startsWith(prefix)) {
      const rest = fp === '' ? fo : fo.slice(prefix.length);
      const seg = rest.split('/')[0];
      if (seg) subSet.add(fp === '' ? seg : prefix + seg);
    }
  }
  return { dirs: [...subSet].sort(), files: outFiles };
}
function davResponse(href, name, isDir, size, mtime) {
  const rt = isDir ? '<D:collection/>' : '';
  const len = isDir ? '' : `<D:getcontentlength>${size || 0}</D:getcontentlength>`;
  return `<D:response><D:href>${davEscape(href)}</D:href>` +
    `<D:propstat><D:prop><D:resourcetype>${rt}</D:resourcetype>` +
    `<D:displayname>${davEscape(name)}</D:displayname>${len}` +
    `<D:getlastmodified>${new Date(mtime || Date.now()).toUTCString()}</D:getlastmodified>` +
    `</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
}
async function handleDav(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const u = new URL(req.url, 'http://127.0.0.1');
  const path = decodeURIComponent(u.pathname);
  const method = req.method || 'GET';

  // GET/HEAD de arquivo → delega pro stream com Range
  const fm = path.match(/^\/dav\/f\/([^/]+)\/?$/);
  if ((method === 'GET' || method === 'HEAD') && fm) {
    req.url = '/f/' + fm[1];
    return handleCloudStream(req, res);
  }
  if (method === 'OPTIONS') {
    res.writeHead(200, { 'DAV': '1,2', 'Allow': 'OPTIONS, GET, HEAD, PROPFIND', 'MS-Author-Via': 'DAV' });
    res.end(); return;
  }
  if (method !== 'PROPFIND') { res.writeHead(405); res.end(); return; }

  // GET /dav-index: árvore completa da nuvem em JSON — usada pelo cloudfs.exe
  // (mount WinFsp) que monta a nuvem como unidade do PC.
  if (method === 'GET' && path === '/dav-index') {
    const files = getTelegramFiles().filter(f => !f.trashDate && !f.isLink);
    const dirs = new Set();
    const out = [];
    for (const f of files) {
      const fo = String(f.folder || '');
      if (fo) {
        const segs = fo.split('/');
        for (let i = 1; i <= segs.length; i++) dirs.add(segs.slice(0, i).join('/'));
      }
      out.push({ id: f.id, name: f.fileName, folder: fo, size: davFileSize(f), date: f.date || 0 });
    }
    const body = JSON.stringify({ dirs: [...dirs].sort(), files: out });
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
    return;
  }

  // PROPFIND: lista o conteúdo de uma pasta (Depth:1; infinity = recursivo)
  const rel = path.replace(/^\/dav\/?/, '').replace(/\/+$/, '');
  const depth = String(req.headers.depth || '1').toLowerCase();
  const collect = (fp, acc) => {
    const { dirs, files } = davList(fp);
    for (const d of dirs) {
      const child = fp ? fp + '/' + d : d;
      acc.dirs.push(child);
      if (depth === 'infinity') collect(child, acc);
    }
    for (const f of files) acc.files.push({ f, fp });
    return acc;
  };
  const acc = collect(rel, { dirs: [], files: [] });
  // Inclui a própria pasta na resposta
  let xml = '<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:">';
  xml += davResponse(davHrefPath(rel), rel.split('/').pop() || 'Nuvem', true, 0, Date.now());
  for (const d of acc.dirs) {
    const name = d.split('/').pop();
    xml += davResponse(davHrefPath(d), name, true, 0, Date.now());
  }
  for (const { f, fp } of acc.files) {
    const name = fp ? `${fp.split('/').pop()}/` : '';
    xml += davResponse(`/dav/f/${encodeURIComponent(f.id)}`, f.fileName, false, davFileSize(f), f.date || Date.now());
  }
  xml += '</D:multistatus>';
  res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8', 'Content-Length': Buffer.byteLength(xml) });
  res.end(xml);
}

function ensureCloudStreamServer() {
  if (cloudStreamServer) return cloudStreamServer;
  cloudStreamServer = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://127.0.0.1').pathname;
    const handler = p.startsWith('/dav') ? handleDav : handleCloudStream;
    handler(req, res).catch(() => { try { res.destroy(); } catch (_) {} });
  });
  // Porta fixa: o mapeamento de unidade (net use) sobrevive a reinícios do app
  // enquanto ele estiver aberto; se ocupada, cai numa aleatória.
  cloudStreamServer.listen(47831, '127.0.0.1');
  cloudStreamServer.on('error', () => {
    if (cloudStreamServer.listening) return;
    cloudStreamServer.listen(0, '127.0.0.1');
  });
  return cloudStreamServer;
}

ipcMain.handle('telegram-stream-url', (_event, id) => {
  const entry = getTelegramFiles().find(f => f.id === id);
  if (!entry) return { success: false, message: 'Arquivo não encontrado' };
  if (!STREAM_MIME[path.extname(entry.fileName || '').toLowerCase()]) {
    return { success: false, message: 'Tipo não suportado pra reprodução' };
  }
  ensureCloudStreamServer();
  const port = cloudStreamServer.address().port;
  return { success: true, url: `http://127.0.0.1:${port}/f/${encodeURIComponent(entry.id)}` };
});

// URL WebDAV da nuvem — o renderer pode mapear como unidade no Explorer
ipcMain.handle('cloud-dav-url', () => {
  ensureCloudStreamServer();
  const port = cloudStreamServer.address() && cloudStreamServer.address().port;
  if (!port) return { success: false, message: 'Servidor local não subiu' };
  return { success: true, url: `http://127.0.0.1:${port}/dav` };
});

// Monta a nuvem como unidade do PC via WinFsp (cloudfs.exe)
let cloudFsProc = null;
function cloudFsExePath() {
  return process.resourcesPath
    ? path.join(process.resourcesPath, 'bin', 'cloudfs.exe')
    : path.join(__dirname, '..', 'cloudfs', 'cloudfs.exe');
}
function freeDriveLetter() {
  const used = new Set();
  try {
    const out = require('child_process').execSync('wmic logicaldisk get name', { windowsHide: true }).toString();
    out.split(/\r?\n/).forEach(l => { const m = l.trim().match(/^([A-Z]):/i); if (m) used.add(m[1].toUpperCase()); });
  } catch (e) {}
  for (const L of ['T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'S', 'R', 'Q', 'P', 'O', 'N', 'M', 'L', 'K', 'J', 'I', 'H']) {
    if (!used.has(L)) return L + ':';
  }
  return 'T:';
}
// WinFsp: runtime necessário pro mount. Auto-instala o MSI embutido se faltar.
function isWinFspInstalled() {
  try {
    require('child_process').execSync('sc.exe query WinFsp.Launcher', { windowsHide: true, stdio: 'ignore' });
    return true;
  } catch (e) { return false; }
}
function winFspMsiPath() {
  return process.resourcesPath
    ? path.join(process.resourcesPath, 'bin', 'WinFsp.msi')
    : path.join(__dirname, '..', 'bin', 'WinFsp.msi');
}
function installWinFsp() {
  return new Promise((resolve) => {
    const msi = winFspMsiPath();
    if (!fs.existsSync(msi)) {
      resolve({ ok: false, message: 'WinFsp não encontrado e instalador ausente — baixe em https://winfsp.dev' });
      return;
    }
    // /passive: barra de progresso + prompt UAC; 3010 = sucesso com reboot pendente
    const p = spawn('msiexec.exe', ['/i', msi, '/passive', '/norestart'], { windowsHide: false });
    p.on('error', () => resolve({ ok: false, message: 'Falha ao iniciar o instalador do WinFsp' }));
    p.on('exit', (code) => {
      if (code === 0 || code === 3010) resolve({ ok: true });
      else resolve({ ok: false, message: 'Instalação do WinFsp cancelada ou falhou' });
    });
  });
}
ipcMain.handle('cloud-map-drive', async () => {
  const exe = cloudFsExePath();
  if (!fs.existsSync(exe)) return { success: false, message: 'cloudfs.exe não encontrado — reinstale o app' };
  if (!isWinFspInstalled()) {
    const inst = await installWinFsp();
    if (!inst.ok) return { success: false, message: inst.message };
    // serviço pode demorar uns segundos pra subir após instalar
    await new Promise(r => setTimeout(r, 3000));
    if (!isWinFspInstalled()) return { success: false, message: 'WinFsp instalado mas serviço ainda não subiu — tente de novo em alguns segundos' };
  }
  if (cloudFsProc && !cloudFsProc.killed) {
    try { cloudFsProc.kill(); } catch (e) {}
    cloudFsProc = null;
    await new Promise(r => setTimeout(r, 800));
  }
  const r = await cloudDavUrl(); // garante o servidor local no ar
  if (!r.success) return r;
  const port = new URL(r.url).port;
  const letter = freeDriveLetter();
  cloudFsProc = spawn(exe, [port, letter], { windowsHide: true, detached: false });
  cloudFsProc.on('error', (e) => { cloudFsProc = null; });
  cloudFsProc.on('exit', () => { cloudFsProc = null; });
  await new Promise(r2 => setTimeout(r2, 1500));
  if (!cloudFsProc) return { success: false, message: 'Falha ao montar a unidade' };
  return { success: true, message: `Nuvem montada em ${letter}\\ — abra no Explorer`, letter };
});
ipcMain.handle('cloud-unmap-drive', async () => {
  if (cloudFsProc && !cloudFsProc.killed) {
    try { cloudFsProc.kill(); } catch (e) {}
    cloudFsProc = null;
    return { success: true };
  }
  return { success: false, message: 'Nenhuma unidade montada' };
});

async function cloudDavUrl() {
  ensureCloudStreamServer();
  const port = cloudStreamServer.address() && cloudStreamServer.address().port;
  if (!port) return { success: false, message: 'Servidor local não subiu' };
  return { success: true, url: `http://127.0.0.1:${port}/dav` };
}

// Sincroniza a nuvem 1 pra uma pasta local (download completo, pula existentes)
let tgSyncRunning = false;
ipcMain.handle('telegram-sync-down', async (_e, { dir } = {}) => {
  if (tgSyncRunning) return { success: false, message: 'Sincronização já em andamento' };
  let dest = dir;
  if (!dest) {
    const win = mainWindow;
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], title: 'Escolha a pasta de destino' });
    if (r.canceled || !r.filePaths.length) return { success: false, canceled: true };
    dest = r.filePaths[0];
  }
  const entries = getTelegramFiles().filter(f => !f.trashDate && !f.isLink);
  if (!entries.length) return { success: false, message: 'Nenhum arquivo na nuvem' };
  tgSyncRunning = true;
  const bot = ensureTelegramBot();
  let done = 0, skipped = 0, failed = 0;
  const sendProg = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('telegram-sync-progress', { done: done + skipped + failed, total: entries.length, fileName: entries[done + skipped + failed]?.fileName || '' });
    }
  };
  for (const f of entries) {
    const rel = [...(f.folder ? String(f.folder).split('/') : []), f.fileName];
    const destPath = path.join(dest, ...rel);
    try {
      const total = f.isSplit && Array.isArray(f.parts)
        ? f.parts.reduce((s, p) => s + (p.size || 0), 0) : (f.size || 0);
      if (fs.existsSync(destPath) && fs.statSync(destPath).size === total && total > 0) { skipped++; sendProg(); continue; }
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      const r = await downloadTelegramEntryTo(f, bot, destPath, null);
      if (r && r.success) done++; else failed++;
    } catch (e) { failed++; }
    sendProg();
  }
  tgSyncRunning = false;
  return { success: true, downloaded: done, skipped, failed, dir: dest };
});

// Baixa uma entrada da nuvem direto pra um caminho de destino (sem diálogo).
// Usado tanto pelo download unitário quanto pelo download em massa.
// onProgress(loaded, total) é chamado ~4x/seg durante a gravação.
async function downloadTelegramEntryTo(entry, bot, destPath, onProgress = null) {
  const { Readable } = require('stream');
  const partBytes = Array.isArray(entry.parts)
    ? entry.parts.reduce((s, p) => s + (p.size || 0), 0) : 0;
  const totalBytes = entry.size || partBytes || 0;
  let lastReport = 0;
  const report = (loaded, total) => {
    if (!onProgress) return;
    const now = Date.now();
    const t = total || totalBytes;
    if (now - lastReport < 200 && loaded < t) return;
    lastReport = now;
    onProgress(loaded, t);
  };
  // Arquivo fatiado: baixa todas as partes e remonta num arquivo só (streaming)
  if (entry.isSplit && Array.isArray(entry.parts) && entry.parts.length > 1) {
    const parts = entry.parts;
    const stateKey = `split|${entry.id}|${destPath}`;
    const prefixSize = (n) => prefixSizeBytes(parts, n);
    // Retomada: só continua se o parcial no disco bater com as partes feitas
    const saved = tgDlStates()[stateKey];
    let startIndex = 0, resuming = false;
    if (saved && saved.nextIndex > 0 && saved.nextIndex < parts.length
        && fs.existsSync(destPath) && fs.statSync(destPath).size === prefixSize(saved.nextIndex)) {
      startIndex = saved.nextIndex;
      resuming = true;
    }
    const ws = fs.createWriteStream(destPath, { flags: resuming ? 'a' : 'w' });
    let written = resuming ? prefixSize(startIndex) : 0;
    let partsDone = startIndex;
    try {
      for (let i = startIndex; i < parts.length; i++) {
        const pt = parts[i];
        if (!pt.fileId) { ws.destroy(); return { success: false, message: `Parte ${i + 1} sem file_id` }; }
        const info = await bot.getFile(pt.fileId);
        if (!info || !info.file_path) { ws.destroy(); return { success: false, message: `Parte ${i + 1} indisponível` }; }
        const res = await fetch(bot.fileDownloadUrl(info.file_path));
        if (!res.ok || !res.body) { ws.destroy(); return { success: false, message: `Falha ao baixar parte ${i + 1}` }; }
        const rs = Readable.fromWeb(res.body);
        for await (const chunk of rs) {
          if (!ws.write(chunk)) await new Promise(r => ws.once('drain', r));
          written += chunk.length;
          report(written, totalBytes);
        }
        partsDone = i + 1;
        tgDlSave(stateKey, partsDone, parts.length);
      }
      await new Promise((res, rej) => { ws.end(); ws.on('finish', res); ws.on('error', rej); });
      tgDlClear(stateKey);
      if (onProgress) onProgress(totalBytes || written, totalBytes);
      return { success: true, path: destPath, parts: parts.length };
    } catch (e) {
      try { ws.destroy(); } catch (e2) {}
      // Mantém o parcial quando há partes concluídas — a próxima tentativa retoma
      if (partsDone === 0) { try { fs.unlinkSync(destPath); } catch (e3) {} }
      return { success: false, message: tgDownloadError(e) };
    }
  }

  if (!entry.fileId) {
    return { success: false, message: 'Este arquivo foi enviado antes do recurso de download — reenvie-o' };
  }

  // Se for uma parte (.partNNN), baixa TODAS as partes e remonta o arquivo original
  const partInfo = parsePartName(entry.fileName);
  if (partInfo) {
    const siblings = getTelegramFiles()
      .filter(f => f.fileId && (f.folder || '') === (entry.folder || ''))
      .map(f => ({ f, p: parsePartName(f.fileName) }))
      .filter(x => x.p && x.p.stem === partInfo.stem && x.p.ext === partInfo.ext)
      .sort((a, b) => a.p.num - b.p.num);
    if (siblings.length > 1) {
      const sibTotal = siblings.reduce((s, x) => s + (x.f.size || 0), 0);
      const stateKey = `parts|${entry.id}|${destPath}`;
      const sibPrefix = (n) => prefixSizeBytes(siblings.map(x => x.f), n);
      const saved = tgDlStates()[stateKey];
      let startIdx = 0, resuming = false;
      if (saved && saved.nextIndex > 0 && saved.nextIndex < siblings.length
          && saved.total === siblings.length
          && fs.existsSync(destPath) && fs.statSync(destPath).size === sibPrefix(saved.nextIndex)) {
        startIdx = saved.nextIndex;
        resuming = true;
      }
      const ws = fs.createWriteStream(destPath, { flags: resuming ? 'a' : 'w' });
      let written = resuming ? sibPrefix(startIdx) : 0;
      let partsDone = startIdx;
      try {
        for (let i = startIdx; i < siblings.length; i++) {
          const s = siblings[i];
          let info = null;
          try { info = await bot.getFile(s.f.fileId); } catch (e) { info = null; }
          if (info && info.file_path) {
            const res = await fetch(bot.fileDownloadUrl(info.file_path));
            if (!res.ok || !res.body) { ws.destroy(); return { success: false, message: `Falha ao baixar parte ${s.p.num}` }; }
            const rs = Readable.fromWeb(res.body);
            for await (const chunk of rs) {
              if (!ws.write(chunk)) await new Promise(r => ws.once('drain', r));
            }
          } else {
            // Fallback MTProto: partes antigas >20MB que o Bot API não baixa
            const okMt = await mtprotoPipeMessageTo(s.f.messageId, ws);
            if (!okMt) { ws.destroy(); return { success: false, message: `Parte ${s.p.num} indisponível` }; }
          }
          written += s.f.size || 0;
          partsDone = i + 1;
          report(written, sibTotal || totalBytes);
          tgDlSave(stateKey, partsDone, siblings.length);
        }
        await new Promise((res2, rej) => { ws.end(); ws.on('finish', res2); ws.on('error', rej); });
        tgDlClear(stateKey);
        if (onProgress) onProgress(sibTotal || written, sibTotal || totalBytes);
        return { success: true, path: destPath, parts: siblings.length };
      } catch (e) {
        try { ws.destroy(); } catch (e2) {}
        if (partsDone === 0) { try { fs.unlinkSync(destPath); } catch (e3) {} }
        return { success: false, message: `Erro na parte: ${tgDownloadError(e)}` };
      }
    }
  }

  try {
    const info = await bot.getFile(entry.fileId);
    if (!info || !info.file_path) {
      // Fallback MTProto (arquivo legado >20MB que o Bot API não baixa)
      const fb = await mtprotoDownloadMessageTo(entry.messageId, destPath, report);
      if (fb) { if (onProgress) onProgress(totalBytes || 0, totalBytes); return { success: true, path: destPath, via: 'mtproto' }; }
      return { success: false, message: 'Arquivo indisponível no Telegram' };
    }
    const res = await fetch(bot.fileDownloadUrl(info.file_path));
    if (!res.ok || !res.body) return { success: false, message: `Falha no download (${res.status})` };
    const total = Number(res.headers.get('content-length')) || totalBytes;
    const ws = fs.createWriteStream(destPath);
    let loaded = 0;
    try {
      const rs = Readable.fromWeb(res.body);
      for await (const chunk of rs) {
        if (!ws.write(chunk)) await new Promise(r => ws.once('drain', r));
        loaded += chunk.length;
        report(loaded, total);
      }
      await new Promise((res2, rej) => { ws.end(); ws.on('finish', res2); ws.on('error', rej); });
    } catch (e2) {
      try { ws.destroy(); fs.unlinkSync(destPath); } catch (e3) {}
      return { success: false, message: tgDownloadError(e2) };
    }
    if (onProgress) onProgress(loaded, total);
    return { success: true, path: destPath };
  } catch (e) {
    // Fallback MTProto quando o Bot API falha (ex.: "file is too big")
    try { fs.unlinkSync(destPath); } catch (e2) {}
    const fb = await mtprotoDownloadMessageTo(entry.messageId, destPath, report);
    if (fb) { if (onProgress) onProgress(totalBytes || 0, totalBytes); return { success: true, path: destPath, via: 'mtproto' }; }
    return { success: false, message: tgDownloadError(e) };
  }
}

ipcMain.handle('telegram-download-file', async (_event, id) => {
  const entry = getTelegramFiles().find(f => f.id === id);
  if (!entry) return { success: false, message: 'Arquivo não encontrado' };
  const bot = ensureTelegramBot();
  if (!bot) return { success: false, message: 'Bot não conectado' };

  const save = await dialog.showSaveDialog(mainWindow, {
    title: 'Salvar arquivo da nuvem',
    defaultPath: path.join(app.getPath('downloads'), entry.fileName)
  });
  if (save.canceled || !save.filePath) return { success: false, canceled: true };
  const size = entry.size || 0;
  const r = await downloadTelegramEntryTo(entry, bot, save.filePath, (loaded, total) => {
    sendTelegramDownloadProgress({
      fileName: entry.fileName, loaded, size: total || size,
      percent: total ? Math.min(100, Math.floor((loaded / total) * 100)) : 0
    });
  });
  sendTelegramDownloadProgress({ fileName: entry.fileName, percent: 100, finished: true, size });
  return r;
});

// Download em massa: escolhe UMA pasta e baixa todos os ids selecionados
ipcMain.handle('telegram-download-files', async (_event, ids) => {
  const list = Array.isArray(ids) ? ids.slice(0, 200) : [];
  if (!list.length) return { success: false, message: 'Nenhum arquivo selecionado' };
  const bot = ensureTelegramBot();
  if (!bot) return { success: false, message: 'Bot não conectado' };
  const dir = await dialog.showOpenDialog(mainWindow, {
    title: 'Escolha a pasta de destino',
    defaultPath: app.getPath('downloads'),
    properties: ['openDirectory', 'createDirectory']
  });
  if (dir.canceled || !dir.filePaths[0]) return { success: false, canceled: true };
  const destDir = dir.filePaths[0];
  const files = getTelegramFiles();
  // Dedup de partes: só baixa o primeiro .partNNN de cada grupo (a mesclagem
  // pega todas as irmãs de uma vez)
  const partGroups = new Map();
  for (const f of files) {
    const p = parsePartName(f.fileName);
    if (p) {
      const k = partGroupKey(f.folder, p);
      if (!partGroups.has(k) || p.num < partGroups.get(k)) partGroups.set(k, p.num);
    }
  }
  const results = [];
  let done = 0, failed = 0;
  for (const id of list) {
    const entry = files.find(f => f.id === id);
    if (!entry) { failed++; continue; }
    const pn = parsePartName(entry.fileName);
    if (pn) {
      const k = partGroupKey(entry.folder, pn);
      const min = partGroups.get(k);
      // Pula partes que não são a primeira do grupo (evita duplicar a mesclagem)
      const siblings = files.filter(x => {
        const p2 = parsePartName(x.fileName);
        return p2 && p2.stem === pn.stem && p2.ext === pn.ext && (x.folder || '') === (entry.folder || '');
      });
      if (siblings.length > 1 && pn.num !== min) continue;
    }
    // Nome de destino: partes mescladas viram stem+ext
    let destName = entry.fileName;
    if (pn && files.filter(x => { const p2 = parsePartName(x.fileName); return p2 && p2.stem === pn.stem && p2.ext === pn.ext && (x.folder || '') === (entry.folder || ''); }).length > 1) {
      destName = `${pn.stem}${pn.ext}`;
    }
    let dest = path.join(destDir, destName);
    // Evita sobrescrever: nome (1), nome (2)...
    if (fs.existsSync(dest)) {
      const ext = path.extname(destName), stem = destName.slice(0, destName.length - ext.length);
      let n = 1;
      while (fs.existsSync(path.join(destDir, `${stem} (${n})${ext}`))) n++;
      dest = path.join(destDir, `${stem} (${n})${ext}`);
    }
    const fileSize = entry.size || 0;
    const r = await downloadTelegramEntryTo(entry, bot, dest, (loaded, size) => {
      sendTelegramDownloadProgress({
        done: done + failed, total: list.length, fileName: entry.fileName,
        loaded, size: size || fileSize,
        percent: size ? Math.min(100, Math.floor((loaded / size) * 100)) : 0
      });
    });
    if (r.success) done++; else { failed++; results.push(`${entry.fileName}: ${r.message || 'falha'}`); }
    // Progresso pro renderer
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('telegram-download-progress', { done: done + failed, total: list.length, fileName: entry.fileName, percent: 100, finished: true, size: fileSize });
    }
  }
  return { success: failed === 0, done, failed, dir: destDir, errors: results.slice(0, 10) };
});

// Envia uma cópia do arquivo da nuvem pra um chat qualquer que o bot conhece
async function sendTelegramCopy(entry, bot, chatId) {
  const caption = `📤 ${entry.title || entry.fileName}${entry.folder ? `\n📁 ${entry.folder}` : ''}`;
  // Arquivo fatiado: manda as partes (o destino remonta se precisar)
  if (entry.isSplit && Array.isArray(entry.parts) && entry.parts.length > 1) {
    for (const pt of entry.parts) {
      if (!pt.fileId) continue;
      await bot.sendDocumentById(chatId, pt.fileId, { caption: `${caption} (parte)` });
    }
    return { success: true };
  }
  if (!entry.fileId) return { success: false, message: 'Arquivo sem file_id — reenvie-o' };
  await bot.sendDocumentById(chatId, entry.fileId, { caption });
  return { success: true };
}

// Chats que o bot conhece (aprendidos de mensagens recebidas) — destinos do "Enviar cópia"
ipcMain.handle('telegram-get-chats', () => {
  const list = store.get('telegram.knownChats', []);
  const owner = store.get('telegram.ownerChatId', '');
  const chats = list.map(c => ({ ...c }));
  // Garante que o privado do dono apareça mesmo se nunca mandou texto depois do /start
  if (owner && !chats.some(c => c.id === owner)) {
    chats.unshift({ id: owner, type: 'private', title: 'Meu privado' });
  }
  // Ordem: privado do dono → destinos nomeados via /grupo e /privado → resto
  chats.sort((a, b) => {
    const score = (c) => (c.id === owner ? 0 : c.manual ? 1 : 2);
    return score(a) - score(b);
  });
  return { success: true, chats };
});

// Envia uma cópia do arquivo pro chat PRIVADO do dono (não pro grupo da nuvem)
ipcMain.handle('telegram-send-private', async (_event, id) => {
  const entry = getTelegramFiles().find(f => f.id === id);
  if (!entry) return { success: false, message: 'Arquivo não encontrado' };
  const bot = ensureTelegramBot();
  if (!bot) return { success: false, message: 'Bot não conectado' };
  const ownerId = store.get('telegram.ownerChatId', '');
  if (!ownerId) return { success: false, message: 'Chat privado não identificado — envie /start pro bot no privado uma vez' };
  try {
    return await sendTelegramCopy(entry, bot, ownerId);
  } catch (e) {
    return { success: false, message: e.message };
  }
});

// Envia uma cópia pra um destino escolhido (privado ou grupo conhecido)
ipcMain.handle('telegram-send-copy', async (_event, { id, chatId } = {}) => {
  const entry = getTelegramFiles().find(f => f.id === id);
  if (!entry) return { success: false, message: 'Arquivo não encontrado' };
  if (!chatId) return { success: false, message: 'Destino não informado' };
  const bot = ensureTelegramBot();
  if (!bot) return { success: false, message: 'Bot não conectado' };
  try {
    return await sendTelegramCopy(entry, bot, String(chatId));
  } catch (e) {
    return { success: false, message: e.message };
  }
});

// ===== Contatos via MTProto (Nuvem 2) — enviar links/arquivos da Nuvem 1 =====
ipcMain.handle('mtproto-search-contacts', async (_e, q) => {
  try {
    const st = await mtproto.status();
    if (!st || !st.authorized) return { success: false, message: 'Nuvem 2 (MTProto) não está conectada — faça login nela primeiro' };
    return await mtproto.searchContacts(q);
  } catch (e) {
    return { success: false, message: e.message || 'Falha ao buscar contatos' };
  }
});

ipcMain.handle('mtproto-send-text', async (_e, { key, text } = {}) => {
  try {
    return await mtproto.sendTextToPeer(key, text);
  } catch (e) {
    return { success: false, message: e.message || 'Falha ao enviar' };
  }
});

// Envia um arquivo da Nuvem 1 pra um contato MTProto: baixa pra temp e sobe
ipcMain.handle('mtproto-send-entry', async (_e, { key, id } = {}) => {
  try {
    const entry = getTelegramFiles().find(f => f.id === id);
    if (!entry) return { success: false, message: 'Arquivo não encontrado' };
    if (entry.isLink) {
      return await mtproto.sendTextToPeer(key, `🔗 ${entry.fileName}\n${entry.url}`);
    }
    const bot = ensureTelegramBot();
    if (!bot) return { success: false, message: 'Bot não conectado' };
    const tmp = path.join(app.getPath('temp'), `td-send-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    const dl = await downloadTelegramEntryTo(entry, bot, tmp, null);
    if (!dl || !dl.success) return { success: false, message: (dl && dl.message) || 'Falha ao baixar o arquivo' };
    try {
      return await mtproto.sendFileToPeer(key, dl.path || tmp, { caption: entry.fileName });
    } finally {
      try { fs.unlinkSync(dl.path || tmp); } catch (_) {}
    }
  } catch (e) {
    return { success: false, message: e.message || 'Falha ao enviar' };
  }
});

// ===== Pastas virtuais da nuvem =====
ipcMain.handle('telegram-get-folders', () => {
  const fromFiles = getTelegramFiles().map(f => f.folder).filter(Boolean);
  const custom = store.get('telegramFolders', []);
  return [...new Set([...custom, ...fromFiles])].sort((a, b) => a.localeCompare(b));
});

ipcMain.handle('telegram-create-folder', (_event, name) => {
  const clean = String(name || '').trim().slice(0, 60);
  if (!clean) return { success: false, message: 'Nome vazio' };
  const folders = store.get('telegramFolders', []);
  if (!folders.includes(clean)) { folders.push(clean); store.set('telegramFolders', folders); }
  return { success: true };
});

ipcMain.handle('telegram-move-file', (_event, { id, folder }) => {
  const list = getTelegramFiles();
  const entry = list.find(f => f.id === id);
  if (!entry) return { success: false, message: 'Arquivo não encontrado' };
  entry.folder = String(folder || '').slice(0, 60);
  saveTelegramFiles(list);
  return { success: true };
});

ipcMain.handle('telegram-delete-folder', async (_event, folderName) => {
  const bot = ensureTelegramBot();
  const list = getTelegramFiles();
  // Remove arquivos da pasta e subpastas (folder === name ou name/...)
  const match = (f) => (f.folder || '') === folderName || (f.folder || '').startsWith(folderName + '/');
  const targets = list.filter(match);
  for (const e of targets) {
    const msgIds = (e.isSplit && Array.isArray(e.parts))
      ? e.parts.map(p => p.messageId).filter(Boolean)
      : (e.messageId ? [e.messageId] : []);
    for (const mid of msgIds) {
      try {
        if (bot) await bot.deleteMessage(e.chatId || telegramChatId, mid);
      } catch (err) {}
    }
  }
  saveTelegramFiles(list.filter(f => !match(f)));
  const folders = store.get('telegramFolders', []).filter(x => x !== folderName);
  store.set('telegramFolders', folders);
  return { success: true, removed: targets.length };
});

ipcMain.handle('telegram-rename-folder', (_event, { oldName, newName }) => {
  const clean = String(newName || '').trim().slice(0, 120);
  if (!clean || clean === oldName) return { success: false, message: 'Nome inválido' };
  const list = getTelegramFiles();
  // Renomeia a pasta e todos os subcaminhos (a/b → novo/b)
  list.forEach(f => {
    const fo = f.folder || '';
    if (fo === oldName) f.folder = clean;
    else if (fo.startsWith(oldName + '/')) f.folder = clean + fo.slice(oldName.length);
  });
  saveTelegramFiles(list);
  const folders = store.get('telegramFolders', []);
  const idx = folders.indexOf(oldName);
  if (idx !== -1) { folders[idx] = clean; store.set('telegramFolders', folders); }
  const icons = store.get('telegramFolderIcons', {});
  if (icons[oldName] !== undefined) { icons[clean] = icons[oldName]; delete icons[oldName]; store.set('telegramFolderIcons', icons); }
  return { success: true };
});

ipcMain.handle('telegram-move-folder', (_event, { from, to }) => {
  const src = String(from || '').trim();
  const dest = String(to || '').trim();
  if (!src) return { success: false, message: 'Pasta origem inválida' };
  if (dest === src || dest.startsWith(src + '/')) return { success: false, message: 'Não pode mover pra dentro de si mesma' };
  const seg = src.split('/').pop();
  const newPath = dest ? `${dest}/${seg}` : seg;
  if (newPath === src) return { success: false, message: 'Já está nesse local' };
  // reusa a lógica de rename com o novo caminho completo
  return renameTelegramFolderPrefix(src, newPath);
});

function renameTelegramFolderPrefix(oldName, newName) {
  const clean = String(newName || '').trim().slice(0, 120);
  if (!clean || clean === oldName) return { success: false, message: 'Nome inválido' };
  const list = getTelegramFiles();
  list.forEach(f => {
    const fo = f.folder || '';
    if (fo === oldName) f.folder = clean;
    else if (fo.startsWith(oldName + '/')) f.folder = clean + fo.slice(oldName.length);
  });
  saveTelegramFiles(list);
  const folders = store.get('telegramFolders', []);
  const idx = folders.indexOf(oldName);
  if (idx !== -1) { folders[idx] = clean; store.set('telegramFolders', folders); }
  const icons = store.get('telegramFolderIcons', {});
  if (icons[oldName] !== undefined) { icons[clean] = icons[oldName]; delete icons[oldName]; store.set('telegramFolderIcons', icons); }
  const colors = store.get('telegramFolderColors', {});
  if (colors[oldName] !== undefined) { colors[clean] = colors[oldName]; delete colors[oldName]; store.set('telegramFolderColors', colors); }
  const favs = store.get('telegramFavorites', { folders: [], files: [] });
  const fi = favs.folders.indexOf(oldName);
  if (fi !== -1) { favs.folders[fi] = clean; store.set('telegramFavorites', favs); }
  return { success: true };
}

// Baixa todos os arquivos de uma pasta da nuvem pra um tmpDir e compacta em .zip.
// Streaming: nada é carregado inteiro na RAM. onProgress({loaded,total,percent,fileName})
// é chamado ~4x/seg durante o download. Retorna { success, zipPath, tmpDir, count }.
async function stageCloudFolderZip(folderName, onProgress = null) {
  const { Readable } = require('stream');
  const entries = getTelegramFiles().filter(f => {
    const fo = f.folder || '';
    return (fo === folderName || fo.startsWith(folderName + '/')) && f.fileId && !f.trashDate;
  });
  if (!entries.length) return { success: false, message: 'Pasta vazia ou sem arquivos com file_id (reenvie arquivos antigos)' };
  const bot = ensureTelegramBot();
  if (!bot) return { success: false, message: 'Bot não conectado' };
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdcloud-'));

  // Total de bytes a baixar (partes contam individualmente; split usa a soma das partes)
  const entryBytes = (e) => (e.isSplit && Array.isArray(e.parts) && e.parts.length > 1)
    ? e.parts.reduce((s, p) => s + (p.size || 0), 0)
    : (e.size || 0);
  const totalBytes = entries.reduce((s, e) => s + entryBytes(e), 0);
  let loadedBytes = 0, lastProgReport = 0;
  const reportProgress = (fileName) => {
    if (!onProgress) return;
    const now = Date.now();
    if (now - lastProgReport < 200 && loadedBytes < totalBytes) return;
    lastProgReport = now;
    try {
      onProgress({
        fileName, loaded: loadedBytes, size: totalBytes,
        percent: totalBytes ? Math.min(100, Math.floor((loadedBytes / totalBytes) * 100)) : 0
      });
    } catch (_) {}
  };
  // Baixa um file_id do bot direto pra um WriteStream (lê em chunks)
  const pipeFileIdTo = async (fileId, ws, onChunk) => {
    const info = await bot.getFile(fileId);
    if (!info || !info.file_path) throw new Error('arquivo indisponível');
    const res = await fetch(bot.fileDownloadUrl(info.file_path));
    if (!res.ok || !res.body) throw new Error(`falha no download (${res.status})`);
    for await (const chunk of Readable.fromWeb(res.body)) {
      if (!ws.write(chunk)) await new Promise(r => ws.once('drain', r));
      loadedBytes += chunk.length;
      if (onChunk) onChunk(chunk.length);
      reportProgress();
    }
  };
  // caminho relativo dentro do zip: folder "raiz/sub" → "sub/"
  const relDir = (e) => {
    const fo = e.folder || '';
    return fo === folderName ? '' : fo.startsWith(folderName + '/') ? fo.slice(folderName.length + 1) : '';
  };
  const destPathFor = (rel, fileName) => {
    const safeName = fileName.replace(/[<>:"/\\|?*]/g, '_');
    const destDir = rel ? path.join(tmpDir, ...rel.split('/').map(s => s.replace(/[<>:"/\\|?*]/g, '_'))) : tmpDir;
    fs.mkdirSync(destDir, { recursive: true });
    return path.join(destDir, safeName);
  };
  const streamTo = async (destPath, writeFn) => {
    const ws = fs.createWriteStream(destPath);
    try {
      await writeFn(ws);
      await new Promise((res, rej) => { ws.end(); ws.on('finish', res); ws.on('error', rej); });
      return true;
    } catch (err) {
      try { ws.destroy(); fs.unlinkSync(destPath); } catch (e2) {}
      return false;
    }
  };
  // Baixa as partes de um arquivo fatiado direto pra um arquivo destino (streaming)
  const downloadSplitTo = async (e, destPath) => streamTo(destPath, async (ws) => {
    for (const pt of e.parts) {
      if (!pt.fileId) throw new Error('parte sem file_id');
      await pipeFileIdTo(pt.fileId, ws);
    }
  });
  // Arquivo normal: stream direto pro destino
  const downloadNormalTo = async (e, destPath) => streamTo(destPath, async (ws) => {
    await pipeFileIdTo(e.fileId, ws);
  });
  try {
    // Separa partes (.partNNN legadas e arquivos fatiados novos) das entradas normais
    const partEntries = [];
    const normalEntries = [];
    const splitEntries = [];
    for (const e of entries) {
      if (e.isSplit && Array.isArray(e.parts) && e.parts.length > 1) splitEntries.push(e);
      else if (parsePartName(e.fileName)) partEntries.push(e);
      else normalEntries.push(e);
    }
    // Baixa arquivos normais preservando subpastas
    for (const e of normalEntries) {
      reportProgress(e.fileName);
      try {
        await downloadNormalTo(e, destPathFor(relDir(e), e.fileName));
      } catch (err) { /* pula arquivo com falha */ }
    }
    // Arquivos fatiados (entrada única): remonta as partes no destino
    for (const e of splitEntries) {
      reportProgress(e.fileName);
      try {
        await downloadSplitTo(e, destPathFor(relDir(e), e.fileName));
      } catch (err) { /* pula arquivo com falha */ }
    }
    // Remonta partes: agrupa por pasta+stem+ext e escreve em streaming (sem Buffer.concat)
    const groups = new Map();
    for (const e of partEntries) {
      const p = parsePartName(e.fileName);
      const key = partGroupKey(e.folder, p);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ e, num: p.num });
    }
    for (const [, parts] of groups) {
      try {
        parts.sort((a, b) => a.num - b.num);
        const first = parts[0];
        const p = parsePartName(first.e.fileName);
        const dest = destPathFor(relDir(first.e), `${p.stem}${p.ext}`);
        const ok = await streamTo(dest, async (ws) => {
          for (const pt of parts) {
            await pipeFileIdTo(pt.e.fileId, ws);
          }
        });
        if (!ok) { try { fs.unlinkSync(dest); } catch (e2) {} }
      } catch (err) { /* pula grupo com falha */ }
    }
    if (onProgress) onProgress({ fileName: `Pasta ${folderName}`, loaded: totalBytes, size: totalBytes, percent: 100, finished: true });
    const zipPath = path.join(os.tmpdir(), `tdfolder-${Date.now()}.zip`);
    await new Promise((resolve) => {
      const ps = spawn('powershell.exe', ['-NoProfile', '-Command',
        `Compress-Archive -Path '${tmpDir.replace(/'/g, "''")}\\*' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`],
        { windowsHide: true });
      ps.on('close', resolve);
      ps.on('error', resolve);
    });
    if (!fs.existsSync(zipPath)) {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
      return { success: false, message: 'Falha ao compactar a pasta' };
    }
    return { success: true, zipPath, tmpDir, count: entries.length };
  } catch (e) {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e2) {}
    return { success: false, message: e.message };
  }
}

function cleanupStagedFolder(staged) {
  try { if (staged.tmpDir) fs.rmSync(staged.tmpDir, { recursive: true, force: true }); } catch (e) {}
  try { if (staged.zipPath) fs.unlinkSync(staged.zipPath); } catch (e) {}
}

ipcMain.handle('telegram-download-folder', async (_event, folderName) => {
  const staged = await stageCloudFolderZip(folderName, (p) => {
    sendTelegramDownloadProgress({
      fileName: `📁 ${folderName}`, loaded: p.loaded, size: p.size || p.loaded,
      percent: p.percent, folderZip: true
    });
  });
  if (!staged.success) return staged;
  const { zipPath, count } = staged;
  try {
    const save = await dialog.showSaveDialog(mainWindow, {
      title: 'Salvar pasta da nuvem',
      defaultPath: path.join(app.getPath('downloads'), `${folderName || 'nuvem'}.zip`)
    });
    if (save.canceled || !save.filePath) return { success: false, canceled: true };
    fs.copyFileSync(zipPath, save.filePath);
    return { success: true, path: save.filePath, count };
  } finally {
    cleanupStagedFolder(staged);
  }
});

// Envia a pasta inteira como .zip pra um destino (privado ou grupo conhecido)
ipcMain.handle('telegram-send-folder', async (_event, { folder, chatId } = {}) => {
  if (!folder) return { success: false, message: 'Pasta não informada' };
  if (!chatId) return { success: false, message: 'Destino não informado' };
  const bot = ensureTelegramBot();
  if (!bot) return { success: false, message: 'Bot não conectado' };
  const staged = await stageCloudFolderZip(folder, (p) => {
    sendTelegramDownloadProgress({
      fileName: `📁 ${folder}`, loaded: p.loaded, size: p.size || p.loaded,
      percent: p.percent, folderZip: true
    });
  });
  if (!staged.success) return staged;
  const MAXPART = 45 * 1024 * 1024;
  const partPaths = [];
  try {
    const zipSize = fs.statSync(staged.zipPath).size;
    const safeFolder = String(folder).split('/').pop().replace(/[<>:"/\\|?*]/g, '_') || 'nuvem';
    const zipName = `${safeFolder}.zip`;
    const caption = `📦 Pasta "${folder}" — ${staged.count} arquivo(s) da nuvem TurboDown`;
    if (zipSize <= MAXPART) {
      // Cabe direto: envia o zip inteiro
      await bot.sendDocument(String(chatId), staged.zipPath, { caption, filename: zipName });
      return { success: true, count: staged.count, size: zipSize, parts: 1 };
    }
    // Zip grande: fatia em partes de 45MB e envia uma a uma
    // (o destinatário junta as partes na ordem pra remontar o .zip)
    const partCount = Math.ceil(zipSize / MAXPART);
    if (partCount > 50) {
      return { success: false, message: `Pasta compactada muito grande (${formatBytesTg(zipSize)}) — acima de ~2GB não dá pra enviar` };
    }
    const stem = zipName.replace(/\.zip$/i, '');
    for (let i = 0; i < partCount; i++) {
      const len = Math.min(MAXPART, zipSize - i * MAXPART);
      const pp = path.join(os.tmpdir(), `tdsend-${Date.now()}-${i}.part`);
      await extractPartAsync(staged.zipPath, i, i * MAXPART, len, pp);
      partPaths.push(pp);
      const pn = `${stem}.part${String(i + 1).padStart(3, '0')}.zip`;
      await bot.sendDocument(String(chatId), pp, {
        caption: `${caption}\n📎 Parte ${i + 1}/${partCount} — junte as partes em ordem pra remontar o .zip`,
        filename: pn
      });
      try { fs.unlinkSync(pp); } catch (e) {}
    }
    return { success: true, count: staged.count, size: zipSize, parts: partCount };
  } catch (e) {
    return { success: false, message: e.message };
  } finally {
    for (const pp of partPaths) { try { fs.unlinkSync(pp); } catch (e) {} }
    cleanupStagedFolder(staged);
  }
});

// Drag & drop: recebe paths de arquivos/pastas, zipa pastas e sobe (com split se >48MB)
// Drag & drop: recebe grupos [{name, files:[{path, rel}]}] — mantém arquivos na pasta de origem
ipcMain.handle('telegram-upload-dropped', async (_event, payload, targetFolder) => {
  const bot = ensureTelegramBot();
  if (!bot || !telegramChatId) return { success: false, message: 'Bot não conectado' };
  let groups = [];
  if (Array.isArray(payload) && payload[0] && Array.isArray(payload[0].files)) {
    groups = payload;
  } else if (Array.isArray(payload)) {
    groups = [{ name: '', files: payload.filter(p => typeof p === 'string' && fs.existsSync(p)).map(p => ({ path: p, rel: '' })) }];
  }
  const MAX = 45 * 1024 * 1024;
  let ok = 0, fail = 0;
  for (const g of groups) {
    for (const f of (g.files || [])) {
      const p = f.path;
      if (!p || !fs.existsSync(p)) continue;
      try {
        const st = fs.statSync(p);
        if (!st.isFile()) continue;
        const sub = (f.rel || '').split('/').filter(Boolean).slice(0, -1).join('/');
        const tf = String(targetFolder || '').trim();
        const folder = tf
          ? (g.name ? `${tf}/${g.name}${sub ? '/' + sub : ''}` : (sub ? `${tf}/${sub}` : tf))
          : (g.name ? (sub ? `${g.name}/${sub}` : g.name)
            : (path.basename(path.dirname(p)) || 'Enviados'));
        const baseName = path.basename(p);
        const emit = (type, size, msg) => mainWindow?.webContents.send('telegram-upload-event', { type, fileName: baseName, size, message: msg || '' });
        let attempts = 0, succeeded = 0;
        const tryUpload = async (up, name, mType) => {
          attempts++;
          const r = await uploadToTelegram(up, name, mType, null, { source: 'manual', folder });
          if (r.success) succeeded++;
          return r;
        };
        if (st.size <= MAX) {
          emit('start', st.size);
          const res = await tryUpload(p, baseName, detectTelegramMediaType(p));
          emit(res.success ? 'done' : 'error', st.size, res.reason);
        } else {
          // >45MB: uploadToTelegram resolve zip/split internamente e grava 1 entrada só
          emit('start', st.size);
          const res = await tryUpload(p, baseName, detectTelegramMediaType(p));
          emit(res.success ? 'done' : 'error', st.size, res.reason);
        }
        // Modo nuvem: apaga o arquivo local só se TODAS as partes subiram
        if (succeeded === attempts && attempts > 0) { ok += succeeded; }
        else fail += attempts - succeeded;
        if (succeeded === attempts && attempts > 0 && telegramDeleteAfterUpload) {
          try { fs.unlinkSync(p); cleanupEmptyDirs(p); } catch (e) {}
        }
      } catch (e) { fail++; }
    }
  }
  return { success: true, ok, fail };
});

// Lixeira: marca como excluído sem apagar do Telegram (restaurável por 30 dias)
ipcMain.handle('telegram-delete-file', async (_event, id) => {
  const list = getTelegramFiles();
  const entry = list.find(f => f.id === id);
  if (!entry) return { success: false, message: 'Arquivo não encontrado no índice' };
  entry.trashDate = Date.now();
  saveTelegramFiles(list);
  return { success: true };
});

ipcMain.handle('telegram-restore-file', async (_event, id) => {
  const list = getTelegramFiles();
  const entry = list.find(f => f.id === id);
  if (!entry) return { success: false, message: 'Arquivo não encontrado' };
  delete entry.trashDate;
  saveTelegramFiles(list);
  return { success: true };
});

// Exclui de vez: apaga a mensagem no Telegram e remove do índice
ipcMain.handle('telegram-delete-forever', async (_event, id) => {
  const list = getTelegramFiles();
  const entry = list.find(f => f.id === id);
  if (!entry) return { success: false, message: 'Arquivo não encontrado no índice' };
  const bot = ensureTelegramBot();
  const msgIds = [];
  if (entry.isSplit && Array.isArray(entry.parts)) {
    for (const pt of entry.parts) if (pt.messageId) msgIds.push(pt.messageId);
  } else if (entry.messageId) {
    msgIds.push(entry.messageId);
  }
  if (bot && telegramChatId) {
    for (const mid of msgIds) {
      try { await bot.deleteMessage(telegramChatId, mid); } catch (e) {
        console.warn('Falha ao deletar mensagem no Telegram:', e.message);
      }
    }
  }
  saveTelegramFiles(list.filter(f => f.id !== id));
  return { success: true };
});

// Move vários arquivos de uma vez
ipcMain.handle('telegram-move-files', async (_event, { ids, folder }) => {
  const list = getTelegramFiles();
  const set = new Set(ids || []);
  const clean = String(folder || '').slice(0, 120);
  let moved = 0;
  list.forEach(f => { if (set.has(f.id)) { f.folder = clean; moved++; } });
  saveTelegramFiles(list);
  return { success: true, moved };
});

// Ícone emoji customizado por pasta
ipcMain.handle('telegram-set-folder-icon', (_event, { path: fp, icon }) => {
  const icons = store.get('telegramFolderIcons', {});
  const key = String(fp || '').slice(0, 120);
  if (!key) return { success: false };
  icons[key] = String(icon || '').slice(0, 8) || '📁';
  store.set('telegramFolderIcons', icons);
  return { success: true };
});

ipcMain.handle('telegram-get-folder-icons', () => store.get('telegramFolderIcons', {}));

// ===== Cor customizável por pasta =====
ipcMain.handle('telegram-set-folder-color', (_event, { path: fp, color }) => {
  const colors = store.get('telegramFolderColors', {});
  const key = String(fp || '').slice(0, 120);
  if (!key) return { success: false };
  if (!color) delete colors[key];
  else colors[key] = String(color).slice(0, 20);
  store.set('telegramFolderColors', colors);
  return { success: true };
});

ipcMain.handle('telegram-get-folder-colors', () => store.get('telegramFolderColors', {}));

// ===== Favoritos =====
ipcMain.handle('telegram-get-favorites', () => store.get('telegramFavorites', { folders: [], files: [] }));

ipcMain.handle('telegram-toggle-favorite', (_event, { type, value }) => {
  const favs = store.get('telegramFavorites', { folders: [], files: [] });
  const key = type === 'folder' ? 'folders' : 'files';
  const v = String(value || '');
  const idx = favs[key].indexOf(v);
  if (idx === -1) favs[key].push(v); else favs[key].splice(idx, 1);
  store.set('telegramFavorites', favs);
  return { success: true, favorited: idx === -1 };
});

// Preview: baixa o arquivo para temp (streaming) e retorna o caminho local.
// Usa o downloader completo — suporta arquivos fatiados, partes .partNNN
// mescladas e o fallback MTProto para arquivos grandes legados.
// Reconstrói o índice da Nuvem 1 varrendo o histórico do grupo via MTProto:
// entradas que existem no Telegram mas faltam no índice local são recriadas
// (recupera arquivos perdidos pelo antigo limite de 500).
ipcMain.handle('telegram-rebuild-index', async () => {
  try {
    const idx = await mtproto.getIndex(true);
    if (!idx || !idx.success || !Array.isArray(idx.files)) {
      return { success: false, message: (idx && idx.message) || 'Nuvem 2 não está conectada — entre nela primeiro' };
    }
    const list = getTelegramFiles();
    const known = new Set(list.map(f => Number(f.messageId)).filter(Boolean));
    let added = 0;
    for (const e of idx.files) {
      const mid = Number(e.messageId);
      if (!mid || known.has(mid)) continue;
      list.unshift({
        ...e,
        id: `mt-${mid}`,
        // folder vem da legenda "[Pasta] título" — já organizado na origem
        folder: e.folder || '',
        source: 'rebuild'
      });
      known.add(mid);
      added++;
    }
    if (added) { saveTelegramFiles(list); if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('telegram-files-changed'); }
    return { success: true, added, scanned: idx.files.length };
  } catch (e) {
    return { success: false, message: e.message };
  }
});

ipcMain.handle('telegram-preview-file', async (_event, id) => {
  const entry = getTelegramFiles().find(f => f.id === id);
  if (!entry) return { success: false, message: 'Arquivo não encontrado' };
  const bot = ensureTelegramBot();
  if (!bot) return { success: false, message: 'Bot não conectado' };
  const ext = path.extname(entry.fileName) || '';
  const tmp = path.join(os.tmpdir(), `tdpreview-${Date.now()}${ext}`);
  const r = await downloadTelegramEntryTo(entry, bot, tmp, (loaded, total) => {
    sendTelegramDownloadProgress({
      fileName: entry.fileName, loaded, size: total || entry.size || 0,
      percent: total ? Math.min(100, Math.floor((loaded / total) * 100)) : 0,
      preview: true
    });
  });
  if (!r.success) {
    try { fs.unlinkSync(tmp); } catch (e) {}
    return r;
  }
  sendTelegramDownloadProgress({ fileName: entry.fileName, percent: 100, finished: true, preview: true, size: entry.size || 0 });
  return { success: true, path: tmp, name: entry.fileName, ext };
});

ipcMain.handle('telegram-upload-path', async (_event, filePath) => {
  const bot = ensureTelegramBot();
  if (!bot || !telegramChatId) return { success: false, message: 'Bot não conectado' };
  const p = resolveExistingPath(String(filePath || '').trim());
  if (!p || !fs.existsSync(p) || !fs.statSync(p).isFile()) {
    return { success: false, message: 'Arquivo inválido' };
  }
  const size = fs.statSync(p).size;
  if (size > 20 * 1024 * 1024 * 1024) {
    return { success: false, message: 'Arquivo maior que 20GB' };
  }
  mainWindow?.webContents.send('telegram-upload-event', { type: 'start', fileName: path.basename(p), size });
  const result = await uploadToTelegram(p, path.basename(p), detectTelegramMediaType(p), null, { source: 'manual', folder: 'Enviados' });
  mainWindow?.webContents.send('telegram-upload-event', {
    type: result.success ? 'done' : 'error',
    fileName: path.basename(p),
    size,
    message: result.reason || ''
  });
  return result.success ? { success: true } : { success: false, message: result.reason || 'Falha no envio' };
});

ipcMain.handle('telegram-pick-upload-file', async (_event, targetFolder) => {
  const bot = ensureTelegramBot();
  if (!bot || !telegramChatId) return { success: false, message: 'Bot não conectado', canceled: false };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Enviar arquivo para o Telegram',
    properties: ['openFile'],
    filters: [{ name: 'Todos os arquivos', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths.length) return { success: false, canceled: true };
  const p = result.filePaths[0];
  const size = fs.statSync(p).size;
  // Arquivos gigantes (>2GB) são fatiados em partes de 45MB automaticamente
  if (size > 20 * 1024 * 1024 * 1024) {
    return { success: false, message: 'Arquivo maior que 20GB' };
  }
  const destFolder = String(targetFolder || '').trim() || 'Enviados';
  mainWindow?.webContents.send('telegram-upload-event', { type: 'start', fileName: path.basename(p), size });
  const res = await uploadToTelegram(p, path.basename(p), detectTelegramMediaType(p), null, { source: 'manual', folder: destFolder });
  mainWindow?.webContents.send('telegram-upload-event', {
    type: res.success ? 'done' : 'error',
    fileName: path.basename(p),
    size,
    message: res.reason || ''
  });
  return res.success ? { success: true } : { success: false, message: res.reason || 'Falha no envio' };
});

ipcMain.handle('telegram-pick-upload-folder', async (_event, targetFolder) => {
  const bot = ensureTelegramBot();
  if (!bot || !telegramChatId) return { success: false, message: 'Bot não conectado', canceled: false };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Enviar pasta para o Telegram',
    properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths.length) return { success: false, canceled: true };
  const dir = result.filePaths[0];
  const files = [];
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) files.push(full);
    }
  };
  walk(dir);
  const folderName = String(targetFolder || '').trim() || path.basename(dir) || 'Enviados';
  // Preserva subpastas: arquivo em dir/Aula 1/x.mp4 → nuvem "Pasta/Aula 1"
  const toCloudFolder = (full) => {
    const rel = path.relative(dir, path.dirname(full));
    if (!rel) return folderName;
    const sub = rel.split(path.sep).join('/');
    return `${folderName}/${sub}`.slice(0, 200);
  };
  let ok = 0, fail = 0;
  for (const f of files) {
    const st = fs.statSync(f);
    if (st.size > 20 * 1024 * 1024 * 1024) { fail++; continue; }
    const cloudFolder = toCloudFolder(f);
    mainWindow?.webContents.send('telegram-upload-event', { type: 'start', fileName: path.basename(f), size: st.size });
    const res = await uploadToTelegram(f, path.basename(f), detectTelegramMediaType(f), null, { source: 'manual', folder: cloudFolder });
    if (res.success) {
      ok++;
      if (telegramDeleteAfterUpload) {
        try { fs.unlinkSync(f); cleanupEmptyDirs(f); } catch (e) {}
      }
    } else fail++;
    mainWindow?.webContents.send('telegram-upload-event', {
      type: res.success ? 'done' : 'error',
      fileName: path.basename(f),
      size: st.size,
      message: res.reason || ''
    });
  }
  return { success: true, uploaded: ok, failed: fail, total: files.length };
});

// ─── Pastas vigiadas: arquivos novos sobem pro Telegram automaticamente ──────
// Cada pasta vigiada vira uma pasta virtual na nuvem com o próprio nome.
const telegramWatchers = new Map(); // folderPath -> fs.FSWatcher
const pendingWatchFiles = new Map();

function getWatchFolders() {
  let list = store.get('telegram.watchFolders');
  if (!Array.isArray(list)) {
    // migra a pasta única antiga
    const old = store.get('telegram.watchFolder');
    list = old ? [old] : [];
    store.set('telegram.watchFolders', list);
  }
  return list.filter(p => p && fs.existsSync(p));
}

function saveWatchFolders(list) {
  store.set('telegram.watchFolders', list);
}

function startTelegramWatcher() {
  for (const w of telegramWatchers.values()) {
    try { w.close(); } catch (e) {}
  }
  telegramWatchers.clear();
  for (const folder of getWatchFolders()) {
    try {
      const watcher = fs.watch(folder, { recursive: true }, (_event, filename) => {
        if (!filename) return;
        const full = path.join(folder, filename);
        const prev = pendingWatchFiles.get(full);
        if (prev) clearTimeout(prev);
        pendingWatchFiles.set(full, setTimeout(() => handleWatchedFile(full, folder), 2500));
      });
      telegramWatchers.set(folder, watcher);
    } catch (e) {}
  }
}

async function handleWatchedFile(full, rootFolder) {
  try {
    const st = fs.statSync(full);
    if (!st.isFile() || st.size === 0 || st.size > 20 * 1024 * 1024 * 1024) return;
    const bot = ensureTelegramBot();
    if (!bot || !telegramChatId) return;
    // pasta virtual = nome da pasta vigiada + subpastas relativas
    const rootName = path.basename(rootFolder) || 'Pasta vigiada';
    const relDir = path.relative(rootFolder, path.dirname(full));
    const cloudFolder = (relDir ? `${rootName}/${relDir.split(path.sep).join('/')}` : rootName).slice(0, 200);
    mainWindow?.webContents.send('telegram-upload-event', { type: 'start', fileName: path.basename(full), size: st.size, source: 'watch' });
    const res = await uploadToTelegram(full, path.basename(full), detectTelegramMediaType(full), null, { source: 'watch', folder: cloudFolder });
    mainWindow?.webContents.send('telegram-upload-event', {
      type: res.success ? 'done' : 'error',
      fileName: path.basename(full),
      size: st.size,
      message: res.reason || '',
      source: 'watch'
    });
    if (res.success && telegramDeleteAfterUpload) {
      try { fs.unlinkSync(full); cleanupEmptyDirs(full); } catch (e) {}
    }
  } catch (e) {}
}

// ===== IPCs: múltiplas pastas vigiadas =====
ipcMain.handle('telegram-get-watch-folders', () => getWatchFolders());

ipcMain.handle('telegram-add-watch-folder', async (_event, folderPath) => {
  const p = path.resolve(String(folderPath || '').trim());
  if (!p || !fs.existsSync(p) || !fs.statSync(p).isDirectory()) {
    return { success: false, message: 'Pasta inválida' };
  }
  const list = getWatchFolders();
  if (!list.includes(p)) {
    list.push(p);
    saveWatchFolders(list);
    startTelegramWatcher();
  }
  return { success: true, folders: list };
});

ipcMain.handle('telegram-remove-watch-folder', async (_event, folderPath) => {
  const p = path.resolve(String(folderPath || ''));
  const list = getWatchFolders().filter(f => path.resolve(f) !== p);
  saveWatchFolders(list);
  startTelegramWatcher();
  return { success: true, folders: list };
});

ipcMain.handle('telegram-pick-watch-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Escolher pasta para monitorar',
    properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths.length) return { success: false, canceled: true };
  const p = result.filePaths[0];
  const list = getWatchFolders();
  if (!list.includes(p)) {
    list.push(p);
    saveWatchFolders(list);
    startTelegramWatcher();
  }
  return { success: true, path: p, folders: list };
});

// compatibilidade com a API antiga (pasta única)
ipcMain.handle('telegram-get-watch-folder', () => getWatchFolders()[0] || '');
ipcMain.handle('telegram-set-watch-folder', async (_event, folderPath) => {
  const p = String(folderPath || '').trim();
  if (p && (!fs.existsSync(p) || !fs.statSync(p).isDirectory())) {
    return { success: false, message: 'Pasta inválida' };
  }
  saveWatchFolders(p ? [p] : []);
  startTelegramWatcher();
  return { success: true };
});

// Fila sequencial de uploads — evita uploads paralelos sobrecarregando a rede
let telegramUploadChain = Promise.resolve();
function enqueueTelegramUpload(task) {
  const p = telegramUploadChain.then(() => task());
  telegramUploadChain = p.catch(() => {});
  return p;
}

// Extrai 1 frame de vídeo como thumbnail (jpg ~320px) pra enviar junto no Telegram
async function makeVideoThumb(uploadPath, mediaType, isZip, sizeBytes) {
  if (mediaType !== 'video' || isZip || sizeBytes > 50 * 1024 * 1024) return null;
  const ff = getFfmpegPath();
  if (!ff || !fs.existsSync(ff)) return null;
  const t = path.join(os.tmpdir(), `tdthumb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.jpg`);
  const ok = await new Promise((resolve) => {
    let done = false;
    const fin = (v) => { if (!done) { done = true; resolve(v); } };
    try {
      const ps = spawn(ff, ['-y', '-ss', '00:00:01', '-i', uploadPath, '-frames:v', '1', '-vf', 'scale=320:-1', '-q:v', '4', t], { windowsHide: true });
      ps.on('close', (c) => fin(c === 0 && fs.existsSync(t)));
      ps.on('error', () => fin(false));
      setTimeout(() => { try { ps.kill(); } catch (_) {} fin(false); }, 20000);
    } catch (_) { fin(false); }
  });
  return ok ? t : null;
}

async function uploadToTelegram(filePath, title, mediaType = 'document', downloadId = null, opts = {}) {
  return enqueueTelegramUpload(() => doTelegramUpload(filePath, title, mediaType, downloadId, opts));
}

function extractTelegramFileId(sent) {
  if (!sent) return null;
  return sent.document?.file_id || sent.video?.file_id || sent.audio?.file_id ||
    sent.voice?.file_id || sent.video_note?.file_id ||
    (Array.isArray(sent.photo) && sent.photo.length ? sent.photo[sent.photo.length - 1].file_id : null) || null;
}

// Remove pastas vazias subindo na hierarquia (após delete local em modo nuvem)
function cleanupEmptyDirs(filePath) {
  let dir = path.dirname(filePath);
  for (let i = 0; i < 12; i++) {
    try {
      if (fs.readdirSync(dir).length === 0) { fs.rmdirSync(dir); dir = path.dirname(dir); }
      else break;
    } catch (e) { break; }
  }
}

// Compacta uma pasta inteira em .zip preservando a estrutura de subpastas
function zipFolderForUpload(dirPath, outZip) {
  return new Promise((resolve) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-Command',
      `Compress-Archive -Path '${dirPath.replace(/'/g, "''")}\\*' -DestinationPath '${outZip.replace(/'/g, "''")}' -Force`],
      { windowsHide: true });
    ps.on('close', (code) => resolve(code === 0 && fs.existsSync(outZip) ? outZip : null));
    ps.on('error', () => resolve(null));
  });
}

// Divide arquivo em partes de maxBytes (streaming — não carrega tudo na RAM)
// Extrai UM pedaço do arquivo para um arquivo temporário (streaming, não bloqueia)
function extractPartAsync(srcPath, partIndex, offset, length, destPath) {
  return new Promise((resolve, reject) => {
    const rs = fs.createReadStream(srcPath, { start: offset, end: offset + length - 1 });
    const ws = fs.createWriteStream(destPath);
    rs.on('error', reject);
    ws.on('error', reject);
    ws.on('finish', resolve);
    rs.pipe(ws);
  });
}

// Compacta arquivo grande em .zip temporário (ajuda a caber no limite do Telegram)
function zipFileForUpload(filePath) {
  return new Promise((resolve) => {
    const zipPath = path.join(os.tmpdir(), `tdzip-${Date.now()}-${path.basename(filePath)}.zip`);
    const ps = spawn('powershell.exe', ['-NoProfile', '-Command',
      `Compress-Archive -LiteralPath '${filePath.replace(/'/g, "''")}' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`],
      { windowsHide: true });
    ps.on('close', (code) => resolve(code === 0 && fs.existsSync(zipPath) ? zipPath : null));
    ps.on('error', () => resolve(null));
  });
}

// Envia as partes restantes de um upload dividido, persistindo o estado após
// cada parte. Usada tanto no upload normal quanto na retomada após reabrir o app.
async function runSplitUpload(st) {
  const bot = ensureTelegramBot();
  if (!bot || !telegramChatId) return { success: false, reason: 'not_configured' };
  const { partCount, partSizes, partBase, MAXUP, totalSize, srcForParts, uploadName, captionBase0, opts, pExt, pStem } = st;
  st.partRecords = st.partRecords || [];
  let allOk = true;
  // A UI da nuvem mostra o upload retomado como um upload novo em andamento
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('telegram-upload-event', { type: 'start', fileName: uploadName, size: totalSize });
  }
  for (let i = st.nextIndex || 0; i < partCount; i++) {
    if (!fs.existsSync(srcForParts)) { allOk = false; break; }
    const pn = `${pStem}.part${String(i + 1).padStart(3, '0')}${pExt}`;
    const partPath = path.join(os.tmpdir(), `tdpart-${Date.now()}-${i}${pExt}`);
    try {
      await extractPartAsync(srcForParts, i, i * MAXUP, partSizes[i], partPath);
      const sentP = await bot.sendDocument(telegramChatId, partPath, {
        caption: (opts.folder ? `[${opts.folder}] ` : '') + `${captionBase0} (parte ${i + 1}/${partCount})`,
        filename: pn,
        onProgress: (() => {
          let lastSent = 0;
          return (loaded) => {
            const now = Date.now();
            if (now - lastSent < 250) return;
            lastSent = now;
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('telegram-upload-event', {
                type: 'progress',
                fileName: uploadName,
                loaded: partBase[i] + loaded,
                size: totalSize
              });
            }
          };
        })()
      });
      st.partRecords.push({
        fileName: pn, size: partSizes[i],
        messageId: sentP && sentP.message_id,
        fileId: extractTelegramFileId(sentP)
      });
      st.nextIndex = i + 1;
      store.set('tgUploadState', st);
    } catch (e) { allOk = false; break; }
    try { fs.unlinkSync(partPath); } catch (e) {}
  }
  const complete = allOk && st.partRecords.length === partCount;
  if (complete) {
    // Uma única entrada no índice — o arquivo aparece inteiro na nuvem
    recordTelegramFile({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      fileName: uploadName, title: captionBase0, folder: opts.folder || '',
      size: totalSize, isSplit: true, parts: st.partRecords,
      messageId: st.partRecords[0].messageId, fileId: st.partRecords[0].fileId,
      chatType: store.get('telegram.chatType', ''),
      source: opts.source || (st.downloadId ? 'download' : 'manual'), date: st.date || Date.now()
    });
    store.delete('tgUploadState');
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('telegram-upload-event', {
      type: complete ? 'done' : 'error',
      fileName: uploadName,
      size: totalSize
    });
  }
  return { success: complete };
}

async function doTelegramUpload(filePath, title, mediaType = 'document', downloadId = null, opts = {}) {
  const bot = ensureTelegramBot();
  if (!bot || !telegramChatId) return { success: false, reason: 'not_configured' };

  if (mainWindow && !mainWindow.isDestroyed() && downloadId) {
    mainWindow.webContents.send('telegram-upload-status', {
      downloadId,
      status: 'uploading',
      message: '📤 Enviando para o Telegram...'
    });
  }

  try {
    // Compacta arquivos grandes (>40MB) que ainda não são compactados
    let uploadPath = filePath;
    let uploadName = path.basename(filePath);
    let tempZip = null;
    // Tipos já compactados não ganham nada com zip — split direto
    const SKIP_ZIP = NON_COMPRESS_EXT;
    const origStats = fs.statSync(filePath);
    // Acima de ~1GB nem tenta zip (Compress-Archive travaria) — vai direto pro split
    const tooBigForZip = origStats.size > 1024 * 1024 * 1024;
    if (origStats.size > 40 * 1024 * 1024 && !tooBigForZip && !SKIP_ZIP.has(path.extname(filePath).toLowerCase())) {
      tempZip = await zipFileForUpload(filePath);
      if (tempZip) {
        uploadPath = tempZip;
        uploadName = `${uploadName}.zip`;
        mediaType = 'document'; // zip vai como documento
      }
    }

    const stats = fs.statSync(uploadPath);
    // getFile do Bot API só baixa até 20MB — partes de 19MB garantem que
    // tudo que sobe pela nuvem consiga ser baixado de volta.
    const MAXUP = 19 * 1024 * 1024;
    if (stats.size > MAXUP) {
      // Arquivo grande: fatia e sobe parte por parte — extrai cada parte com
      // stream async (não bloqueia o app) e apaga depois de enviar.
      // O estado é persistido a cada parte → se o app fechar, retoma de onde parou.
      const captionBase0 = title || path.basename(filePath);
      const pExt = tempZip ? '.zip' : path.extname(uploadName).toLowerCase();
      const pStem = tempZip ? uploadName : uploadName.slice(0, uploadName.length - pExt.length);
      const totalSize = stats.size;
      const partCount = Math.ceil(totalSize / MAXUP);
      const partSizes = [];
      for (let i = 0; i < partCount; i++) partSizes.push(Math.min(MAXUP, totalSize - i * MAXUP));
      const partBase = [];
      let acc = 0;
      for (const s of partSizes) { partBase.push(acc); acc += s; }
      const st = {
        type: 'split', nextIndex: 0, partRecords: [],
        partCount, partSizes, partBase, MAXUP, totalSize,
        srcForParts: uploadPath, uploadName, captionBase0,
        opts, downloadId, pExt, pStem, tempZip, date: Date.now()
      };
      store.set('tgUploadState', st);
      const res = await runSplitUpload(st);
      if (tempZip) { try { fs.unlinkSync(tempZip); } catch (e) {} }
      if (mainWindow && !mainWindow.isDestroyed() && downloadId) {
        mainWindow.webContents.send('telegram-upload-status', {
          downloadId,
          status: res.success ? 'success' : 'error',
          message: res.success ? `✅ Enviado em ${partCount} partes!` : `⚠️ ${st.partRecords.length}/${partCount} partes enviadas`
        });
      }
      return { success: res.success, reason: res.success ? null : 'falha em alguma parte' };
    }
    const captionBase = title || path.basename(filePath);
    const options = {
      caption: (opts.folder ? `[${opts.folder}] ` : '') + captionBase,
      filename: uploadName,
      // Thumbnail de vídeo: extrai 1 frame com ffmpeg (só <50MB — acima disso
      // o seek demora demais e o ganho visual não compensa)
      thumb: await makeVideoThumb(uploadPath, mediaType, tempZip, stats.size),
      onProgress: (() => {
        let lastSent = 0, lastPct = -1;
        return (loaded, totalBytes) => {
          const now = Date.now();
          const pct = totalBytes ? Math.floor((loaded / totalBytes) * 100) : 0;
          // no máx. ~4 eventos/seg ou quando o % inteiro muda — evita flood de IPC
          if (now - lastSent < 250 && pct === lastPct) return;
          lastSent = now; lastPct = pct;
          if (mainWindow && !mainWindow.isDestroyed() && downloadId) {
            mainWindow.webContents.send('telegram-upload-status', {
              downloadId,
              status: 'uploading',
              progress: pct,
              loaded,
              total: totalBytes
            });
          }
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('telegram-upload-event', {
              type: 'progress',
              fileName: uploadName,
              loaded,
              size: totalBytes
            });
          }
        };
      })()
    };
    const sendByType = () => {
      if (mediaType === 'video') return bot.sendVideo(telegramChatId, uploadPath, options);
      if (mediaType === 'audio') return bot.sendAudio(telegramChatId, uploadPath, options);
      return bot.sendDocument(telegramChatId, uploadPath, options);
    };
    // Persiste estado: se o app fechar durante o envio, reenvia na próxima abertura
    store.set('tgUploadState', { type: 'single', filePath, title, mediaType, downloadId, opts, date: Date.now() });
    let sent;
    try {
      sent = await sendByType();
    } catch (firstErr) {
      // Retry único após 2s — falhas transitórias do Telegram são comuns
      await new Promise(r => setTimeout(r, 2000));
      sent = await sendByType();
    }
    if (tempZip) { try { fs.unlinkSync(tempZip); } catch (e) {} }
    if (options.thumb) { try { fs.unlinkSync(options.thumb); } catch (e) {} }

    // Registra no índice local da nuvem (permite listar/deletar/baixar depois)
    recordTelegramFile({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      fileName: uploadName,
      title: captionBase,
      folder: opts.folder || '',
      size: stats.size,
      messageId: sent && sent.message_id,
      fileId: extractTelegramFileId(sent),
      chatType: store.get('telegram.chatType', ''),
      source: opts.source || (downloadId ? 'download' : 'manual'),
      date: Date.now()
    });
    store.delete('tgUploadState');

    if (mainWindow && !mainWindow.isDestroyed() && downloadId) {
      mainWindow.webContents.send('telegram-upload-status', {
        downloadId,
        status: 'success',
        message: '✅ Enviado para o Telegram!'
      });
    }

    if (Notification.isSupported()) {
      new Notification({
        title: 'Telegram',
        body: `"${title || path.basename(filePath)}" enviado com sucesso!`,
        appName: 'TurboDown'
      }).show();
    }

    // Notifica no Telegram só em falhas (sucesso já aparece como a própria mensagem do arquivo)
    return { success: true };
  } catch (e) {
    console.warn('Telegram upload failed:', e);
    try {
      if (bot && telegramChatId) {
        await bot.sendMessage(telegramChatId, `❌ Falha ao enviar para a nuvem:\n${title || path.basename(filePath)}\n${e.message}`.slice(0, 1000));
      }
    } catch (_) {}
    if (mainWindow && !mainWindow.isDestroyed() && downloadId) {
      mainWindow.webContents.send('telegram-upload-status', {
        downloadId,
        status: 'error',
        message: `⚠️ Falha no envio: ${e.message}`
      });
    }
    // ENOENT = arquivo sumiu do disco (apagado/movido) — mensagem amigável
    const friendly = e && e.code === 'ENOENT'
      ? 'Arquivo não encontrado — pode ter sido movido ou apagado'
      : (e && e.message) || 'Erro desconhecido';
    return { success: false, reason: friendly };
  }
}

ipcMain.handle('upload-file-telegram', async (_event, { filePath, title, format, downloadId }) => {
  const target = resolveExistingPath(filePath);
  const isAudio = AUDIO_FORMATS.includes(format);
  const mediaType = isAudio ? 'audio' : 'video';
  return uploadToTelegram(target, title, mediaType, downloadId, { source: 'manual', folder: 'Enviados' });
});

ipcMain.handle('get-telegram-config', () => {
  return store.get('telegram') || { enabled: false, botToken: '', chatId: '', chatType: '', botUsername: '', autoUpload: false, deleteAfterUpload: false };
});

ipcMain.handle('save-telegram-config', async (_event, config) => {
  if (!config || typeof config !== 'object') throw new Error('Configuração inválida');
  const token = String(config.botToken || '').trim();
  let botUsername = '';
  if (token) {
    try {
      const tempBot = new TelegramClient(token);
      const botInfo = await tempBot.getMe();
      botUsername = botInfo.username || '';
    } catch (e) {
      console.warn('Failed to get bot info:', e);
    }
  }
  store.set('telegram', {
    enabled: Boolean(config.enabled),
    botToken: token,
    chatId: String(config.chatId || store.get('telegram.chatId') || '').trim(),
    chatType: String(config.chatType || store.get('telegram.chatType') || '').trim(),
    botUsername,
    autoUpload: Boolean(config.autoUpload),
    deleteAfterUpload: Boolean(config.deleteAfterUpload)
  });
  ensureTelegramBot();
  return { botUsername };
});

ipcMain.handle('test-telegram-connection', async () => {
  const bot = ensureTelegramBot();
  if (!bot || !telegramChatId) return { success: false, message: 'Bot não configurado' };
  try {
    await bot.sendMessage(telegramChatId, '🔗 TurboDown conectado com sucesso!');
    return { success: true, message: 'Mensagem enviada com sucesso' };
  } catch (e) {
    return { success: false, message: `Erro: ${e.message}` };
  }
});

// Aguarda o usuário iniciar uma conversa com o bot para obter o Chat ID automaticamente
ipcMain.handle('start-telegram-wait', async () => {
  const bot = ensureTelegramBot();
  if (!bot) return { success: false, message: 'Bot não configurado' };
  if (telegramWaitingForStart) return { success: false, message: 'Já aguardando conversa' };

  telegramWaitingForStart = true;
  telegramChatId = null;

  // Escuta /start do usuário (em chat privado ou grupo) — registra só uma vez por instância
  if (!telegramBot._tdStartRegistered) {
    telegramBot._tdStartRegistered = true;
    telegramBot.onText(/\/start/, (msg) => {
      // Sempre registra o chat privado do dono (pra "enviar pra mim" quando a nuvem é grupo)
      if ((msg.chat.type || 'private') === 'private' && msg.chat.id) {
        store.set('telegram.ownerChatId', String(msg.chat.id));
      }
      if (!telegramWaitingForStart) return;
    const chatType = msg.chat.type || 'private';
    const isGroup = chatType === 'group' || chatType === 'supergroup';
    telegramChatId = String(msg.chat.id);
    telegramWaitingForStart = false;
    if (telegramPollingTimeout) {
      clearTimeout(telegramPollingTimeout);
      telegramPollingTimeout = null;
    }
    store.set('telegram.chatId', telegramChatId);
    store.set('telegram.chatType', chatType);
    // Guarda o chat privado do dono pra "enviar pra mim" mesmo quando a nuvem é grupo
    if (chatType === 'private') store.set('telegram.ownerChatId', telegramChatId);
    const locationText = isGroup ? 'grupo' : 'conversa privada';
    bot.sendMessage(telegramChatId, `✅ TurboDown conectado! Seus downloads serão salvos nesta ${locationText} automaticamente.`);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('telegram-login-success', { chatId: telegramChatId, chatType });
    }
    });
  }

  // Polling já fica ativo permanentemente (comandos /listar /apagar)
  bot.startPolling();

  // Timeout de 5 minutos
  telegramPollingTimeout = setTimeout(() => {
    telegramWaitingForStart = false;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('telegram-login-timeout');
    }
  }, 5 * 60 * 1000);

  return { success: true, message: 'Aguardando /start no Telegram...' };
});

ipcMain.handle('cancel-telegram-wait', () => {
  telegramWaitingForStart = false;
  if (telegramPollingTimeout) {
    clearTimeout(telegramPollingTimeout);
    telegramPollingTimeout = null;
  }
  return true;
});

ipcMain.handle('set-discord-music-state', (_event, state = {}) => {
  if (!discordEnabled) return false;
  if (state.playing && state.title) {
    const duration = Number(state.duration) || 0;
    const position = Number(state.position) || 0;
    const label = state.label || 'Ouvindo';
    // Discord activity types: 0=Playing, 2=Listening, 3=Watching
    const type = label === 'Ouvindo' ? 2 : label === 'Vendo' ? 3 : 0;
    discordMusicActivity = {
      details: `${label} ${state.title}`,
      state: state.artist || 'YouTube',
      type,
      image: state.image || null,
      timestamps: duration > 0
        ? { start: Math.floor(Date.now() / 1000) - Math.floor(position), end: Math.floor(Date.now() / 1000) + Math.floor(duration - position) }
        : undefined
    };
  } else {
    discordMusicActivity = null;
  }
  pushDiscordActivity();
  return true;
});

ipcMain.handle('get-discord-settings', () => ({
  enabled: discordEnabled,
  clientId: discordClientId || ''
}));

ipcMain.handle('save-discord-settings', (_event, options = {}) => {
  discordEnabled = Boolean(options.enabled);
  discordClientId = (options.clientId || '').trim() || null;
  store.set('discordPresence', discordEnabled);
  store.set('discordClientId', discordClientId);
  if (discordRpc) {
    discordRpc.destroy();
    discordRpc = null;
  }
  if (discordEnabled) {
    discordDownloadActivity = null;
    discordMusicActivity = null;
    pushDiscordActivity();
  } else if (discordRpc) {
    discordRpc.clearActivity();
  }
  return true;
});

// ─── Main window & Tray ─────────────────────────────────────────────────────
let mainWindow = null;
let tray = null;
let isQuitting = false;
let googleShieldUpdateTimer = null;

function sendGoogleShieldStatus() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('google-shield-status', {
    enabled: googleShieldsEnabled,
    blockedCount: googleBlockedRequestCount
  });
}

function queueGoogleShieldStatus() {
  if (googleShieldUpdateTimer) return;
  googleShieldUpdateTimer = setTimeout(() => {
    googleShieldUpdateTimer = null;
    sendGoogleShieldStatus();
  }, 300);
}

function configureBrowserSession(partition) {
  const browserSession = session.fromPartition(partition);
  if (configuredBrowserSessions.has(browserSession)) return;
  configuredBrowserSessions.add(browserSession);

  // Use custom User-Agent if set, otherwise default Chrome 130
  const customUA = store.get('customUserAgent');
  const userAgent = customUA || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  browserSession.setUserAgent(userAgent);

  browserSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      if ((googleShieldsEnabled && isTrackerRequest(details.url)) ||
          (adBlockEnabled && (isAdRequest(details.url) || isYouTubeAdStream(details.url)))) {
        googleBlockedRequestCount++;
        queueGoogleShieldStatus();
        callback({ cancel: true });
        return;
      }
      callback({ cancel: false });
    }
  );

  // Client Hints: sem esses headers o YouTube detecta o webview como bot
  browserSession.webRequest.onBeforeSendHeaders(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      headers['sec-ch-ua'] = '"Chromium";v="130", "Google Chrome";v="130", "Not?A_Brand";v="99"';
      headers['sec-ch-ua-mobile'] = '?0';
      headers['sec-ch-ua-platform'] = '"Windows"';
      headers['sec-ch-ua-full-version-list'] = '"Chromium";v="130.0.6723.117", "Google Chrome";v="130.0.6723.117", "Not?A_Brand";v="99.0.0.0"';
      callback({ requestHeaders: headers });
    }
  );
}

const ICON_VARIANTS = [
  // Cores
  { id: 'blue',    name: 'Azul Cyber',      color: '#00b4d8', glow: 'rgba(0, 180, 216, 0.4)' },
  { id: 'purple',  name: 'Roxo Neon',       color: '#a855f7', glow: 'rgba(168, 85, 247, 0.4)' },
  { id: 'pink',    name: 'Rosa Choque',     color: '#ec4899', glow: 'rgba(236, 72, 153, 0.4)' },
  { id: 'red',     name: 'Vermelho Ruby',   color: '#ef4444', glow: 'rgba(239, 68, 68, 0.4)' },
  { id: 'orange',  name: 'Laranja Solar',   color: '#f97316', glow: 'rgba(249, 115, 22, 0.4)' },
  { id: 'green',   name: 'Verde Esmeralda', color: '#10b981', glow: 'rgba(16, 185, 129, 0.4)' },
  { id: 'cyan',    name: 'Ciano Aqua',      color: '#06b6d4', glow: 'rgba(6, 182, 212, 0.4)' },
  { id: 'silver',  name: 'Prata Metálico',  color: '#94a3b8', glow: 'rgba(148, 163, 184, 0.4)' },
  { id: 'gold',    name: 'Dourado Real',    color: '#fbbf24', glow: 'rgba(251, 191, 36, 0.4)' },
  { id: 'lime',    name: 'Verde Limão',     color: '#a3e635', glow: 'rgba(163, 230, 53, 0.4)' },
  { id: 'indigo',  name: 'Índigo Royal',    color: '#6366f1', glow: 'rgba(99, 102, 241, 0.4)' },
  { id: 'magenta', name: 'Magenta Neon',    color: '#d946ef', glow: 'rgba(217, 70, 239, 0.4)' },
  // Neon (glow)
  { id: 'neon-cyan',   name: 'Neon Ciano',   color: '#22d3ee', glow: 'rgba(34, 211, 238, 0.55)' },
  { id: 'neon-purple', name: 'Neon Roxo',    color: '#c084fc', glow: 'rgba(192, 132, 252, 0.55)' },
  { id: 'neon-pink',   name: 'Neon Rosa',    color: '#f472b6', glow: 'rgba(244, 114, 182, 0.55)' },
  // 3D glossy
  { id: '3d-blue',   name: '3D Azul',        color: '#38bdf8', glow: 'rgba(56, 189, 248, 0.4)' },
  { id: '3d-purple', name: '3D Roxo',        color: '#a78bfa', glow: 'rgba(167, 139, 250, 0.4)' },
  { id: '3d-red',    name: '3D Rubi',        color: '#f87171', glow: 'rgba(248, 113, 113, 0.4)' },
  // Gradientes multicolor
  { id: 'grad-ocean',  name: 'Oceano',       color: '#2dd4bf', glow: 'rgba(45, 212, 191, 0.45)' },
  { id: 'grad-sunset', name: 'Pôr do Sol',   color: '#fb923c', glow: 'rgba(251, 146, 60, 0.45)' },
  { id: 'grad-candy',  name: 'Algodão Doce', color: '#f9a8d4', glow: 'rgba(249, 168, 212, 0.45)' },
  // Monocromáticos
  { id: 'mono-white', name: 'Branco Puro',   color: '#e2e8f0', glow: 'rgba(226, 232, 240, 0.35)' },
  { id: 'mono-black', name: 'Preto Grafite', color: '#475569', glow: 'rgba(71, 85, 105, 0.45)' },
  // Retrô
  { id: 'pixel-blue', name: 'Pixel Art',     color: '#60a5fa', glow: 'rgba(96, 165, 250, 0.4)' }
];

function getIconPath(variantId = 'blue') {
  const specificIco = path.join(__dirname, '..', 'assets', 'icons', `icon-${variantId}.ico`);
  if (fs.existsSync(specificIco)) return specificIco;
  return path.join(__dirname, '..', 'assets', 'icon.ico');
}

function getLogoPngPath(variantId = 'blue') {
  const specificPng = path.join(__dirname, '..', 'assets', 'icons', `logo-${variantId}.webp`);
  if (fs.existsSync(specificPng)) return specificPng;
  return path.join(__dirname, '..', 'assets', 'turbodown-logo.png');
}

// Copia o .ico para userData (fora do asar) — Windows/PowerShell nao leem dentro do app.asar
function getRealIconPath(variantId = 'blue') {
  const src = getIconPath(variantId);
  try {
    const dir = path.join(app.getPath('userData'), 'icons');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, `icon-${variantId}.ico`);
    fs.copyFileSync(src, dest);
    return dest;
  } catch (e) {
    return src;
  }
}

function updateDesktopShortcut(variantId) {
  if (process.platform !== 'win32') return Promise.resolve({ success: false, reason: 'not_windows' });
  const targetIco = getRealIconPath(variantId);
  if (!fs.existsSync(targetIco)) return Promise.resolve({ success: false, reason: 'icon_not_found' });

  // No app empacotado, scripts dentro do asar nao podem ser lidos pelo PowerShell;
  // o extraResources copia scripts/ para resources/scripts (caminho real no disco)
  const resScriptPath = path.join(process.resourcesPath || '', 'scripts', 'update-shortcut.ps1');
  const psScriptPath = path.join(__dirname, '..', 'scripts', 'update-shortcut.ps1');
  const hasRes = fs.existsSync(resScriptPath);
  const hasSrc = fs.existsSync(psScriptPath);
  const actualScript = app.isPackaged
    ? (hasRes ? resScriptPath : (hasSrc ? psScriptPath : null))
    : (hasSrc ? psScriptPath : (hasRes ? resScriptPath : null));

  return new Promise((resolve) => {
    const { execFile } = require('child_process');

    if (actualScript) {
      execFile('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy', 'Bypass',
        '-File', actualScript,
        '-IconPath', targetIco
      ], { windowsHide: true, timeout: 10000 }, (err, stdout) => {
        if (err) {
          console.warn('Erro ao atualizar atalho via script:', err.message);
          resolve({ success: false, error: err.message });
        } else {
          const count = parseInt((stdout || '').trim(), 10) || 0;
          resolve({ success: true, updatedCount: count });
        }
      });
      return;
    }

    // Fallback inline powershell
    const escapedIco = targetIco.replace(/'/g, "''");
    const script = `
$targetIco = '${escapedIco}'
$shortcutNames = @('TurboDown.lnk', 'YouTube Desktop.lnk')
$desktopDirs = @(
    [System.Environment]::GetFolderPath('Desktop'),
    "$env:USERPROFILE\\OneDrive\\Área de Trabalho",
    "$env:USERPROFILE\\OneDrive\\Desktop",
    "$env:USERPROFILE\\Desktop",
    [System.Environment]::GetFolderPath('CommonDesktopDirectory')
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique

$wsh = New-Object -ComObject WScript.Shell
$updated = 0
foreach ($dir in $desktopDirs) {
    foreach ($name in $shortcutNames) {
        $lnkPath = Join-Path $dir $name
        if (Test-Path $lnkPath) {
            try {
                $sc = $wsh.CreateShortcut($lnkPath)
                $sc.IconLocation = "$targetIco,0"
                $sc.Save()
                $updated++
            } catch {}
        }
    }
}

try {
    Add-Type @'
    using System;
    using System.Runtime.InteropServices;
    public static class IconRefresher {
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        public static extern void SHChangeNotify(uint eventId, uint flags, IntPtr item1, IntPtr item2);
    }
'@
    [IconRefresher]::SHChangeNotify(0x08000000, 0x0000, [IntPtr]::Zero, [IntPtr]::Zero)
} catch {}

Write-Output $updated
`;

    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 8000 }, (err, stdout) => {
      if (err) {
        console.warn('Erro ao atualizar atalho:', err.message);
        resolve({ success: false, error: err.message });
      } else {
        const count = parseInt((stdout || '').trim(), 10) || 0;
        resolve({ success: true, updatedCount: count });
      }
    });
  });
}

function createTray() {
  if (tray) return;
  const currentVariant = store.get('appIconVariant', 'blue');
  const iconPath = getRealIconPath(currentVariant);
  const nativeImage = require('electron').nativeImage;
  let trayIcon = nativeImage.createFromPath(iconPath);

  try {
    tray = new Tray(trayIcon);
    tray.setToolTip('TurboDown');

    updateTrayMenu();

    tray.on('double-click', () => {
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch (e) {
    console.warn('Falha ao criar Tray:', e.message);
  }
}

function updateTrayMenu() {
  if (!tray) return;
  const activeYt = activeDownloads.size;

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '⬇ Abrir TurboDown',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    { type: 'separator' },
    {
      label: activeYt > 0 ? `⚡ Baixando em 2º plano: ${activeYt} item(s)` : '💤 Nenhum download ativo',
      enabled: false
    },
    {
      label: '📁 Pasta de Downloads',
      click: () => {
        const root = store.get('downloadPath') || app.getPath('downloads');
        shell.openPath(root);
      }
    },
    { type: 'separator' },
    {
      label: '❌ Fechar Aplicativo',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'TurboDown',
    icon: getRealIconPath(store.get('appIconVariant', 'blue')),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    titleBarStyle: 'hidden',
    webPreferences: {
      contextIsolation: false,
      nodeIntegration: true,
      webviewTag: true,
      preload: path.join(__dirname, 'preload.js'),
      webSecurity: false
    },
    show: false
  });

  // UI: React (ui-dist) via flag/env/store, senão legado (index.html)
  const reactUiUrl = process.env.TURBODOWN_UI_URL;
  const useReactUi = reactUiUrl || process.env.TURBODOWN_UI === 'react' || store.get('uiMode') === 'react';
  if (reactUiUrl) {
    mainWindow.loadURL(reactUiUrl);
  } else if (useReactUi) {
    mainWindow.loadFile(path.join(__dirname, 'ui-dist', 'index.html'));
  } else {
    mainWindow.loadFile(path.join(__dirname, 'index.html'));
  }

  // Ctrl+Shift+I abre/fecha o DevTools (diagnóstico)
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.control && input.shift && input.key.toLowerCase() === 'i') {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window-maximized', true);
    }
  });

  mainWindow.on('unmaximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window-maximized', false);
    }
  });

  // Fechar janela: roda em segundo plano na bandeja para não cancelar downloads!
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();

      updateTrayMenu();

      const activeYt = activeDownloads.size;
      if (activeYt > 0) {
        try {
          if (tray && tray.displayBalloon) {
            tray.displayBalloon({
              title: 'TurboDown',
              content: `Continuando ${activeYt} download(s) em segundo plano.`
            });
          }
        } catch (e) {}
      }
      return false;
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Retoma uploads interrompidos quando o app fecha no meio do envio.
// - split: continua da próxima parte não enviada (partRecords persistidos)
// - single: reenvia o arquivo inteiro (uploads pequenos são rápidos)
// Estados antigos (sem type/partRecords) são descartados — não dá pra reconstruir.
function resumePendingTelegramUpload() {
  const st = store.get('tgUploadState');
  if (!st) return;
  const bot = ensureTelegramBot();
  if (!bot || !telegramChatId) return;

  // Espera a janela e a UI inicializarem antes de começar/avisar
  setTimeout(() => resumePendingTelegramUploadInner(st), 4000);
}

function tgNotify(title, body) {
  if (Notification.isSupported()) {
    new Notification({ title, body, appName: 'TurboDown' }).show();
  }
}

function resumePendingTelegramUploadInner(st) {
  // Estado legado (2.7.3–2.7.9): sem partRecords → não dá pra montar o índice
  if (!st.type || !Array.isArray(st.partRecords)) {
    store.delete('tgUploadState');
    tgNotify('TurboDown', 'Um upload antigo foi interrompido e não pôde ser retomado. Reenvie o arquivo se necessário.');
    return;
  }

  if (st.type === 'split') {
    if (st.nextIndex >= st.partCount) { store.delete('tgUploadState'); return; }
    if (!fs.existsSync(st.srcForParts)) {
      store.delete('tgUploadState');
      tgNotify('TurboDown', `Não foi possível retomar "${st.uploadName}": o arquivo original não existe mais.`);
      return;
    }
    const pct = Math.round((st.nextIndex / st.partCount) * 100);
    tgNotify('TurboDown', `Retomando upload de "${st.uploadName}" — parte ${st.nextIndex + 1} de ${st.partCount} (${pct}% concluído). Acompanhe na aba Nuvem.`);
    runSplitUpload(st).then(res => {
      if (res.success) {
        if (st.tempZip) { try { fs.unlinkSync(st.tempZip); } catch (e) {} }
        tgNotify('Telegram', `"${st.uploadName}" upload concluído!`);
      }
    }).catch(() => {});
  } else if (st.type === 'single') {
    if (!fs.existsSync(st.filePath)) {
      store.delete('tgUploadState');
      return;
    }
    tgNotify('TurboDown', `Reenviando "${st.title || path.basename(st.filePath)}" para a nuvem...`);
    // Reenvia o arquivo inteiro (o estado é re-salvo e limpo dentro do doTelegramUpload)
    uploadToTelegram(st.filePath, st.title, st.mediaType, null, st.opts || {})
      .then(res => {
        if (res && res.success) {
          tgNotify('Telegram', `"${st.title || path.basename(st.filePath)}" enviado com sucesso!`);
        }
      })
      .catch(() => {});
  }
}

app.whenReady().then(() => {
  initializeAutoUpdater();
  [
    'persist:google',
    'google-private',
    'persist:music',
    'persist:youtube',
    'persist:social',
    'persist:wallpapers',
    'persist:gemini'
  ].forEach(configureBrowserSession);

  // Inicia watcher da pasta vigiada do Telegram (se configurada)
  startTelegramWatcher();

  // Inicializa o bot do Telegram se configurado (comandos /listar /apagar)
  try { ensureTelegramBot(); } catch (e) {}

  // Retoma upload interrompido ao fechar o app (continuidade)
  resumePendingTelegramUpload();

  // Limpa estados órfãos e logs antigos
  cleanupStaleAppState();

  // Modo anônimo: limpa cookies/dados do YouTube a cada abertura para
  // evitar que o Google acumule flags de "bot" na sessão persistente.
  if (store.get('youtubeAnonymous', true)) {
    try {
      const ytSession = session.fromPartition('persist:google');
      ytSession.clearStorageData({
        origins: ['https://www.youtube.com', 'https://youtube.com', 'https://music.youtube.com']
      }).then(() => {
        // Re-aplica o cookie de consentimento após a limpeza
        ytSession.cookies.set({
          url: 'https://www.youtube.com',
          name: 'CONSENT',
          value: 'YES+cb.20210328-17-p0.en+FX+410',
          domain: '.youtube.com',
          path: '/',
          secure: true,
          sameSite: 'no_restriction'
        }).catch(() => {});
      }).catch(() => {});
    } catch (e) {}
  } else {
    // Cookie de consentimento do YouTube — sem ele o Google trata como bot
    try {
      const ytSession = session.fromPartition('persist:google');
      ytSession.cookies.set({
        url: 'https://www.youtube.com',
        name: 'CONSENT',
        value: 'YES+cb.20210328-17-p0.en+FX+410',
        domain: '.youtube.com',
        path: '/',
        secure: true,
        sameSite: 'no_restriction'
      }).catch(() => {});
    } catch (e) {}
  }

  // Botão "Limpar dados do YouTube" — zera cookies/storage do youtube.com
  // (resolve a "parede de adblock" quando a sessão foi flagrada)
  ipcMain.handle('clear-youtube-data', async () => {
    try {
      const ytSession = session.fromPartition('persist:google');
      await ytSession.clearStorageData({
        origins: ['https://www.youtube.com', 'https://youtube.com', 'https://music.youtube.com']
      });
      await ytSession.cookies.set({
        url: 'https://www.youtube.com',
        name: 'CONSENT',
        value: 'YES+cb.20210328-17-p0.en+FX+410',
        domain: '.youtube.com',
        path: '/',
        secure: true,
        sameSite: 'no_restriction'
      }).catch(() => {});
      return { success: true };
    } catch (e) {
      return { success: false, message: e.message };
    }
  });

  // Allow webview to load YouTube and set proper userAgent for WhatsApp Web
  app.on('web-contents-created', (event, contents) => {
    if (contents.getType() === 'webview') {
      contents.session.setPermissionRequestHandler((webContents, permission, callback) => {
        callback(true);
      });
      // Set modern userAgent for sites like WhatsApp Web that check Chrome version
      contents.session.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36');
    }
  });

  createWindow();
  createTray();

  // Verifica yt-dlp desatualizado ~45s após abrir (não atrapalha o boot)
  setTimeout(() => { notifyIfYtDlpOutdated().catch(() => {}); }, 45000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else if (mainWindow) mainWindow.show();
  });
});

let quitBackupDone = false;
app.on('before-quit', (e) => {
  isQuitting = true;
  // Garante o backup do índice antes de fechar de verdade (timeout de 20s)
  if (!quitBackupDone) {
    e.preventDefault();
    const force = setTimeout(() => { quitBackupDone = true; app.quit(); }, 20000);
    backupTelegramIndex()
      .catch(() => {})
      .finally(() => { clearTimeout(force); quitBackupDone = true; app.quit(); });
  }
});

app.on('window-all-closed', () => {
  if (isQuitting) {
    if (process.platform !== 'darwin') app.quit();
  }
});

// ─── Window Controls ─────────────────────────────────────────────────────────
ipcMain.on('minimize-window', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('maximize-window', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

ipcMain.on('close-window', () => {
  if (mainWindow) mainWindow.close();
});

// ─── Google Web privacy controls ────────────────────────────────────────────
ipcMain.handle('get-google-shield-status', () => ({
  enabled: googleShieldsEnabled,
  blockedCount: googleBlockedRequestCount
}));

ipcMain.handle('set-google-shields', (_event, enabled) => {

  if (typeof enabled !== 'boolean') {
    throw new Error('Estado da proteção de navegação inválido.');
  }
  googleShieldsEnabled = enabled;
  store.set('googleShieldsEnabled', enabled);
  sendGoogleShieldStatus();
  return { enabled: googleShieldsEnabled, blockedCount: googleBlockedRequestCount };
});

ipcMain.handle('get-adblock-status', () => ({
  enabled: adBlockEnabled,
  blockedCount: googleBlockedRequestCount
}));

ipcMain.handle('set-adblock', (_event, enabled) => {
  if (typeof enabled !== 'boolean') {
    throw new Error('Estado do bloqueador de anúncios inválido.');
  }
  adBlockEnabled = enabled;
  store.set('adBlockEnabled', enabled);
  sendGoogleShieldStatus();
  return { enabled: adBlockEnabled, blockedCount: googleBlockedRequestCount };
});

ipcMain.handle('clear-google-private-data', async () => {
  const privateSession = session.fromPartition('google-private');
  await Promise.all([privateSession.clearStorageData(), privateSession.clearCache()]);
  return true;
});

// ─── Conta Google unificada ─────────────────────────────────────────────────
ipcMain.handle('get-google-account-status', async () => {
  try {
    const cookies = await session.fromPartition('persist:google')
      .cookies.get({ domain: '.google.com' });
    const authNames = ['SID', 'HSID', 'SSID', 'LSID', '__Secure-1PSID', '__Secure-3PSID'];
    return { loggedIn: cookies.some(c => authNames.includes(c.name)) };
  } catch (e) {
    return { loggedIn: false };
  }
});

ipcMain.handle('google-logout', async () => {
  try {
    const googleSession = session.fromPartition('persist:google');
    const cookies = await googleSession.cookies.get({ domain: '.google.com' });
    await Promise.all(cookies.map(c => googleSession.cookies.remove({
      url: `https://${String(c.domain).replace(/^\./, '')}${c.path || '/'}`,
      name: c.name
    }).catch(() => {})));
    await googleSession.clearStorageData({
      origins: [
        'https://accounts.google.com',
        'https://www.google.com',
        'https://google.com',
        'https://www.youtube.com',
        'https://youtube.com',
        'https://music.youtube.com'
      ]
    });
    await googleSession.cookies.set({
      url: 'https://www.youtube.com',
      name: 'CONSENT',
      value: 'YES+cb.20210328-17-p0.en+FX+410',
      domain: '.youtube.com',
      path: '/',
      secure: true,
      sameSite: 'no_restriction'
    }).catch(() => {});
    return true;
  } catch (e) {
    return false;
  }
});

// ─── Theme ───────────────────────────────────────────────────────────────────
ipcMain.handle('get-theme', () => {
  return store.get('theme');
});

ipcMain.handle('save-theme', (event, theme) => {
  store.set('theme', theme);
  return true;
});

// ─── App Icon & Logo Variants ─────────────────────────────────────────────────
ipcMain.handle('get-app-icon-variant', () => {
  const variantId = store.get('appIconVariant', 'blue');
  return {
    variantId,
    variants: ICON_VARIANTS,
    relativePng: `../assets/icons/logo-${variantId}.webp`
  };
});

ipcMain.handle('set-app-icon-variant', async (_event, variantId) => {
  const variant = ICON_VARIANTS.find(v => v.id === variantId) || ICON_VARIANTS[0];
  store.set('appIconVariant', variant.id);

  const icoPath = getIconPath(variant.id);
  const pngPath = getLogoPngPath(variant.id);
  const realIcoPath = getRealIconPath(variant.id);

  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.setIcon(realIcoPath);
    } catch (e) {
      console.warn('Erro ao definir icone da janela:', e.message);
    }
  }

  if (tray) {
    try {
      const nativeImage = require('electron').nativeImage;
      tray.setImage(nativeImage.createFromPath(realIcoPath));
    } catch (e) {
      console.warn('Erro ao definir icone do tray:', e.message);
    }
  }

  const shortcutResult = await updateDesktopShortcut(variant.id);

  return {
    success: true,
    variantId: variant.id,
    variantName: variant.name,
    color: variant.color,
    icoPath,
    pngPath,
    relativePng: `../assets/icons/logo-${variant.id}.webp`,
    shortcutResult
  };
});

// ─── Download Path ───────────────────────────────────────────────────────────
ipcMain.handle('get-download-path', () => {
  const saved = store.get('downloadPath');
  if (saved) return saved;
  return app.getPath('downloads');
});

ipcMain.handle('set-download-path', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Selecionar pasta de downloads'
  });
  if (!result.canceled && result.filePaths.length > 0) {
    const selectedPath = result.filePaths[0];
    store.set('downloadPath', selectedPath);
    return selectedPath;
  }
  return null;
});

ipcMain.handle('get-download-space', async () => {
  const targetPath = store.get('downloadPath') || app.getPath('downloads');
  const stats = await fs.promises.statfs(targetPath);
  return {
    path: targetPath,
    freeBytes: stats.bavail * stats.bsize,
    totalBytes: stats.blocks * stats.bsize
  };
});

// ─── Background Image ─────────────────────────────────────────────────────────
ipcMain.handle('select-background-image', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    title: 'Selecionar imagem de fundo',
    filters: [
      { name: 'Imagens', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }
    ]
  });
  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

// ─── Helper: Get yt-dlp binary path ─────────────────────────────────────────
function getYtDlpPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', 'yt-dlp.exe'),
    path.join(__dirname, '..', 'bin', 'yt-dlp.exe'),
    path.join(app.getPath('userData'), 'bin', 'yt-dlp.exe')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'yt-dlp';
}

// ─── aria2c (download fragmentado) ───────────────────────────────────────────
// Se o aria2c estiver disponível (bin/ ou PATH), downloads de VÍDEO usam
// conexões paralelas — mais rápido e com retomada nativa por segmento.
let aria2PathCache;
function getAria2Path() {
  if (aria2PathCache !== undefined) return aria2PathCache;
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', 'aria2c.exe'),
    path.join(__dirname, '..', 'bin', 'aria2c.exe'),
    path.join(app.getPath('userData'), 'bin', 'aria2c.exe'),
    'aria2c'
  ];
  for (const c of candidates) {
    if (c !== 'aria2c' && !fs.existsSync(c)) continue;
    try {
      const r = spawnSync(c, ['--version'], { shell: false, windowsHide: true, timeout: 5000 });
      if (!r.error && r.status === 0) { aria2PathCache = c; return c; }
    } catch (e) {}
  }
  aria2PathCache = null;
  return null;
}

// ─── Helper: Get ffmpeg binary path ─────────────────────────────────────────
function getFfmpegPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', 'ffmpeg.exe'),
    path.join(__dirname, '..', 'bin', 'ffmpeg.exe'),
    path.join(app.getPath('userData'), 'bin', 'ffmpeg.exe')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'ffmpeg';
}

function getDownloadPreferences() {
  const storedVideo = store.get('videoFormat');
  const storedAudio = store.get('audioFormat');
  const legacyFormat = store.get('defaultFormat', '720p');
  return {
    videoFormat: VIDEO_FORMATS.includes(storedVideo)
      ? storedVideo
      : (VIDEO_FORMATS.includes(legacyFormat) ? legacyFormat : '720p'),
    audioFormat: AUDIO_FORMATS.includes(storedAudio)
      ? storedAudio
      : (AUDIO_FORMATS.includes(legacyFormat) ? legacyFormat : 'mp3')
  };
}

// ─── Inspect Playlist ────────────────────────────────────────────────────────
ipcMain.handle('inspect-playlist', async (event, url) => {
  return new Promise((resolve) => {
    if (!url || (!url.includes('list=') && !url.includes('/playlist'))) {
      return resolve({ isPlaylist: false });
    }

    exportGoogleCookiesFile().then(cookiesFile => {
      const ytDlpCmd = getYtDlpPath();
      const args = ['--flat-playlist', '--dump-single-json', '--no-warnings'];
      if (cookiesFile) args.push('--cookies', cookiesFile);
      args.push(url);
      // PYTHONUTF8/PYTHONIOENCODING: yt-dlp sai em UTF-8 — sem isso o Windows
      // escreve na codepage do console e acentos viram � nos paths/títulos
      const child = spawn(ytDlpCmd, args, {
        shell: false,
        env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }
      });
      let stdoutData = '';

      child.stdout.on('data', (d) => { stdoutData += d.toString(); });

      child.on('close', (code) => {
        if (code === 0 && stdoutData) {
          try {
            const info = JSON.parse(stdoutData);
            if (info._type === 'playlist' || (info.entries && info.entries.length > 1)) {
              const count = info.entries ? info.entries.length : (info.playlist_count || 1);
              const title = info.title || 'Playlist';
              return resolve({
                isPlaylist: true,
                title: title,
                count: count
              });
            }
          } catch (e) {}
        }
        resolve({ isPlaylist: false });
      });

      child.on('error', () => {
        resolve({ isPlaylist: false });
      });

      // Timeout de 7 segundos
      setTimeout(() => {
        try { child.kill(); } catch (e) {}
        resolve({ isPlaylist: false });
      }, 7000);
    }).catch(() => resolve({ isPlaylist: false }));
  });
});

// ─── Download queue and process control ──────────────────────────────────────
function sendDownloadProgress(job, data) {
  updateDiscordForJob(job, data);
  // Atualiza tooltip da tray com progresso do download ativo
  if (tray) {
    const pct = Math.round(job.lastProgress || data.percent || 0);
    const title = job.detectedTitle ? ` — ${job.detectedTitle}` : '';
    tray.setToolTip(`TurboDown${pct > 0 ? ` — ${pct}%${title}` : title}`);
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('download-progress', {
    downloadId: job.request.downloadId,
    ...data
  });
}

function stopDownloadProcess(child, { graceful = false } = {}) {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
    if (graceful) {
      // taskkill sem /f envia pedido de fechamento — yt-dlp trata como SIGINT
      // e grava o progresso parcial antes de sair (permite retomar depois).
      const polite = spawn('taskkill', ['/pid', String(child.pid)], {
        windowsHide: true,
        stdio: 'ignore'
      });
      polite.on('error', () => child.kill());
      // Se não sair em 4s, força o encerramento
      setTimeout(() => {
        if (child.exitCode === null && !child.killed) {
          const killer = spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], {
            windowsHide: true,
            stdio: 'ignore'
          });
          killer.on('error', () => child.kill());
          child.kill();
        }
      }, 4000);
      return;
    }
    const killer = spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], {
      windowsHide: true,
      stdio: 'ignore'
    });
    killer.on('error', () => child.kill());
    child.kill();
    return;
  }
  child.kill(graceful ? 'SIGINT' : 'SIGTERM');
}

// ─── Exporta cookies da sessão Google para yt-dlp ────────────────────────────
// O yt-dlp é um processo separado e não enxerga a sessão do webview.
// Exportamos os cookies do persist:google em formato Netscape (cookies.txt)
// para que downloads usem a mesma conta logada (evita "not a bot" do YouTube).
const GOOGLE_COOKIE_DOMAINS = [
  'youtube.com', 'googlevideo.com', 'ggpht.com', 'ytimg.com',
  'youtube-nocookie.com', 'google.com'
];

async function exportGoogleCookiesFile() {
  try {
    const googleSession = session.fromPartition('persist:google');
    const allCookies = await googleSession.cookies.get({});
    const relevant = allCookies.filter(c =>
      GOOGLE_COOKIE_DOMAINS.some(d => String(c.domain || '').includes(d))
    );
    if (!relevant.length) return null;

    const lines = ['# Netscape HTTP Cookie File', '# TurboDown exported session'];
    for (const c of relevant) {
      const domain = String(c.domain || '');
      if (!domain || !c.name) continue;
      const flag = domain.startsWith('.') ? 'TRUE' : 'FALSE';
      const secure = c.secure ? 'TRUE' : 'FALSE';
      const expires = c.expirationDate ? Math.floor(c.expirationDate) : 0;
      const httpOnlyPrefix = c.httpOnly ? '#HttpOnly_' : '';
      const value = String(c.value || '').replace(/[\r\n\t]/g, '');
      lines.push(`${httpOnlyPrefix}${domain}\t${flag}\t${c.path || '/'}\t${secure}\t${expires}\t${c.name}\t${value}`);
    }
    if (lines.length <= 2) return null;

    const file = path.join(app.getPath('userData'), 'google-cookies.txt');
    fs.writeFileSync(file, lines.join('\n') + '\n', 'utf8');
    return file;
  } catch (e) {
    return null;
  }
}

function createDownloadPlan(request, { noCookies = false, cookiesFile = null } = {}) {
  const isAudio = AUDIO_FORMATS.includes(request.format);
  const isPlaylist = request.downloadPlaylist &&
    (request.url.includes('list=') || request.url.includes('/playlist'));
  const baseDir = request.outputPath || store.get('downloadPath') || app.getPath('downloads');
  const categoryDir = path.join(baseDir, isPlaylist ? 'Playlists' : (isAudio ? 'Músicas' : 'Vídeos'));
  fs.mkdirSync(categoryDir, { recursive: true });

  const args = getFormatArgs(request.format, {
    subs: request.subs,
    thumbnail: request.thumbnail,
    mp3Quality: request.mp3Quality,
    sponsorblock: request.sponsorblock
  });

  // Opções avançadas de download (velocidade, proxy, cookies)
  // Limite de velocidade: 'unlimited' desativa; valor explícito tem prioridade sobre o global
  let speedLimit = store.get('speedLimit');
  if (speedLimit === 'ilimitado') speedLimit = null; // legado usa label PT-BR
  if (request.speedLimit === 'unlimited' || request.speedLimit === 'ilimitado') {
    speedLimit = null;
  } else if (request.speedLimit) {
    speedLimit = request.speedLimit;
  }
  if (speedLimit) args.push('--limit-rate', speedLimit);

  const proxyUrl = store.get('proxyUrl');
  if (proxyUrl) args.push('--proxy', proxyUrl);

  const cookiesBrowser = noCookies ? null : store.get('cookiesFromBrowser');
  if (cookiesBrowser) args.push('--cookies-from-browser', cookiesBrowser);
  if (cookiesFile) args.push('--cookies', cookiesFile);

  const ffmpegPath = getFfmpegPath();
  if (fs.existsSync(ffmpegPath)) {
    args.push('--ffmpeg-location', path.dirname(ffmpegPath));
  }

  // aria2c: downloads fragmentados paralelos pra vídeo (não pra áudio/extração)
  const aria2 = getAria2Path();
  if (aria2 && !isAudio) {
    args.push('--downloader', 'aria2c');
    args.push('--downloader-args', 'aria2c:-x16 -s16 -k1M --file-allocation=none --summary-interval=0 --console-log-level=warn');
  }
  if (isPlaylist && request.playlistItems) {
    args.push('--playlist-items', request.playlistItems);
  }
  if (request.archivePath) {
    args.push('--download-archive', request.archivePath);
  }
  if (isPlaylist) {
    args.push('-o', path.join(categoryDir, '%(playlist_title,playlist)s', '%(playlist_index)02d - %(title)s.%(ext)s'));
  } else {
    args.push('--no-playlist', '-o', path.join(categoryDir, '%(title)s.%(ext)s'));
  }
  args.push('--continue', '--newline', request.url);

  return { args, targetFolder: categoryDir };
}

// ─── Download logs ───────────────────────────────────────────────────────────
function getLogsDir() {
  const dir = path.join(app.getPath('userData'), 'logs');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function writeDownloadLog(job, plan, exitCode) {
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(getLogsDir(), `download-${job.request.downloadId}-${stamp}.log`);
    const header = [
      `TurboDown download log`,
      `Date: ${new Date().toISOString()}`,
      `URL: ${job.request.url}`,
      `Format: ${job.request.format}`,
      `Status: ${job.status}`,
      `Exit code: ${exitCode}`,
      `Error: ${job.errorMessage || 'none'}`,
      ``,
      `Command: yt-dlp ${plan.args.map(a => JSON.stringify(a)).join(' ')}`,
      ``,
      `─── yt-dlp output ───`,
      job.stderr || '(empty)'
    ].join('\n');
    fs.writeFileSync(file, header, 'utf8');
    job.logFile = file;
  } catch (e) {
    console.warn('Failed to write download log:', e);
  }
}

ipcMain.handle('open-logs-folder', async () => {
  const dir = getLogsDir();
  const error = await shell.openPath(dir);
  if (error) throw new Error(`Não foi possível abrir a pasta de logs: ${error}`);
  return true;
});

ipcMain.handle('get-recent-logs', () => {
  try {
    const dir = getLogsDir();
    const files = fs.readdirSync(dir)
      .filter(f => f.endsWith('.log'))
      .map(f => ({ name: f, path: path.join(dir, f), mtime: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, 10);
    return files.map(f => {
      const content = fs.readFileSync(f.path, 'utf8');
      const lines = content.split(/\r?\n/);
      return {
        name: f.name,
        date: new Date(f.mtime).toLocaleString('pt-BR'),
        preview: lines.slice(0, 12).join('\n'),
        error: lines.find(l => /ERROR|error|falha/i.test(l)) || ''
      };
    });
  } catch { return []; }
});

async function runDownloadJob(job) {
  const { request } = job;
  let cookiesFile = null;
  try {
    cookiesFile = await exportGoogleCookiesFile();
  } catch (e) {}
  let plan;
  try {
    plan = createDownloadPlan(request, {
      noCookies: Boolean(job.cookiesRetried),
      cookiesFile
    });
  } catch (error) {
    job.status = 'error';
    job.errorMessage = `Não foi possível preparar a pasta de destino: ${error.message}`;
    sendDownloadProgress(job, { status: 'error', message: job.errorMessage });
    return Promise.reject(new Error(job.errorMessage));
  }

  return new Promise((resolve, reject) => {
    const id = request.downloadId;
    const child = spawn(getYtDlpPath(), plan.args, {
      shell: false,
      windowsHide: true,
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }
    });
    job.child = child;
    job.status = 'downloading';
    job.pauseRequested = false;
    job.cancelRequested = false;
    job.stderr = '';
    job.lastProgress = 0;
    job.currentItem = 0;
    job.totalItems = 0;
    job.detectedTitle = '';
    job.lastSavedFilePath = '';
    activeDownloads.set(id, child);
    let stdoutBuffer = '';
    let settled = false;

    const finishError = (error, code) => {
      if (settled) return;
      settled = true;
      activeDownloads.delete(id);
      job.child = null;
      job.status = 'error';
      job.errorMessage = error
        ? `Não foi possível iniciar o yt-dlp: ${error.message}`
        : formatDownloadError(job.stderr, code);
      writeDownloadLog(job, plan, code);
      sendDownloadProgress(job, {
        status: 'error',
        percent: job.lastProgress,
        message: job.errorMessage,
        details: job.stderr.trim()
      });

      // Enviar notificação de erro
      if (Notification.isSupported()) {
        new Notification({
          title: 'Download Falhou',
          body: job.detectedTitle ? `${job.detectedTitle}: ${job.errorMessage}` : job.errorMessage,
          appName: 'TurboDown'
        }).show();
      }

      reject(new Error(job.errorMessage));
    };

    const processLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      const itemMatch = trimmed.match(/\[download\]\s+Downloading\s+(?:item|video)\s+(\d+)\s+of\s+(\d+)/i);
      if (itemMatch) {
        job.currentItem = Number.parseInt(itemMatch[1], 10);
        job.totalItems = Number.parseInt(itemMatch[2], 10);
      }

      const progressMatch = trimmed.match(
        /\[download\]\s+([\d.]+)%\s+of\s+([\d.]+\w+)(?:\s+at\s+([\d.]+\w+\/s))?(?:\s+ETA\s+([\d:]+))?/
      ) || trimmed.match(/\[download\]\s+([\d.]+)%/);
      if (progressMatch) {
        job.lastProgress = Number.parseFloat(progressMatch[1]);
        sendDownloadProgress(job, {
          percent: job.lastProgress,
          size: progressMatch[2] || '',
          speed: progressMatch[3] || '',
          eta: progressMatch[4] || '',
          currentItem: job.currentItem,
          totalItems: job.totalItems,
          title: job.detectedTitle,
          status: 'downloading'
        });
      }

      if (trimmed.startsWith('[download] Destination:')) {
        job.lastSavedFilePath = trimmed.replace('[download] Destination:', '').trim();
        job.detectedTitle = path.basename(job.lastSavedFilePath);
        sendDownloadProgress(job, {
          percent: job.lastProgress,
          currentItem: job.currentItem,
          totalItems: job.totalItems,
          title: job.detectedTitle,
          filePath: job.lastSavedFilePath,
          status: 'downloading',
          message: `Baixando: ${job.detectedTitle}`
        });
      } else if (trimmed.startsWith('[Merger]')) {
        sendDownloadProgress(job, {
          percent: job.lastProgress,
          currentItem: job.currentItem,
          totalItems: job.totalItems,
          title: job.detectedTitle,
          filePath: job.lastSavedFilePath,
          status: 'processing',
          message: 'Finalizando o arquivo...'
        });
      }
    };

    child.stdout.on('data', (data) => {
      stdoutBuffer += data.toString();
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() || '';
      lines.forEach(processLine);
    });

    child.stderr.on('data', (data) => {
      job.stderr = `${job.stderr}${data.toString()}`.slice(-12000);
    });

    child.once('error', (error) => finishError(error));
    child.once('close', (code) => {
      if (stdoutBuffer) processLine(stdoutBuffer);
      if (settled) return;
      activeDownloads.delete(id);
      job.child = null;

      if (job.pauseRequested) {
        job.pauseRequested = false;
        job.status = 'paused';
        sendDownloadProgress(job, { status: 'paused', percent: job.lastProgress });
        settled = true;
        resolve({ paused: true });
        return;
      }

      if (job.cancelRequested) {
        downloadJobs.delete(id);
        job.status = 'cancelled';
        sendDownloadProgress(job, { status: 'cancelled', percent: job.lastProgress });
        settled = true;
        resolve({ cancelled: true });
        return;
      }

      // Retry automático: se falhou descriptografando cookies do navegador,
      // tenta de novo sem cookies (maioria dos vídeos não precisa).
      if (code !== 0 && !job.cookiesRetried && store.get('cookiesFromBrowser') &&
          /decrypt|dpapi|cookies/i.test(job.stderr)) {
        job.cookiesRetried = true;
        job.stderr = '';
        job.lastProgress = 0;
        runDownloadJob(job).then(resolve, reject);
        return;
      }

      if (code === 0) {
        let targetFolder = plan.targetFolder;
        if (job.lastSavedFilePath) targetFolder = path.dirname(job.lastSavedFilePath);
        downloadJobs.delete(id);
        job.status = 'complete';
        writeDownloadLog(job, plan, code);
        sendDownloadProgress(job, {
          percent: 100,
          currentItem: job.currentItem,
          totalItems: job.totalItems,
          title: job.detectedTitle,
          targetFolder,
          filePath: job.lastSavedFilePath,
          status: 'complete'
        });

        // Enviar notificação de sucesso (clicável abre a pasta do arquivo)
        if (Notification.isSupported()) {
          const notification = new Notification({
            title: 'Download Concluído',
            body: job.detectedTitle || 'Download finalizado com sucesso!',
            appName: 'TurboDown'
          });
          notification.on('click', () => {
            if (job.lastSavedFilePath && fs.existsSync(job.lastSavedFilePath)) {
              if (process.platform === 'win32') {
                spawn('explorer.exe', ['/select,', job.lastSavedFilePath], { windowsHide: true, detached: true });
              } else {
                shell.showItemInFolder(job.lastSavedFilePath);
              }
            } else if (targetFolder) {
              shell.openPath(targetFolder);
            }
          });
          notification.show();
        }

        settled = true;
        const finalFilePath = job.lastSavedFilePath;

        // Auto-upload para Telegram se configurado (assíncrono)
        if (telegramAutoUpload && finalFilePath && fs.existsSync(finalFilePath)) {
          const isAudio = AUDIO_FORMATS.includes(job.request.format);
          const isPlaylist = job.request.downloadPlaylist &&
            (job.request.url.includes('list=') || job.request.url.includes('/playlist'));
          const mediaType = isAudio ? 'audio' : 'video';
          const folder = isPlaylist ? 'Playlists' : (isAudio ? 'Músicas' : 'Vídeos');
          uploadToTelegram(finalFilePath, job.detectedTitle, mediaType, job.request.downloadId, { source: 'download', folder }).then(result => {
            if (result.success && telegramDeleteAfterUpload) {
              try {
                fs.unlinkSync(finalFilePath);
                console.log('Arquivo local deletado após upload:', finalFilePath);
              } catch (e) {
                console.warn('Não foi possível deletar arquivo local:', e);
              }
            }
          }).catch(() => {});
        }

        resolve({ success: true, folder: targetFolder, file: finalFilePath });
        return;
      }

      finishError(null, code);
    });
  });
}

ipcMain.handle('download-media', async (_event, input) => {
  const request = validateDownloadRequest(input);
  const normalizedRequest = {
    ...request,
    outputPath: request.outputPath || store.get('downloadPath') || app.getPath('downloads')
  };
  let job = downloadJobs.get(request.downloadId);

  if (job) {
    if (!['paused', 'error'].includes(job.status)) {
      throw new Error('Este download já está em andamento.');
    }
    if (job.request.url !== normalizedRequest.url || job.request.format !== normalizedRequest.format) {
      throw new Error('Não é possível reutilizar o identificador para outro download.');
    }
    job.request = normalizedRequest;
  } else {
    job = {
      request: normalizedRequest,
      status: 'pending',
      child: null,
      pauseRequested: false,
      cancelRequested: false
    };
    downloadJobs.set(request.downloadId, job);
  }

  return runDownloadJob(job);
});

ipcMain.handle('pause-download', (_event, downloadId) => {
  const job = downloadJobs.get(downloadId);
  if (!job || !job.child || job.status !== 'downloading') return false;
  job.pauseRequested = true;
  job.status = 'pausing';
  sendDownloadProgress(job, { status: 'pausing', percent: job.lastProgress });
  stopDownloadProcess(job.child, { graceful: true });
  return true;
});

// ─── Open Category Folder ─────────────────────────────────────────────────────
ipcMain.handle('open-category-folder', async (event, { category, basePath } = {}) => {
  const root = basePath || store.get('downloadPath') || app.getPath('downloads');
  const categories = {
    videos: 'Vídeos',
    musicas: 'Músicas',
    playlists: 'Playlists'
  };
  const target = categories[category] ? path.join(root, categories[category]) : root;

  try {
    if (!fs.existsSync(target)) {
      fs.mkdirSync(target, { recursive: true });
    }
  } catch (e) {}

  const error = await shell.openPath(target);
  if (error) {
    throw new Error(`Não foi possível abrir a pasta: ${error}`);
  }
  return true;
});

// ─── Cancel Download ──────────────────────────────────────────────────────────
ipcMain.handle('cancel-download', (event, downloadId) => {
  const job = downloadJobs.get(downloadId);
  if (!job) return false;
  job.cancelRequested = true;
  job.pauseRequested = false;
  if (job.child) {
    stopDownloadProcess(job.child);
  } else {
    downloadJobs.delete(downloadId);
    job.status = 'cancelled';
    sendDownloadProgress(job, { status: 'cancelled', percent: job.lastProgress || 0 });
  }
  return true;
});

// ─── Open File / Folder ───────────────────────────────────────────────────────
ipcMain.handle('open-file', async (event, filePath) => {
  const target = resolveExistingPath(filePath);
  const error = await shell.openPath(target);
  if (error) {
    throw new Error(`Não foi possível abrir o arquivo: ${error}`);
  }
  return true;
});

ipcMain.handle('open-folder', async (event, folderPath) => {
  const target = folderPath || store.get('downloadPath') || app.getPath('downloads');
  try {
    if (!fs.existsSync(target)) {
      fs.mkdirSync(target, { recursive: true });
    }
  } catch (e) {}
  const error = await shell.openPath(target);
  if (error) {
    throw new Error(`Não foi possível abrir a pasta: ${error}`);
  }
  return true;
});

// Reabre a pasta do arquivo já com ele selecionado no Explorer
ipcMain.handle('reveal-path', async (event, filePath) => {
  const target = resolveExistingPath(filePath);
  if (!target || !fs.existsSync(target)) return false;
  if (process.platform === 'win32') {
    spawn('explorer.exe', ['/select,', target], { windowsHide: true, detached: true });
    return true;
  }
  const error = await shell.openPath(path.dirname(target));
  if (error) throw new Error(`Não foi possível abrir a pasta: ${error}`);
  return true;
});

// ─── Download preferences and tool diagnostics ───────────────────────────────
ipcMain.handle('get-download-preferences', () => getDownloadPreferences());

ipcMain.handle('save-download-preferences', (_event, preferences) => {
  if (!preferences || !VIDEO_FORMATS.includes(preferences.videoFormat) ||
      !AUDIO_FORMATS.includes(preferences.audioFormat)) {
    throw new Error('Qualidade padrão de vídeo ou áudio inválida.');
  }
  store.set('videoFormat', preferences.videoFormat);
  store.set('audioFormat', preferences.audioFormat);
  store.set('defaultFormat', preferences.videoFormat);
  return getDownloadPreferences();
});

function runVersionCommand(command, args, timeoutMs = 8000) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const child = spawn(command, args, { shell: false, windowsHide: true });
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish({ exitCode: null, stdout, stderr, error: 'Tempo limite excedido.' });
    }, timeoutMs);

    child.stdout.on('data', data => { stdout += data.toString(); });
    child.stderr.on('data', data => { stderr += data.toString(); });
    child.once('error', error => finish({ exitCode: null, stdout, stderr, error: error.message }));
    child.once('close', exitCode => finish({ exitCode, stdout, stderr }));
  });
}

async function checkInstalledTool(command, args) {
  const result = await runVersionCommand(command, args);
  if (result.exitCode !== 0) {
    return {
      installed: false,
      version: null,
      error: result.error || result.stderr.trim() || 'Comando não encontrado.'
    };
  }
  const output = `${result.stdout}\n${result.stderr}`.trim();
  return { installed: true, version: output.split(/\r?\n/)[0] || 'Versão desconhecida' };
}

// ─── yt-dlp desatualizado ────────────────────────────────────────────────────
function parseYtDlpVersion(text) {
  const m = String(text || '').match(/\d{4}\.\d{1,2}\.\d{1,2}/);
  return m ? m[0] : null;
}

function compareToolVersions(a, b) {
  const pa = String(a).split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

async function fetchLatestYtDlpVersion() {
  try {
    const res = await fetch('https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest', {
      headers: { 'user-agent': 'TurboDown', accept: 'application/vnd.github+json' }
    });
    if (!res.ok) return null;
    const j = await res.json();
    const tag = String(j.tag_name || '').replace(/^yt-dlp\//i, '').replace(/^v/i, '');
    const m = tag.match(/\d{4}\.\d{1,2}\.\d{1,2}/);
    return m ? m[0] : null;
  } catch (e) { return null; }
}

// Avisa (no máx. 1x/dia) quando o yt-dlp instalado está atrás do último release —
// versão velha é a causa nº 1 de erros de download ("file too big", 403, etc.)
async function notifyIfYtDlpOutdated() {
  try {
    const ytDlp = await checkInstalledTool(getYtDlpPath(), ['--version']);
    if (!ytDlp.installed) return;
    const current = parseYtDlpVersion(ytDlp.version);
    const latest = await fetchLatestYtDlpVersion();
    if (!current || !latest || compareToolVersions(latest, current) <= 0) return;
    const today = new Date().toISOString().slice(0, 10);
    if (store.get('ytdlp.outdatedNotified') === today) return;
    store.set('ytdlp.outdatedNotified', today);
    if (Notification.isSupported()) {
      new Notification({
        title: 'yt-dlp desatualizado',
        body: `Versão instalada ${current} — mais recente ${latest}. Abra Configurações → Diagnóstico para atualizar.`,
        appName: 'TurboDown'
      }).show();
    }
  } catch (e) {}
}

ipcMain.handle('check-download-tools', async () => {
  const [ytDlp, ffmpeg] = await Promise.all([
    checkInstalledTool(getYtDlpPath(), ['--version']),
    checkInstalledTool(getFfmpegPath(), ['-version'])
  ]);
  const current = ytDlp.installed ? parseYtDlpVersion(ytDlp.version) : null;
  const latest = current ? await fetchLatestYtDlpVersion() : null;
  if (current && latest) {
    ytDlp.latest = latest;
    ytDlp.outdated = compareToolVersions(latest, current) > 0;
  }
  return { ytDlp, ffmpeg };
});

ipcMain.handle('get-ffmpeg-path', () => getFfmpegPath());

// ── Clima atual (Open-Meteo, sem API key) + geolocalização do renderer ──────
// Permite navigator.geolocation só pro renderer do app (webviews de sites
// continuam com o handler próprio deles).
try {
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    callback(permission === 'geolocation');
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'geolocation');
} catch (e) {}

const weatherCache = new Map(); // "lat,lon" -> { data, ts }
ipcMain.handle('weather-current', async (_e, { lat, lon } = {}) => {
  const la = parseFloat(lat), lo = parseFloat(lon);
  if (!isFinite(la) || !isFinite(lo)) return { success: false, message: 'Coordenadas inválidas' };
  const key = `${la.toFixed(2)},${lo.toFixed(2)}`;
  const hit = weatherCache.get(key);
  if (hit && Date.now() - hit.ts < 30 * 60000) return { success: true, ...hit.data };
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day&timezone=auto`;
    const r = await fetch(url);
    const j = await r.json();
    if (!j || !j.current) return { success: false, message: 'Sem dados de clima' };
    let city = '';
    try {
      const g = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${la}&longitude=${lo}&localityLanguage=pt`);
      const gj = await g.json();
      city = gj.city || gj.locality || gj.principalSubdivision || '';
    } catch (e) {}
    const data = { temp: j.current.temperature_2m, feels: j.current.apparent_temperature, humidity: j.current.relative_humidity_2m, wind: j.current.wind_speed_10m, code: j.current.weather_code, isDay: j.current.is_day, city, units: j.current_units || {} };
    if (weatherCache.size >= 50) weatherCache.delete(weatherCache.keys().next().value);
    weatherCache.set(key, { data, ts: Date.now() });
    return { success: true, ...data };
  } catch (e) {
    return { success: false, message: e.message };
  }
});
ipcMain.handle('get-ytdlp-path', () => getYtDlpPath());

// ─── Settings backup / restore ───────────────────────────────────────────────
const BACKUP_KEYS = [
  'theme', 'downloadPath', 'defaultFormat', 'videoFormat', 'audioFormat',
  'googleShieldsEnabled', 'customUserAgent', 'adBlockEnabled',
  'speedLimit', 'proxyUrl', 'cookiesFromBrowser',
  'discordPresence', 'discordClientId', 'telegramFiles', 'telegramFolders', 'telegramFolderIcons', 'telegramFolderColors', 'telegramFavorites', 'telegram.watchFolders'
];

ipcMain.handle('export-settings', async () => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Exportar configurações',
    defaultPath: path.join(app.getPath('documents'), 'turbodown-config.json'),
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePath) return null;

  const data = {};
  for (const key of BACKUP_KEYS) {
    const value = key === 'telegramFiles' ? getTelegramFiles() : store.get(key);
    if (value !== undefined) data[key] = value;
  }
  data._exportedAt = new Date().toISOString();
  data._app = 'TurboDown';
  fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2), 'utf8');
  return result.filePath;
});

ipcMain.handle('import-settings', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Importar configurações',
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePaths.length) return null;

  const raw = fs.readFileSync(result.filePaths[0], 'utf8');
  const data = JSON.parse(raw);
  if (!data || typeof data !== 'object') {
    throw new Error('Arquivo de configuração inválido.');
  }

  const applied = [];
  for (const key of BACKUP_KEYS) {
    if (data[key] !== undefined) {
      setCloudKey(key, data[key]);
      applied.push(key);
    }
  }
  return { applied, file: result.filePaths[0] };
});

ipcMain.handle('get-custom-user-agent', () => store.get('customUserAgent'));
ipcMain.handle('set-custom-user-agent', (_event, userAgent) => {
  store.set('customUserAgent', userAgent || null);
  // Reconfigurar sessões existentes com o novo User-Agent
  session.defaultSession.setUserAgent(userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36');
  return true;
});

ipcMain.handle('get-download-advanced', () => ({
  speedLimit: store.get('speedLimit') || '',
  proxyUrl: store.get('proxyUrl') || '',
  cookiesFromBrowser: store.get('cookiesFromBrowser') || ''
}));

ipcMain.handle('save-download-advanced', (_event, options = {}) => {
  store.set('speedLimit', options.speedLimit || null);
  store.set('proxyUrl', options.proxyUrl || null);
  store.set('cookiesFromBrowser', options.cookiesFromBrowser || null);
  return true;
});

ipcMain.handle('get-youtube-anonymous', () => Boolean(store.get('youtubeAnonymous', true)));
ipcMain.handle('set-youtube-anonymous', (_event, enabled) => {
  store.set('youtubeAnonymous', Boolean(enabled));
  return true;
});

// ─── SponsorBlock (pular patrocínios) ────────────────────────────────────────
ipcMain.handle('get-sponsorblock', () => Boolean(store.get('sponsorblockEnabled', true)));
ipcMain.handle('set-sponsorblock', (_event, enabled) => {
  store.set('sponsorblockEnabled', Boolean(enabled));
  return true;
});

const sbSegmentCache = new Map(); // videoId -> { ts, segments }
ipcMain.handle('sponsorblock-segments', async (_event, videoId) => {
  const id = String(videoId || '').trim();
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return { segments: [] };
  const cached = sbSegmentCache.get(id);
  if (cached && Date.now() - cached.ts < 10 * 60 * 1000) return { segments: cached.segments };
  try {
    const cats = encodeURIComponent('["sponsor","selfpromo","interaction","intro","outro","preview","music_offtopic"]');
    const res = await fetch(`https://sponsor.ajay.app/api/skipSegments?videoID=${id}&categories=${cats}`, {
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return { segments: cached ? cached.segments : [] };
    const data = await res.json();
    const segments = (data.segments || [])
      .map(s => (Array.isArray(s.segment) ? [Number(s.segment[0]), Number(s.segment[1])] : null))
      .filter(s => s && s[0] >= 0 && s[1] > s[0] && s[1] - s[0] < 600);
    sbSegmentCache.set(id, { ts: Date.now(), segments });
    if (sbSegmentCache.size > 300) sbSegmentCache.delete(sbSegmentCache.keys().next().value);
    return { segments };
  } catch {
    return { segments: cached ? cached.segments : [] };
  }
});

ipcMain.handle('get-onboarding-done', () => Boolean(store.get('onboardingDone')));
ipcMain.handle('set-onboarding-done', () => {
  store.set('onboardingDone', true);
  return true;
});

// Troca de interface (legado ↔ React) — grava preferência e reinicia o app
ipcMain.handle('set-ui-mode', (_event, mode) => {
  if (mode === 'react' || mode === 'legacy') store.set('uiMode', mode);
  app.relaunch();
  app.exit(0);
});

// ─── Sugestões de busca do YouTube ───────────────────────────────────────────
ipcMain.handle('youtube-suggestions', (_event, query) => {
  return new Promise((resolve) => {
    const q = String(query || '').trim();
    if (q.length < 2) return resolve([]);
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=pt&gl=BR&q=${encodeURIComponent(q)}`;
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      let body = '';
      res.on('data', d => { body += d; });
      res.on('end', () => {
        try {
          const data = JSON.parse(body);
          resolve(Array.isArray(data[1]) ? data[1].slice(0, 8) : []);
        } catch { resolve([]); }
      });
    });
    req.on('error', () => resolve([]));
    req.setTimeout(5000, () => { req.destroy(); resolve([]); });
  });
});

// ─── Downloads agendados ─────────────────────────────────────────────────────
function getSchedules() {
  return store.get('scheduledDownloads') || [];
}

function saveSchedules(list) {
  store.set('scheduledDownloads', list);
}

function getScheduleLog() {
  return store.get('scheduleLog') || [];
}

function addScheduleLog(entry) {
  const log = getScheduleLog();
  log.unshift({ time: new Date().toISOString(), ...entry });
  store.set('scheduleLog', log.slice(0, 50));
}

const REPEAT_LABELS = { none: 'Único', daily: 'Diário', weekly: 'Semanal', monthly: 'Mensal', interval: 'A cada Xh' };

function computeNextRun(runAt, repeat, intervalHours) {
  const d = new Date(runAt);
  if (repeat === 'daily') d.setDate(d.getDate() + 1);
  else if (repeat === 'weekly') d.setDate(d.getDate() + 7);
  else if (repeat === 'monthly') d.setMonth(d.getMonth() + 1);
  else if (repeat === 'interval') d.setHours(d.getHours() + (Number(intervalHours) || 24));
  else return null;
  return d.toISOString();
}

ipcMain.handle('get-schedules', () => ({
  items: getSchedules(),
  log: getScheduleLog().slice(0, 20)
}));

function normalizeScheduleInput(data = {}) {
  const url = String(data.url || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) throw new Error('URL inválida.');
  const runAt = new Date(data.runAt);
  if (isNaN(runAt.getTime())) throw new Error('Data/hora inválida.');
  const repeat = ['none', 'daily', 'weekly', 'monthly', 'interval'].includes(data.repeat) ? data.repeat : 'none';
  return {
    url,
    format: data.format || 'default-video',
    runAt: runAt.toISOString(),
    label: data.label || url,
    repeat,
    intervalHours: repeat === 'interval' ? Math.max(1, Math.min(720, Number(data.intervalHours) || 24)) : null,
    onlyNew: data.onlyNew === true,
    playlistCount: Math.max(0, Math.min(500, parseInt(data.playlistCount, 10) || 0)),
    enabled: data.enabled !== false
  };
}

ipcMain.handle('add-schedule', (_event, data) => {
  const item = normalizeScheduleInput(data);
  item.id = `sched-${Date.now()}`;
  item.createdAt = new Date().toISOString();
  item.notified5min = false;
  const schedules = getSchedules();
  schedules.push(item);
  saveSchedules(schedules);
  return item;
});

ipcMain.handle('update-schedule', (_event, id, data) => {
  const schedules = getSchedules();
  const idx = schedules.findIndex(s => s.id === id);
  if (idx === -1) throw new Error('Agendamento não encontrado.');
  const merged = { ...schedules[idx], ...normalizeScheduleInput({ ...schedules[idx], ...data }), id, createdAt: schedules[idx].createdAt };
  merged.notified5min = false;
  schedules[idx] = merged;
  saveSchedules(schedules);
  return merged;
});

ipcMain.handle('remove-schedule', (_event, id) => {
  saveSchedules(getSchedules().filter(s => s.id !== id));
  return true;
});

// Executa um agendamento (disparado pelo timer ou manualmente)
function executeSchedule(item) {
  const fmt = item.format === 'default-video'
    ? (store.get('videoFormat') || '720p')
    : item.format === 'default-audio'
      ? (store.get('audioFormat') || 'mp3')
      : item.format;
  const request = {
    url: item.url,
    format: fmt,
    downloadId: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    downloadPlaylist: true,
    subs: false,
    thumbnail: false,
    mp3Quality: '320k'
  };
  try {
    const validated = validateDownloadRequest(request);
    validated.outputPath = store.get('downloadPath') || app.getPath('downloads');
    // "Só novos": download-archive do yt-dlp pula itens já baixados
    if (item.onlyNew) {
      const archiveDir = path.join(app.getPath('userData'), 'schedule-archives');
      fs.mkdirSync(archiveDir, { recursive: true });
      validated.archivePath = path.join(archiveDir, `${item.id}.txt`);
    }
    // Quantidade de itens da playlist (ex.: primeiros 10 → --playlist-items 1-10)
    if (item.playlistCount > 0) {
      validated.playlistItems = `1-${item.playlistCount}`;
    }
    runDownloadJob({
      request: validated,
      status: 'pending',
      child: null,
      pauseRequested: false,
      cancelRequested: false
    }).then((result) => {
      addScheduleLog({ label: item.label, status: 'success', message: 'Download concluído' });
      if (telegramAutoUpload && result && result.file && fs.existsSync(result.file)) {
        const isAudio = AUDIO_FORMATS.includes(validated.format);
        const mediaType = isAudio ? 'audio' : 'video';
        uploadToTelegram(result.file, item.label, mediaType, null, { source: 'download', folder: 'Agendados' }).then(uploadResult => {
          if (uploadResult.success && telegramDeleteAfterUpload) {
            try {
              fs.unlinkSync(result.file);
              console.log('Arquivo agendado deletado após upload:', result.file);
            } catch (e) {
              console.warn('Não foi possível deletar arquivo agendado:', e);
            }
          }
        }).catch(() => {});
      }
    }).catch((err) => {
      addScheduleLog({ label: item.label, status: 'error', message: err.message });
    });
    return true;
  } catch (e) {
    addScheduleLog({ label: item.label, status: 'error', message: e.message });
    return false;
  }
}

// Verifica agendamentos a cada 30s
setInterval(() => {
  const schedules = getSchedules();
  if (!schedules.length) return;
  const now = Date.now();
  let changed = false;
  const remaining = [];

  for (const s of schedules) {
    if (s.enabled === false) { remaining.push(s); continue; }
    const runTime = new Date(s.runAt).getTime();

    // Notificação ~5min antes
    if (!s.notified5min && runTime - now <= 5 * 60000 && runTime - now > 0) {
      s.notified5min = true;
      changed = true;
      if (Notification.isSupported()) {
        new Notification({
          title: 'Download agendado em breve',
          body: `${s.label} — começa em ~5 minutos`,
          appName: 'TurboDown'
        }).show();
      }
    }

    if (runTime <= now) {
      changed = true;
      s.notified5min = false;
      const ok = executeSchedule(s);
      if (Notification.isSupported()) {
        new Notification({
          title: ok ? 'Download agendado iniciado' : 'Falha no download agendado',
          body: s.label,
          appName: 'TurboDown'
        }).show();
      }
      const nextRun = computeNextRun(s.runAt, s.repeat, s.intervalHours);
      if (nextRun) {
        s.runAt = nextRun;
        remaining.push(s);
      } // senão: one-shot, remove
    } else {
      remaining.push(s);
    }
  }

  if (changed) saveSchedules(remaining);
}, 30000);

ipcMain.handle('update-ytdlp', async () => {
  if (activeDownloads.size > 0) {
    throw new Error('Aguarde os downloads ativos terminarem antes de atualizar o yt-dlp.');
  }
  const command = getYtDlpPath();
  const result = await runVersionCommand(command, ['-U'], 120000);
  if (result.exitCode !== 0) {
    throw new Error(result.error || result.stderr.trim() || 'O yt-dlp não conseguiu se atualizar.');
  }
  return checkInstalledTool(command, ['--version']);
});

// ─── Application updates ─────────────────────────────────────────────────────
let appUpdateStatus = {
  status: 'idle',
  version: app.getVersion(),
  message: 'A verificação de atualizações ainda não foi executada.'
};

function sendAppUpdateStatus(status, details = {}) {
  appUpdateStatus = { ...appUpdateStatus, ...details, status };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app-update-status', appUpdateStatus);
  }
}

function initializeAutoUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;

  autoUpdater.on('checking-for-update', () => {
    sendAppUpdateStatus('checking', { message: 'Verificando atualizações...', error: null });
  });
  autoUpdater.on('update-available', (info) => {
    sendAppUpdateStatus('available', {
      version: info.version,
      message: `Nova versão ${info.version} encontrada. O download começará automaticamente.`,
      error: null
    });
    if (Notification.isSupported()) {
      new Notification({
        title: 'Atualização do TurboDown disponível',
        body: `A versão ${info.version} está sendo baixada.`,
        appName: 'TurboDown'
      }).show();
    }
  });
  autoUpdater.on('update-not-available', (info) => {
    sendAppUpdateStatus('up-to-date', {
      version: info.version || app.getVersion(),
      message: 'O TurboDown está atualizado.',
      error: null
    });
  });
  autoUpdater.on('download-progress', (progress) => {
    sendAppUpdateStatus('downloading', {
      percent: Math.round(progress.percent),
      message: `Baixando atualização: ${Math.round(progress.percent)}%`
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    sendAppUpdateStatus('downloaded', {
      version: info.version,
      message: `Versão ${info.version} pronta para instalar.`
    });
  });
  autoUpdater.on('error', (error) => {
    const noRelease = /404|latest\.yml/i.test(error.message);
    sendAppUpdateStatus('error', {
      message: noRelease
        ? 'Ainda não há uma versão publicada para atualização.'
        : 'Não foi possível verificar ou baixar atualizações.',
      error: error.message
    });
  });

  const isPortableBuild = process.platform === 'win32' && !!process.env.PORTABLE_EXECUTABLE_DIR;
  if (app.isPackaged && !isPortableBuild) {
    const checkUpdates = () => {
      autoUpdater.checkForUpdates().catch(error => {
        const noRelease = /404|latest\.yml/i.test(error.message);
        sendAppUpdateStatus('error', {
          message: noRelease
            ? 'Ainda não há uma versão publicada para atualização.'
            : 'Não foi possível verificar atualizações. Confira se há uma versão publicada.',
          error: error.message
        });
      });
    };
    checkUpdates();
    // Verificar novamente a cada 4 horas enquanto o app estiver aberto
    const updateInterval = setInterval(checkUpdates, 4 * 60 * 60 * 1000);
    app.on('will-quit', () => clearInterval(updateInterval));
    // Backup do índice da nuvem a cada hora
    const indexBackupInterval = setInterval(() => {
      if (getTelegramFiles().length) backupTelegramIndex().catch(() => {});
    }, 60 * 60 * 1000);
    app.on('will-quit', () => clearInterval(indexBackupInterval));
  } else if (isPortableBuild) {
    sendAppUpdateStatus('portable', {
      message: 'A atualização automática está disponível apenas na versão instalada pelo Setup.'
    });
  } else {
    sendAppUpdateStatus('development', {
      message: 'A verificação de atualizações funciona na versão instalada do TurboDown.'
    });
  }
}

// ─── YouTube Innertube — feed/busca sem API key ─────────────────────────────
// Busca a API key + contexto embutidos no youtube.com (ytcfg) e chama os
// endpoints internos /browse e /search. Retorna vídeos normalizados pro renderer.
const YT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
let ytInnertube = null; // { key, ctx, at }

function ytHttp(url, { method = 'GET', body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const payload = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = https.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method,
      headers: {
        'User-Agent': YT_UA,
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { resolve(null); }
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => { req.destroy(new Error('timeout')); });
    if (payload) req.write(payload);
    req.end();
  });
}

async function getInnertube() {
  if (ytInnertube && Date.now() - ytInnertube.at < 3600e3) return ytInnertube;
  const html = await new Promise((resolve, reject) => {
    https.get('https://www.youtube.com', { headers: { 'User-Agent': YT_UA, 'Accept-Language': 'pt-BR,pt;q=0.9' } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    }).on('error', reject).setTimeout(15000, function () { this.destroy(new Error('timeout')); });
  });
  const key = (html.match(/"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/) || [])[1];
  const clientVersion = (html.match(/"INNERTUBE_CONTEXT_CLIENT_VERSION"\s*:\s*"([^"]+)"/) || [])[1]
    || (html.match(/"clientVersion"\s*:\s*"([\d.]+)"/) || [])[1] || '2.20250101.00.00';
  if (!key) throw new Error('Não foi possível obter a chave do YouTube');
  ytInnertube = {
    key,
    ctx: { client: { clientName: 'WEB', clientVersion, hl: 'pt-BR', gl: 'BR' } },
    at: Date.now(),
  };
  return ytInnertube;
}

// Extrai vídeos de qualquer formato de renderer do Innertube (recursivo)
function extractVideos(node, out = [], depth = 0) {
  if (!node || depth > 14 || out.length >= 60) return out;
  if (Array.isArray(node)) { node.forEach((n) => extractVideos(n, out, depth + 1)); return out; }
  if (typeof node !== 'object') return out;
  const v = node.videoRenderer || node.compactVideoRenderer || node.playlistVideoRenderer;
  if (v && v.videoId) {
    const title = (v.title?.runs || []).map((r) => r.text).join('') || v.title?.simpleText || '';
    if (title && !out.some((x) => x.id === v.videoId)) {
      const thumbs = v.thumbnail?.thumbnails || [];
      out.push({
        id: v.videoId,
        title,
        channel: v.ownerText?.runs?.[0]?.text || v.shortBylineText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || '',
        views: v.viewCountText?.simpleText || v.shortViewCountText?.simpleText || '',
        length: v.lengthText?.simpleText || '',
        published: v.publishedTimeText?.simpleText || '',
        thumb: thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      });
    }
  }
  for (const k of Object.keys(node)) extractVideos(node[k], out, depth + 1);
  return out;
}

async function ytBrowse(endpoint, extraBody = {}) {
  const { key, ctx } = await getInnertube();
  const data = await ytHttp(`https://www.youtube.com/youtubei/v1/${endpoint}?key=${key}`, {
    method: 'POST',
    body: { context: ctx, ...extraBody },
  });
  if (!data) throw new Error('YouTube não respondeu');
  return extractVideos(data);
}

ipcMain.handle('yt-feed', async () => {
  try {
    return { success: true, videos: await ytBrowse('browse', { browseId: 'FEwhat_to_watch' }) };
  } catch (e) {
    return { success: false, message: e.message, videos: [] };
  }
});

ipcMain.handle('yt-search', async (_event, query) => {
  try {
    const q = String(query || '').trim();
    if (q.length < 2) return { success: true, videos: [] };
    return { success: true, videos: await ytBrowse('search', { query: q }) };
  } catch (e) {
    return { success: false, message: e.message, videos: [] };
  }
});

ipcMain.handle('yt-trending', async () => {
  try {
    return { success: true, videos: await ytBrowse('browse', { browseId: 'FEtrending' }) };
  } catch (e) {
    return { success: false, message: e.message, videos: [] };
  }
});

ipcMain.handle('get-app-version', () => app.getVersion());
ipcMain.handle('get-app-update-status', () => appUpdateStatus);
ipcMain.handle('check-app-update', async () => {
  if (!app.isPackaged || (process.platform === 'win32' && !!process.env.PORTABLE_EXECUTABLE_DIR)) {
    const portable = process.platform === 'win32' && !!process.env.PORTABLE_EXECUTABLE_DIR;
    return {
      status: portable ? 'portable' : 'development',
      message: portable
        ? 'A atualização automática está disponível apenas na versão instalada pelo Setup.'
        : 'A verificação funciona na versão instalada do TurboDown.'
    };
  }
  await autoUpdater.checkForUpdates();
  return appUpdateStatus;
});
ipcMain.handle('install-app-update', () => {
  if (appUpdateStatus.status !== 'downloaded') {
    throw new Error('Nenhuma atualização está pronta para instalar.');
  }
  autoUpdater.quitAndInstall(false, true);
});

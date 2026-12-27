// ===== Módulo: Nuvem Telegram (estilo Drive) =====
// Depende de globais do renderer.js: api, formatBytes, tdPrompt, webUtils, downloads

// Telegram configuration
async function saveTelegramConfig() {
  const result = await api.saveTelegramConfig({
    enabled: setTelegramEnabled.checked,
    botToken: setTelegramBotToken.value.trim(),
    autoUpload: setTelegramAutoUpload.checked,
    deleteAfterUpload: setTelegramDeleteAfterUpload.checked
  });
  if (result && result.botUsername) {
    // Nome do bot obtido automaticamente — inicia conexão
    telegramConnectionStatus.textContent = `Bot: @${result.botUsername}`;
  }
}
if (setTelegramEnabled) setTelegramEnabled.addEventListener('change', saveTelegramConfig);
if (setTelegramBotToken) setTelegramBotToken.addEventListener('change', saveTelegramConfig);
if (setTelegramAutoUpload) setTelegramAutoUpload.addEventListener('change', saveTelegramConfig);
if (setTelegramDeleteAfterUpload) setTelegramDeleteAfterUpload.addEventListener('change', saveTelegramConfig);

// Login via Telegram (/start) — automático ao clicar no botão
if (btnTelegramLogin) {
  btnTelegramLogin.addEventListener('click', async () => {
    if (!setTelegramBotToken.value.trim()) {
      alert('Cole o token do bot primeiro.');
      return;
    }
    // Habilita automaticamente ao conectar
    setTelegramEnabled.checked = true;
    await saveTelegramConfig();
    btnTelegramLogin.disabled = true;
    btnTelegramLogin.textContent = 'Aguardando /start...';
    btnTelegramCancel.classList.remove('hidden');
    telegramConnectionStatus.textContent = 'Aguardando conexão...';
    telegramConnectionStatus.classList.remove('logged-in', 'logged-out');

    const result = await api.startTelegramWait();
    if (!result.success) {
      btnTelegramLogin.disabled = false;
      btnTelegramLogin.textContent = 'Conectar com Telegram';
      btnTelegramCancel.classList.add('hidden');
      alert(result.message);
      return;
    }
  });
}

if (btnTelegramCancel) {
  btnTelegramCancel.addEventListener('click', async () => {
    await api.cancelTelegramWait();
    btnTelegramLogin.disabled = false;
    btnTelegramLogin.textContent = 'Conectar com Telegram';
    btnTelegramCancel.classList.add('hidden');
    telegramConnectionStatus.textContent = 'Cancelado';
  });
}

// Listeners para sucesso/timeout do login
ipcRenderer.on('telegram-login-success', (event, data) => {
  const isGroup = data.chatType === 'group' || data.chatType === 'supergroup';
  telegramConnectionStatus.textContent = isGroup ? 'Conectado (Grupo)' : 'Conectado';
  telegramConnectionStatus.classList.add('logged-in');
  telegramConnectionStatus.classList.remove('logged-out');
  btnTelegramLogin.disabled = false;
  btnTelegramLogin.textContent = 'Conectado';
  btnTelegramCancel.classList.add('hidden');
  alert(`Conectado com sucesso! Arquivos serão salvos no ${isGroup ? 'grupo' : 'chat privado'}.`);
});

ipcRenderer.on('telegram-login-timeout', () => {
  telegramConnectionStatus.textContent = 'Tempo esgotado';
  telegramConnectionStatus.classList.add('logged-out');
  btnTelegramLogin.disabled = false;
  btnTelegramLogin.textContent = 'Conectar com Telegram';
  btnTelegramCancel.classList.add('hidden');
  alert('Tempo esgotado. Tente novamente.');
});

// ─── Nuvem Telegram (estilo Drive) ───────────────────────────────────────────
const tgCloud = {
  bytesTotal: 0,
  bytesDone: 0,
  filesTotal: 0,
  filesDone: 0,
  idleTimer: null,
  inflight: {},
  currentName: ''
};

// formatBytes, telegramFileIconKey, previewKindOf, fileBelongsToFolder e
// countFilesUnderFolder vêm de js/nuvem-utils.js (globais, testáveis em node).
function telegramFileIconSvg(name) {
  return telegramFileIconKey(name);
}

function updateTelegramCloudUI() {
  if (!telegramCloud || !telegramCloudFill) return;
  const inflightEntries = Object.values(tgCloud.inflight);
  const inflightBytes = inflightEntries.reduce((s, e) => s + (e.loaded || 0), 0);
  const inflightSize = inflightEntries.reduce((s, e) => s + (e.size || 0), 0);
  const effDone = tgCloud.bytesDone + inflightBytes;
  // Se o 'start' passou antes da UI abrir (ex.: upload retomado), calcula o %
  // direto do que está voando agora — a barra reflete o envio em andamento.
  const pct = tgCloud.bytesTotal > 0
    ? Math.min(100, Math.round((effDone / tgCloud.bytesTotal) * 100))
    : (inflightSize > 0 ? Math.min(100, Math.round((inflightBytes / inflightSize) * 100))
    : (tgCloud.filesTotal > 0 ? Math.round((tgCloud.filesDone / tgCloud.filesTotal) * 100) : 0));
  telegramCloudFill.style.width = `${pct}%`;
  // Gradiente muda de cor conforme o progresso (azul → roxo → verde → dourado)
  const hue = 210 - (pct / 100) * 190;
  telegramCloudFill.style.background = `linear-gradient(90deg, hsl(${hue},85%,55%), hsl(${hue + 40},90%,60%))`;
  telegramCloud.style.setProperty('--cloud-hue', hue);
  telegramCloudPct.textContent = `${pct}%`;
  if (tgCloud.filesTotal > 0) {
    const namePart = tgCloud.currentName ? ` — ${tgCloud.currentName}` : '';
    telegramCloudLabel.textContent = tgCloud.filesDone >= tgCloud.filesTotal
      ? `Concluído — ${tgCloud.filesDone} arquivo(s)`
      : `Enviando ${tgCloud.filesDone + 1}/${tgCloud.filesTotal}${namePart} — ${formatBytes(effDone)} de ${formatBytes(tgCloud.bytesTotal)}`;
  } else if (inflightEntries.length) {
    const namePart = tgCloud.currentName ? ` — ${tgCloud.currentName}` : '';
    telegramCloudLabel.textContent = `Enviando${namePart} — ${pct}%`;
  } else {
    telegramCloudLabel.textContent = 'Nuvem Telegram';
  }
}

function resetTelegramCloud() {
  if (tgCloud.idleTimer) clearTimeout(tgCloud.idleTimer);
  tgCloud.idleTimer = setTimeout(() => {
    tgCloud.bytesTotal = tgCloud.bytesDone = tgCloud.filesTotal = tgCloud.filesDone = 0;
    tgCloud.inflight = {};
    tgCloud.currentName = '';
    telegramCloudFill.style.width = '0%';
    telegramCloudPct.textContent = '0%';
    telegramCloudLabel.textContent = 'Nuvem Telegram';
    renderTelegramFiles();
  }, 4000);
}

// Card visual no dashboard — mostra upload em andamento (inclusive retomado)
function updateDashUpload() {
  const card = document.getElementById('dash-upload');
  if (!card) return;
  const inflightEntries = Object.values(tgCloud.inflight);
  const inflightBytes = inflightEntries.reduce((s, e) => s + (e.loaded || 0), 0);
  const inflightSize = inflightEntries.reduce((s, e) => s + (e.size || 0), 0);
  const active = tgCloud.filesTotal > tgCloud.filesDone || inflightEntries.length > 0;
  if (!active) { card.classList.add('hidden'); return; }
  card.classList.remove('hidden');
  const pct = tgCloud.bytesTotal > 0
    ? Math.min(100, Math.round(((tgCloud.bytesDone + inflightBytes) / tgCloud.bytesTotal) * 100))
    : (inflightSize > 0 ? Math.min(100, Math.round((inflightBytes / inflightSize) * 100)) : 0);
  const fill = document.getElementById('du-bar-fill');
  const pctEl = document.getElementById('du-pct');
  const fileEl = document.getElementById('du-file');
  const titleEl = document.getElementById('du-title');
  if (fill) fill.style.width = `${pct}%`;
  if (pctEl) pctEl.textContent = `${pct}%`;
  if (fileEl) fileEl.textContent = tgCloud.currentName || 'Arquivo(s) na fila';
  if (titleEl) titleEl.textContent = tgCloud.filesTotal > 1 ? `Enviando ${tgCloud.filesDone + 1}/${tgCloud.filesTotal} arquivos` : 'Enviando para a nuvem';
}
document.getElementById('dash-upload')?.addEventListener('click', () => switchTab('nuvem'));

api.on('telegram-upload-event', (data) => {
  if (!data) return;
  if (data.type === 'start') {
    tgCloud.filesTotal++;
    tgCloud.bytesTotal += data.size || 0;
    tgCloud.currentName = data.fileName || '';
  } else if (data.type === 'progress') {
    // uploads são serializados — uma entrada por vez basta, mas guardo por nome p/ segurança
    const key = data.fileName || '_';
    tgCloud.inflight[key] = { loaded: data.loaded || 0, size: data.size || 0 };
    if (data.fileName) tgCloud.currentName = data.fileName;
  } else if (data.type === 'done' || data.type === 'error') {
    tgCloud.filesDone++;
    tgCloud.bytesDone += data.size || 0;
    tgCloud.inflight = {};
    if (tgCloud.filesDone >= tgCloud.filesTotal) {
      tgCloud.currentName = '';
      resetTelegramCloud();
    }
  }
  updateTelegramCloudUI();
  updateDashUpload();
});

// ─── Progresso dos downloads da nuvem (mesma barra de status do upload) ──────
const tgDl = { filesDone: 0, filesTotal: 0, current: '', pct: 0, idleTimer: null };

function updateTelegramDlUI() {
  if (!telegramCloud || !telegramCloudFill) return;
  // Upload em andamento tem prioridade na barra
  if (tgCloud.filesTotal > tgCloud.filesDone || Object.keys(tgCloud.inflight).length) return;
  const bulk = tgDl.filesTotal > 1;
  const active = bulk ? tgDl.filesDone < tgDl.filesTotal : !!tgDl.current;
  if (!active) {
    if (tgDl.idleTimer) return;
    tgDl.idleTimer = setTimeout(() => {
      tgDl.filesDone = tgDl.filesTotal = 0;
      tgDl.current = ''; tgDl.pct = 0;
      telegramCloudFill.style.width = '0%';
      telegramCloudPct.textContent = '0%';
      telegramCloudLabel.textContent = 'Nuvem Telegram';
    }, 4000);
    return;
  }
  if (tgDl.idleTimer) { clearTimeout(tgDl.idleTimer); tgDl.idleTimer = null; }
  const pct = bulk
    ? Math.min(100, Math.round(((tgDl.filesDone + tgDl.pct / 100) / tgDl.filesTotal) * 100))
    : tgDl.pct;
  telegramCloudFill.style.width = `${pct}%`;
  const hue = 160 - (pct / 100) * 60;
  telegramCloudFill.style.background = `linear-gradient(90deg, hsl(${hue},85%,55%), hsl(${hue + 40},90%,60%))`;
  telegramCloudPct.textContent = `${pct}%`;
  const namePart = tgDl.current ? ` — ${tgDl.current}` : '';
  telegramCloudLabel.textContent = bulk
    ? `Baixando ${tgDl.filesDone + 1}/${tgDl.filesTotal}${namePart} — ${tgDl.pct}%`
    : `Baixando${namePart} — ${pct}%`;
}

api.on('telegram-download-progress', (d) => {
  if (!d) return;
  if (d.total) tgDl.filesTotal = d.total;
  if (d.finished) {
    tgDl.filesDone++;
    if (d.done !== undefined) tgDl.filesDone = d.done;
    tgDl.current = '';
    tgDl.pct = 0;
  } else {
    tgDl.current = d.fileName || tgDl.current;
    tgDl.pct = d.percent || 0;
    if (d.done !== undefined) tgDl.filesDone = d.done;
  }
  updateTelegramDlUI();
});

let tgFolderFilter = '';

// Modal de input próprio — window.prompt() não existe no Electron
function tdPrompt(message, def = '') {
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.className = 'td-prompt-overlay';
    ov.innerHTML = `<div class="td-prompt"><div class="td-prompt-msg"></div><input class="td-prompt-input" /><div class="td-prompt-btns"><button class="btn-primary td-ok">OK</button><button class="btn-secondary td-cancel">Cancelar</button></div></div>`;
    ov.querySelector('.td-prompt-msg').textContent = message;
    const inp = ov.querySelector('.td-prompt-input');
    inp.value = def || '';
    document.body.appendChild(ov);
    inp.focus(); inp.select();
    const done = (v) => { ov.remove(); resolve(v); };
    ov.querySelector('.td-ok').onclick = () => done(inp.value);
    ov.querySelector('.td-cancel').onclick = () => done(null);
    inp.onkeydown = (e) => { if (e.key === 'Enter') done(inp.value); if (e.key === 'Escape') done(null); };
    ov.addEventListener('click', (e) => { if (e.target === ov) done(null); });
  });
}

let tgFolderPath = '';
let tgView = 'drive'; // drive | recent | starred | archived | backups | trash
function setTgView(v) {
  tgView = v;
  if (v !== 'drive') tgFolderPath = '';
  if (v === 'trash' || v === 'backups') tgFolderPath = '';
  document.querySelectorAll('.tg-side-item').forEach(el => el.classList.toggle('active', el.dataset.tgview === v));
  renderTelegramFiles();
}
let tgTypeFilter = '';
let tgDateFilter = 0; // dias — 0 = qualquer data
let tgFolderSort = 'name';
const tgSelected = new Set();
let tgLastFiles = []; // últimos arquivos renderizados (atalhos de teclado)
// Pastas fixadas no topo — persistidas em localStorage
function tgGetPins() {
  try { return JSON.parse(localStorage.getItem('td-tg-pins') || '[]'); } catch (e) { return []; }
}
function tgSetPins(pins) {
  try { localStorage.setItem('td-tg-pins', JSON.stringify(pins)); } catch (e) {}
}
const TG_FOLDER_COLORS = [
  '#3b82f6','#60a5fa','#38bdf8','#22d3ee','#2dd4bf','#34d399','#4ade80','#a3e635',
  '#eab308','#facc15','#fb923c','#f97316','#f43f5e','#ef4444','#f87171','#ec4899',
  '#f472b6','#e879f9','#c084fc','#a78bfa','#818cf8','#6366f1','#8b5cf6','#64748b'
];
// Gradientes prontos pra cor da pasta (CSS gradient)
const TG_FOLDER_GRADIENTS = [
  'linear-gradient(135deg,#0ea5e9,#6366f1)',
  'linear-gradient(135deg,#22d3ee,#a855f7)',
  'linear-gradient(135deg,#f97316,#ec4899)',
  'linear-gradient(135deg,#ec4899,#8b5cf6)',
  'linear-gradient(135deg,#22c55e,#0d9488)',
  'linear-gradient(135deg,#eab308,#f97316)',
  'linear-gradient(135deg,#ef4444,#f97316)',
  'linear-gradient(135deg,#8b5cf6,#ec4899)',
  'linear-gradient(135deg,#6366f1,#ec4899)',
  'linear-gradient(135deg,#14b8a6,#3b82f6)'
];
// Ícones Lucide pra pastas + imagens 3D (assets/icons-3d/*.png, pacote CC0 3dicons)
const TG_FOLDER_ICONS = ['folder','folder-open','music','film','image','file-text','archive','book-open','briefcase','gamepad-2','heart','star','layout-grid'];
const TG_FOLDER_ICONS_3D = ['folder','new-folder','fav-folder','file','file-text','file-fav','file-plus','picture','notebook','explorer'];
// Renderiza ícone Lucide como SVG inline (stroke=currentColor, herda cor do card)
function tgLucide(name, cls = '') {
  const inner = (typeof LUCIDE !== 'undefined' && LUCIDE[name]) || LUCIDE.folder;
  return `<svg class="tg-lucide ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}
// Ícone de pasta: 'img:nome' → PNG 3D; nome Lucide → SVG; senão → emoji/texto legado
function tgFolderIconHtml(iconName) {
  if (iconName && iconName.startsWith('img:')) {
    return `<img class="tg-fc-3d" src="../assets/icons-3d/${iconName.slice(4)}.png" alt="" draggable="false">`;
  }
  if (iconName && typeof LUCIDE !== 'undefined' && LUCIDE[iconName]) return tgLucide(iconName);
  return iconName || tgLucide('folder');
}

function tgFileUrl(p) { return 'file:///' + String(p).replace(/\\/g, '/'); }

// Botão de ação com ícone Lucide (substitui emojis)
function tgActBtn(iconName, title, fn, extraCls = '') {
  const b = document.createElement('button');
  b.className = 'btn-ghost btn-xs tg-act-btn' + (extraCls ? ' ' + extraCls : '');
  b.innerHTML = tgLucide(iconName, 'tg-lucide-btn');
  b.title = title;
  b.onclick = fn;
  return b;
}

// Seletor de estilo da pasta: cores + emojis
function showFolderStylePicker(folderPath, currentIcon) {
  const ov = document.createElement('div');
  ov.className = 'tg-style-overlay';
  const box = document.createElement('div');
  box.className = 'tg-style-box';
  box.innerHTML = `<div class="tg-style-title">Estilo da pasta</div>`;
  const colorsRow = document.createElement('div');
  colorsRow.className = 'tg-style-colors';
  [...TG_FOLDER_COLORS, ...TG_FOLDER_GRADIENTS].forEach(c => {
    const dot = document.createElement('span');
    dot.className = 'tg-color-dot';
    dot.style.background = c;
    if (c.startsWith('linear-gradient')) dot.classList.add('tg-color-grad');
    dot.onclick = async () => { await api.telegramSetFolderColor(folderPath, c); ov.remove(); renderTelegramFiles(); };
    colorsRow.appendChild(dot);
  });
  const noneDot = document.createElement('span');
  noneDot.className = 'tg-color-dot tg-color-none';
  noneDot.textContent = '✕';
  noneDot.title = 'Sem cor';
  noneDot.onclick = async () => { await api.telegramSetFolderColor(folderPath, ''); ov.remove(); renderTelegramFiles(); };
  colorsRow.appendChild(noneDot);
  const emojisRow = document.createElement('div');
  emojisRow.className = 'tg-style-emojis';
  TG_FOLDER_ICONS.forEach(em => {
    const s = document.createElement('span');
    s.className = 'tg-emoji-opt' + (em === currentIcon ? ' active' : '');
    s.innerHTML = tgLucide(em);
    s.onclick = async () => { await api.telegramSetFolderIcon(folderPath, em); ov.remove(); renderTelegramFiles(); };
    emojisRow.appendChild(s);
  });
  const sep3d = document.createElement('div');
  sep3d.className = 'tg-style-sep';
  sep3d.textContent = '3D';
  box.append(colorsRow, emojisRow, sep3d);
  const row3d = document.createElement('div');
  row3d.className = 'tg-style-emojis';
  TG_FOLDER_ICONS_3D.forEach(ic => {
    const val = 'img:' + ic;
    const s = document.createElement('span');
    s.className = 'tg-emoji-opt tg-emoji-3d' + (val === currentIcon ? ' active' : '');
    s.innerHTML = `<img src="../assets/icons-3d/${ic}.png" alt="${ic}" draggable="false">`;
    s.onclick = async () => { await api.telegramSetFolderIcon(folderPath, val); ov.remove(); renderTelegramFiles(); };
    row3d.appendChild(s);
  });
  box.appendChild(row3d);
  ov.appendChild(box);
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
}

// Picker de pasta de destino pra mover arquivos — cards com ícone/cor/contagem da pasta
async function showTgMovePicker(fileIds) {
  const [all, folderIcons, folderColors] = await Promise.all([
    api.telegramGetFiles(),
    api.telegramGetFolderIcons ? api.telegramGetFolderIcons() : {},
    api.telegramGetFolderColors ? api.telegramGetFolderColors() : {}
  ]);
  const folders = new Set();
  (all || []).forEach(f => { if (f.folder && !f.trashDate) folders.add(f.folder); });
  if (api.telegramGetFolders) (await api.telegramGetFolders()).forEach(cf => folders.add(cf));
  // Contagem de itens por pasta (inclui subpastas, ignora lixeira)
  const countUnder = (fp) => countFilesUnderFolder(all, fp);
  const rootCount = countUnder('');
  const list = [...folders].sort((a, b) => a.localeCompare(b));

  const ov = document.createElement('div');
  ov.className = 'tg-style-overlay';
  const box = document.createElement('div');
  box.className = 'tg-style-box tg-move-box';
  box.innerHTML = `
    <div class="tg-style-title">${tgLucide('folder-input', 'tg-lucide-btn')} Mover ${fileIds.length} arquivo(s)</div>
    <input type="text" class="tg-move-search" placeholder="${tgLucide('search', 'tg-lucide-btn')} Filtrar pastas..." />
    <div class="tg-move-grid"></div>`;
  const grid = box.querySelector('.tg-move-grid');
  const search = box.querySelector('.tg-move-search');

  const mkCard = (fp, name, iconHtml, sub) => {
    const card = document.createElement('button');
    card.className = 'tg-move-card' + (fp === '' ? ' tg-move-root' : '');
    card.dataset.fp = fp;
    card.innerHTML = `<div class="tg-move-ico">${iconHtml}</div><div class="tg-move-name" title="${name}"></div><div class="tg-move-sub"></div>`;
    card.querySelector('.tg-move-name').textContent = name;
    card.querySelector('.tg-move-sub').textContent = sub;
    const fc = folderColors[fp];
    if (fc) {
      if (fc.startsWith('linear-gradient')) {
        card.style.setProperty('--fc-grad', fc);
        const m = fc.match(/#[0-9a-fA-F]{3,8}/);
        card.style.setProperty('--fc-color', m ? m[0] : 'var(--accent, #4a9eff)');
      } else {
        card.style.setProperty('--fc-color', fc);
      }
    }
    card.onclick = async () => {
      ov.remove();
      card.disabled = true;
      card.querySelector('.tg-move-sub').textContent = '⏳ Movendo...';
      await api.telegramMoveFiles(fileIds, fp);
      tgSelected.clear();
      renderTelegramFiles();
    };
    grid.appendChild(card);
    return card;
  };

  const rootCard = mkCard('', 'Sem pasta', tgLucide('house'), `${rootCount} itens`);
  const cards = list.map(fp => mkCard(fp, fp.split('/').pop(), tgFolderIconHtml(folderIcons[fp]) || tgLucide('folder'), `${countUnder(fp)} itens · ${fp}`));
  const allCards = [rootCard, ...cards];

  if (!list.length) {
    const msg = document.createElement('div');
    msg.className = 'maintenance-message';
    msg.style.margin = '10px 0';
    msg.textContent = 'Nenhuma subpasta ainda — crie uma com o card "Nova pasta".';
    grid.appendChild(msg);
  }
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    allCards.forEach(c => {
      const fp = c.dataset.fp || '';
      c.style.display = (!q || fp.toLowerCase().includes(q) || 'sem pasta'.includes(q)) ? '' : 'none';
    });
  });

  ov.appendChild(box);
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
}

// Picker de destino do "Enviar cópia" — multi-seleção de chats que o bot conhece
// mode: 'files' (fileIds) | 'folder' (folderPath → envia .zip) | 'links' (ids de links salvos)
async function showTgSendPicker(fileIds, mode = 'files', folderPath = '') {
  const res = await api.telegramGetChats();
  const chats = (res && res.chats) || [];
  // Resolve url/titulo dos links — seleção mista (links + arquivos) funciona no modo 'files'
  let linkMap = null;
  if (mode === 'links' || mode === 'files') {
    const all = await api.telegramGetFiles();
    linkMap = new Map((all || []).filter(f => f.isLink).map(f => [f.id, f]));
  }
  const what = mode === 'folder' ? `pasta "${folderPath}" (.zip)`
    : mode === 'links' ? `${fileIds.length} link(s)` : `${fileIds.length} arquivo(s)`;
  const ov = document.createElement('div');
  ov.className = 'tg-style-overlay';
  const box = document.createElement('div');
  box.className = 'tg-style-box tg-send-picker';
  box.innerHTML = `<div class="tg-style-title">${tgLucide('send', 'tg-lucide-btn')} Enviar ${what} para:</div>`;
  if (!chats.length) {
    box.innerHTML += `<div class="maintenance-message" style="margin:8px 0">Nenhum destino conhecido ainda.<br/>Mande /start pro bot no privado ou /grupo Nome dentro do grupo.</div>`;
  }
  const selected = new Set(); // chatId ou 'mt:<peerKey>'
  const chatById = new Map(chats.map(c => [c.id, c]));
  const mkDestBtn = (key, ico, name, sub, parent = box) => {
    const b = document.createElement('button');
    b.className = 'tg-send-dest tg-send-multi';
    b.dataset.key = key;
    b.innerHTML = `<span class="tg-send-ico">${ico}</span><span class="tg-send-name-wrap"><span class="tg-send-name"></span>${sub ? `<span class="tg-send-sub">${sub}</span>` : ''}</span><span class="tg-send-check">☐</span>`;
    b.querySelector('.tg-send-name').textContent = name;
    b.onclick = () => {
      if (selected.has(key)) { selected.delete(key); b.classList.remove('on'); b.querySelector('.tg-send-check').textContent = '☐'; }
      else { selected.add(key); b.classList.add('on'); b.querySelector('.tg-send-check').textContent = '☑'; }
      confirmBtn.textContent = selected.size ? `Enviar para ${selected.size} destino(s)` : 'Enviar';
      confirmBtn.disabled = !selected.size;
    };
    parent.appendChild(b);
    return b;
  };
  chats.forEach(c => mkDestBtn(c.id, c.type === 'private' ? '👤' : '👥', c.title || c.id, null));

  // Busca de contatos via MTProto (Nuvem 2) — disponível p/ links e arquivos
  if (mode !== 'folder' && api.mtSearchContacts) {
    const sw = document.createElement('div');
    sw.className = 'tg-contact-search';
    sw.innerHTML = `<input type="text" placeholder="🔍 Buscar contato (requer Nuvem 2 conectada)..." />`;
    const host = document.createElement('div');
    box.appendChild(sw);
    box.appendChild(host);
    let timer = null;
    sw.querySelector('input').addEventListener('input', (e) => {
      const q = e.target.value.trim();
      clearTimeout(timer);
      timer = setTimeout(async () => {
        host.innerHTML = '';
        if (q.length < 2) return;
        try {
          const r = await api.mtSearchContacts(q);
          if (!r || !r.success) { host.innerHTML = `<div class="tg-send-sub" style="padding:4px">${(r && r.message) || 'Busca indisponível'}</div>`; return; }
          (r.contacts || []).forEach(ct => {
            mkDestBtn(`mt:${ct.key}`, '👤', ct.name, ct.username || ct.phone || 'contato', host);
          });
          if (!(r.contacts || []).length) host.innerHTML = `<div class="tg-send-sub" style="padding:4px">Nenhum contato encontrado</div>`;
        } catch (err) { host.innerHTML = `<div class="tg-send-sub" style="padding:4px">Erro na busca</div>`; }
      }, 350);
    });
  }

  const confirmBtn = document.createElement('button');
  confirmBtn.className = 'tg-send-confirm';
  confirmBtn.textContent = 'Enviar';
  confirmBtn.disabled = true;
  confirmBtn.onclick = async () => {
    const keys = [...selected];
    if (!keys.length) return;
    ov.remove();
    let ok = 0, fail = 0;
    for (const key of keys) {
      const isContact = String(key).startsWith('mt:');
      const peerKey = isContact ? String(key).slice(3) : null;
      const c = isContact ? null : chatById.get(key);
      try {
        if (mode === 'folder') {
          if (isContact) { fail++; continue; }
          const r = await api.telegramSendFolderZip(folderPath, key);
          if (r && r.success) ok++; else fail++;
        } else if (mode === 'links') {
          for (const id of fileIds) {
            const l = linkMap && linkMap.get(id);
            if (!l) { fail++; continue; }
            const r = isContact
              ? await api.mtSendText(peerKey, `🔗 ${l.fileName}\n${l.url}`)
              : await api.telegramSendLink({ url: l.url, title: l.fileName, chatId: key });
            if (r && r.success) ok++; else fail++;
          }
        } else {
          for (const id of fileIds) {
            const l = linkMap && linkMap.get(id);
            const r = isContact
              ? await api.mtSendEntry(peerKey, id)
              : l
                ? await api.telegramSendLink({ url: l.url, title: l.fileName, chatId: key })
                : await api.telegramSendCopy(id, key);
            if (r && r.success) ok++; else fail++;
          }
        }
      } catch (e) { fail++; }
    }
    const nDest = keys.length;
    alert(`${ok} envio(s) concluído(s)${fail ? `, ${fail} falha(s)` : ''} para ${nDest} destino(s)`);
  };
  box.appendChild(confirmBtn);
  ov.appendChild(box);
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
}

// ── Previewer de mídia da nuvem (galeria de imagens + playlist de áudio/vídeo) ──
// PDF.js lazy-load (só carrega quando um PDF é aberto)
let _pdfJsPromise = null;
function ensurePdfJs() {
  if (window.pdfjsLib) return Promise.resolve();
  if (!_pdfJsPromise) {
    _pdfJsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '../node_modules/pdfjs-dist/legacy/build/pdf.min.js';
      s.onload = () => {
        try {
          pdfjsLib.GlobalWorkerOptions.workerSrc = '../node_modules/pdfjs-dist/legacy/build/pdf.worker.min.js';
          resolve();
        } catch (e) { reject(e); }
      };
      s.onerror = () => reject(new Error('Falha ao carregar pdf.js'));
      document.head.appendChild(s);
    });
  }
  return _pdfJsPromise;
}

// Renderiza PDF em modo "leitor": páginas empilhadas, render lazy via IntersectionObserver
async function renderCloudPdf(container, filePath, fileName) {
  await ensurePdfJs();
  const fs = require('fs');
  const data = new Uint8Array(fs.readFileSync(filePath));
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  container.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'tg-pdf-wrap';
  const head = document.createElement('div');
  head.className = 'tg-pdf-head';
  const titleSpan = document.createElement('span');
  titleSpan.className = 'tg-pdf-title';
  titleSpan.textContent = `${fileName} — ${pdf.numPages} página(s)`;
  const zoomBox = document.createElement('span');
  zoomBox.className = 'tg-pdf-zoom';
  const state = { zoom: 1 };
  const mkZoomBtn = (label, title, fn) => {
    const b = document.createElement('button');
    b.className = 'tg-pdf-zbtn'; b.textContent = label; b.title = title;
    b.onclick = fn; return b;
  };
  const zoomLbl = document.createElement('span');
  zoomLbl.className = 'tg-pdf-zlbl';
  const applyZoom = (z) => {
    state.zoom = Math.min(4, Math.max(0.4, z));
    zoomLbl.textContent = Math.round(state.zoom * 100) + '%';
    // re-renderiza: volta todos os slots pro placeholder e re-observa
    pagesBox.querySelectorAll('.tg-pdf-slot').forEach(slot => {
      const p = parseInt(slot.dataset.page, 10);
      slot.innerHTML = '';
      const ph = document.createElement('div');
      ph.className = 'maintenance-message';
      ph.textContent = `Página ${p}...`;
      slot.appendChild(ph);
      io.observe(slot);
    });
  };
  zoomBox.append(
    mkZoomBtn('−', 'Reduzir', () => applyZoom(state.zoom - 0.2)),
    zoomLbl,
    mkZoomBtn('＋', 'Ampliar', () => applyZoom(state.zoom + 0.2)),
    mkZoomBtn('⤢', 'Ajustar à largura', () => applyZoom(1))
  );
  head.append(titleSpan, zoomBox);
  wrap.appendChild(head);
  const pagesBox = document.createElement('div');
  pagesBox.className = 'tg-pdf-pages';
  const io = new IntersectionObserver((entries) => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      io.unobserve(en.target);
      renderPdfPage(pdf, en.target, state.zoom).catch(() => en.target.remove());
    });
  }, { root: pagesBox, rootMargin: '400px' });
  for (let p = 1; p <= pdf.numPages; p++) {
    const slot = document.createElement('div');
    slot.className = 'tg-pdf-slot';
    slot.dataset.page = p;
    const ph = document.createElement('div');
    ph.className = 'maintenance-message';
    ph.textContent = `Página ${p}...`;
    slot.appendChild(ph);
    io.observe(slot);
    pagesBox.appendChild(slot);
  }
  wrap.appendChild(pagesBox);
  container.appendChild(wrap);
  zoomLbl.textContent = '100%';
  return () => { try { io.disconnect(); pdf.destroy(); } catch (e) {} };
}

async function renderPdfPage(pdf, slot, zoom = 1) {
  const num = parseInt(slot.dataset.page, 10);
  const page = await pdf.getPage(num);
  const base = page.getViewport({ scale: 1 });
  const boxWidth = slot.clientWidth || 600;
  const scale = Math.min(4, Math.max(0.4, (boxWidth / base.width) * zoom));
  const vp = page.getViewport({ scale });
  slot.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(vp.width);
  canvas.height = Math.floor(vp.height);
  canvas.className = 'tg-pdf-canvas';
  slot.appendChild(canvas);
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
}

// Matiz HSL estável a partir do nome do arquivo — cada faixa ganha sua cor
function tgHashHue(seed) {
  let h = 0;
  for (let i = 0; i < (seed || '').length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h % 360;
}

// Extrai a capa embutida (ID3 APIC) dos primeiros ~384KB do arquivo —
// MP3/M4A com arte de álbum mostram a capa no player em vez do ♪.
function tgFindBytes(b, pat, from = 0) {
  outer: for (let i = from; i + pat.length <= b.length; i++) {
    for (let j = 0; j < pat.length; j++) if (b[i + j] !== pat[j]) continue outer;
    return i;
  }
  return -1;
}
function tgParseApic(b) {
  const idx = tgFindBytes(b, [0x41, 0x50, 0x49, 0x43]); // 'APIC'
  if (idx < 0 || idx + 16 > b.length) return null;
  let p = idx + 10; // pula id(4) + tamanho(4) + flags(2)
  p++; // encoding byte
  const readZ = () => { let s = ''; while (p < b.length && b[p] !== 0) { s += String.fromCharCode(b[p++]); } p++; return s; };
  const mime = readZ();
  p++; // picture type
  readZ(); // description
  if (p >= b.length) return null;
  const type = /png/i.test(mime) ? 'image/png' : /webp/i.test(mime) ? 'image/webp' : 'image/jpeg';
  return URL.createObjectURL(new Blob([b.slice(p)], { type }));
}
async function tgFetchCoverArt(urlStr) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(urlStr, { headers: { Range: 'bytes=0-393215' }, signal: ctrl.signal });
    clearTimeout(timer);
    const len = +(res.headers.get('content-length') || 0);
    if (!res.ok || len > 1024 * 1024) { try { res.body && res.body.cancel(); } catch (e) {} return null; }
    const buf = await res.arrayBuffer();
    return tgParseApic(new Uint8Array(buf));
  } catch (e) { return null; }
}

async function showTelegramPreview(f, customList = null) {
  const ov = document.createElement('div');
  ov.className = 'tg-preview-overlay';
  const box = document.createElement('div');
  box.className = 'tg-preview-box tg-media-viewer';
  box.innerHTML = `
    <div class="tg-mv-top">
      <button class="tg-mv-nav" data-dir="-1" title="Anterior">‹</button>
      <div class="tg-preview-title tg-mv-title"></div>
      <button class="tg-mv-nav tg-mv-min hidden" data-min title="Minimizar player">🗕</button>
      <button class="tg-mv-nav" data-dir="1" title="Próximo">›</button>
    </div>
    <div class="tg-preview-body tg-mv-body"><div class="maintenance-message">Baixando da nuvem...</div></div>
    <div class="tg-mv-counter"></div>`;
  const close = () => {
    try {
      ['play', 'pause', 'previoustrack', 'nexttrack', 'seekbackward', 'seekforward']
        .forEach(a => navigator.mediaSession.setActionHandler(a, null));
      navigator.mediaSession.metadata = null;
    } catch (e) {}
    ov.remove();
    if (floatEl) { floatEl.remove(); floatEl = null; }
    document.removeEventListener('keydown', onKey);
  };

  // Teclas de mídia do SO/teclado (play/pause, ⏮ ⏭, ±10s) funcionam com o
  // app em foco em qualquer lugar — o preview vira a "mídia atual".
  function bindMediaSession(el, f2) {
    try {
      if (!navigator.mediaSession) return;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: (f2.fileName || '').replace(/\.[a-z0-9]+$/i, ''),
        artist: (f2.folder || '').split('/').filter(Boolean).pop() || 'TurboDown Cloud',
        album: 'Nuvem TurboDown'
      });
      navigator.mediaSession.setActionHandler('play', () => el.play());
      navigator.mediaSession.setActionHandler('pause', () => el.pause());
      navigator.mediaSession.setActionHandler('previoustrack', () => nav(-1));
      navigator.mediaSession.setActionHandler('nexttrack', () => nav(1));
      navigator.mediaSession.setActionHandler('seekbackward', (d) => {
        el.currentTime = Math.max(0, el.currentTime - (d && d.seekOffset || 10));
      });
      navigator.mediaSession.setActionHandler('seekforward', (d) => {
        el.currentTime = Math.min(el.duration || 0, el.currentTime + (d && d.seekOffset || 10));
      });
    } catch (e) {}
  }
  const onKey = (e) => {
    const m = ov.querySelector('video, audio');
    const onControl = e.target instanceof Element && !!e.target.closest('input, select, textarea, button');
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') nav(-1);
    else if (e.key === 'ArrowRight') nav(1);
    else if (m && !onControl) {
      if (e.key === ' ') { e.preventDefault(); m.paused ? m.play() : m.pause(); }
      else if (e.key === ',') m.currentTime = Math.max(0, m.currentTime - 5);
      else if (e.key === '.') m.currentTime = Math.min(m.duration || m.currentTime + 5, m.currentTime + 5);
      else if (e.key === 'ArrowUp') { e.preventDefault(); m.volume = Math.min(1, (m.volume || 0) + .05); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); m.volume = Math.max(0, (m.volume || 0) - .05); }
    }
  };
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', onKey);
  ov.appendChild(box);
  document.body.appendChild(ov);

  const titleEl = box.querySelector('.tg-mv-title');
  const body = box.querySelector('.tg-mv-body');
  const counterEl = box.querySelector('.tg-mv-counter');
  const navBtns = [...box.querySelectorAll('.tg-mv-nav')];
  const minBtn = box.querySelector('.tg-mv-min');

  // ── Minimizar → mini-player flutuante (áudio/vídeo continuam tocando) ──
  let mediaEl = null, minimized = false, floatEl = null, floatSlot = null;
  function buildFloat() {
    floatEl = document.createElement('div');
    floatEl.className = 'tg-mv-float hidden';
    floatEl.innerHTML = `
      <div class="tg-mv-float-bar">
        <span class="tg-mv-float-title" title="Restaurar"></span>
        <button type="button" class="tg-mv-float-btn" data-f="restore" title="Restaurar player">⤢</button>
        <button type="button" class="tg-mv-float-btn" data-f="close" title="Fechar">✕</button>
      </div>
      <div class="tg-mv-float-slot"></div>`;
    floatEl.querySelector('[data-f="restore"]').addEventListener('click', restorePreview);
    floatEl.querySelector('[data-f="close"]').addEventListener('click', () => { if (floatEl) { floatEl.remove(); floatEl = null; } close(); });
    floatEl.querySelector('.tg-mv-float-title').addEventListener('click', restorePreview);
    document.body.appendChild(floatEl);
    floatSlot = floatEl.querySelector('.tg-mv-float-slot');
  }
  function restorePreview() {
    if (!minimized || !floatEl) return;
    minimized = false;
    if (mediaEl) body.appendChild(mediaEl);
    ov.classList.remove('tg-preview-hidden');
    floatEl.classList.add('hidden');
  }
  function minimizePreview() {
    if (!mediaEl || minimized) return;
    if (!floatEl) buildFloat();
    minimized = true;
    floatEl.querySelector('.tg-mv-float-title').textContent = titleEl.textContent || '';
    floatSlot.appendChild(mediaEl);
    floatEl.classList.remove('hidden');
    ov.classList.add('tg-preview-hidden');
  }
  minBtn.addEventListener('click', minimizePreview);

  // ── Countdown 3-2-1 antes do 1º play (depois toca direto, inclusive na troca de faixa) ──
  let countdownDone = false;
  function startPlayback(playFn) {
    if (countdownDone) { playFn(); return; }
    countdownDone = true;
    const cd = document.createElement('div');
    cd.className = 'tg-mv-countdown';
    box.appendChild(cd);
    let n = 3;
    const tick = () => {
      if (!cd.isConnected) { playFn(); return; }
      if (n <= 0) { cd.remove(); playFn(); return; }
      cd.textContent = n;
      cd.classList.remove('pop'); void cd.offsetWidth; cd.classList.add('pop');
      n--;
      setTimeout(tick, 800);
    };
    cd.addEventListener('click', () => { if (cd.isConnected) { cd.remove(); playFn(); } });
    tick();
  }

  // Lista de "irmãos" do mesmo tipo na mesma pasta (vira galeria/playlist)
  let siblings = [];
  let idx = -1;
  let kind = null;
  try {
    const all = await api.telegramGetFiles();
    kind = previewKindOf(f.fileName);
    if (customList && customList.length) {
      // Playlist explícita (ex.: vários arquivos selecionados p/ assistir juntos)
      siblings = customList.filter(x => previewKindOf(x.fileName) === kind);
      idx = siblings.findIndex(x => x.id === f.id);
    } else if (kind) {
      siblings = all
        .filter(x => !x.trashDate && (x.folder || '') === (f.folder || '') && previewKindOf(x.fileName) === kind)
        .sort((a, b) => (a.fileName || '').localeCompare(b.fileName || ''));
      idx = siblings.findIndex(x => x.id === f.id);
    }
  } catch (e) { /* sem lista — preview simples */ }

  const updateNav = () => {
    const multi = siblings.length > 1;
    navBtns.forEach(b => b.classList.toggle('hidden', !multi));
    counterEl.textContent = multi ? `${idx + 1} / ${siblings.length}` : '';
  };
  const nav = (dir) => {
    if (siblings.length < 2) return;
    idx = (idx + dir + siblings.length) % siblings.length;
    load(siblings[idx]);
  };
  navBtns.forEach(b => b.addEventListener('click', () => nav(parseInt(b.dataset.dir, 10))));

  async function load(f2) {
    titleEl.textContent = f2.fileName;
    if (minimized && floatEl) floatEl.querySelector('.tg-mv-float-title').textContent = f2.fileName;
    body.innerHTML = '<div class="maintenance-message">Baixando da nuvem...</div>';
    box.style.setProperty('--mv-hue', tgHashHue(f2.fileName));
    const msgEl = body.firstElementChild;
    // Vídeo/áudio: tenta reproduzir direto da nuvem (stream local c/ Range)
    const kind0 = previewKindOf(f2.fileName);
    let streamUrl = null;
    if ((kind0 === 'vid' || kind0 === 'aud') && api.telegramStreamUrl) {
      try {
        const sr = await api.telegramStreamUrl(f2.id);
        if (sr && sr.success && sr.url) streamUrl = sr.url;
      } catch (e) {}
    }
    let res = null, mediaUrl = streamUrl, ext = '';
    if (!streamUrl) {
      const onProg = (d) => {
        if (d && d.preview && d.fileName === f2.fileName && msgEl && d.percent > 0 && !d.finished) {
          msgEl.textContent = `Baixando da nuvem... ${d.percent}%`;
        }
      };
      api.on?.('telegram-download-progress', onProg);
      res = await api.telegramPreviewFile(f2.id);
      api.off?.('telegram-download-progress', onProg);
    }
    body.replaceChildren();
    mediaEl?.remove();
    mediaEl = null;
    if (!streamUrl && (!res || !res.success)) {
      body.innerHTML = `<div class="maintenance-message">${(res && res.message) || 'Não foi possível pré-visualizar.'}</div>`;
      const b = document.createElement('button');
      b.className = 'btn-primary tg-act-btn'; b.innerHTML = tgLucide('download', 'tg-lucide-btn') + ' Baixar';
      b.onclick = async () => { b.disabled = true; await api.telegramDownloadFile(f2.id); b.disabled = false; };
      body.appendChild(b);
      updateNav();
      return;
    }
    if (res && res.path) mediaUrl = tgFileUrl(res.path);
    if (res && res.ext) ext = res.ext;
    const k = kind0 || previewKindOf(f2.fileName) ||
      (['.mp3', '.m4a', '.ogg', '.opus', '.wav', '.flac', '.aac'].includes(ext.toLowerCase()) ? 'aud' :
       ['.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v'].includes(ext.toLowerCase()) ? 'vid' :
       ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.svg', '.avif'].includes(ext.toLowerCase()) ? 'img' : null);
    const url = mediaUrl;
    const mount = minimized ? floatSlot : body;
    minBtn.classList.toggle('hidden', !(k === 'aud' || k === 'vid'));
    if (k === 'aud') {
      // Player de música customizado: gradiente por faixa, equalizador
      // animado, seek bar e controles prev/play/next.
      const wrap = document.createElement('div');
      wrap.className = 'tg-mv-audio-wrap';
      const base = (f2.fileName || 'Faixa').replace(/\.[a-z0-9]+$/i, '');
      const artist = (f2.folder || '').split('/').filter(Boolean).pop() || '';
      wrap.innerHTML = `
        <div class="tg-mv-audio-hero">
          <div class="tg-mv-audio-disc"><img class="tg-mv-audio-cover" alt=""><span class="tg-mv-audio-note">♪</span></div>
          <div class="tg-mv-audio-meta">
            <div class="tg-mv-audio-name" title="${base.replace(/"/g, '&quot;')}">${base}</div>
            <div class="tg-mv-audio-artist">${artist || 'TurboDown Cloud'}</div>
            <div class="tg-mv-audio-eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
          </div>
        </div>
        <div class="tg-mv-audio-progress">
          <span class="tg-mv-audio-cur">0:00</span>
          <input type="range" class="tg-mv-audio-seek" min="0" max="1000" value="0" step="1">
          <span class="tg-mv-audio-dur">0:00</span>
        </div>
        <div class="tg-mv-audio-controls">
          <button type="button" class="tg-mv-audio-btn" data-a="prev" title="Anterior">⏮</button>
          <button type="button" class="tg-mv-audio-btn tg-mv-audio-play" data-a="play" title="Tocar/Pausar">▶</button>
          <button type="button" class="tg-mv-audio-btn" data-a="next" title="Próxima">⏭</button>
          <button type="button" class="tg-mv-audio-btn tg-mv-audio-min" data-a="min" title="Minimizar">🗕</button>
          <span class="tg-mv-audio-vol">
            <button type="button" class="tg-mv-audio-btn tg-mv-audio-mute" data-a="mute" title="Mudo">🔊</button>
            <input type="range" class="tg-mv-audio-volr" min="0" max="100" value="100" step="1">
          </span>
        </div>
        <audio src="" preload="auto" playsinline></audio>`;
      const audio = wrap.querySelector('audio');
      audio.src = url;
      const seek = wrap.querySelector('.tg-mv-audio-seek');
      const curEl = wrap.querySelector('.tg-mv-audio-cur');
      const durEl = wrap.querySelector('.tg-mv-audio-dur');
      const playBtn = wrap.querySelector('[data-a="play"]');
      const fmtT = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
      const syncPlay = () => {
        const playing = !audio.paused && !audio.ended;
        wrap.classList.toggle('playing', playing);
        playBtn.textContent = playing ? '⏸' : '▶';
        playBtn.title = playing ? 'Pausar' : 'Tocar';
      };
      audio.addEventListener('play', syncPlay);
      audio.addEventListener('pause', syncPlay);
      audio.addEventListener('ended', syncPlay);
      audio.addEventListener('loadedmetadata', () => { durEl.textContent = fmtT(audio.duration); });
      audio.addEventListener('timeupdate', () => {
        if (audio.duration) {
          const pct = Math.round((audio.currentTime / audio.duration) * 1000);
          seek.value = pct;
          seek.style.setProperty('--fill', `${(pct / 10).toFixed(1)}%`);
          curEl.textContent = fmtT(audio.currentTime);
        }
      });
      seek.addEventListener('input', () => {
        seek.style.setProperty('--fill', `${(seek.value / 10).toFixed(1)}%`);
        if (audio.duration) audio.currentTime = (seek.value / 1000) * audio.duration;
      });
      playBtn.addEventListener('click', () => { audio.paused ? audio.play() : audio.pause(); });
      wrap.querySelector('[data-a="prev"]').addEventListener('click', () => nav(-1));
      wrap.querySelector('[data-a="next"]').addEventListener('click', () => nav(1));
      wrap.querySelector('[data-a="min"]').addEventListener('click', minimizePreview);
      const volR = wrap.querySelector('.tg-mv-audio-volr');
      const muteBtn = wrap.querySelector('[data-a="mute"]');
      volR.addEventListener('input', () => {
        audio.volume = volR.value / 100;
        audio.muted = volR.value === 0;
        muteBtn.textContent = audio.muted ? '🔇' : '🔊';
      });
      muteBtn.addEventListener('click', () => {
        audio.muted = !audio.muted;
        muteBtn.textContent = audio.muted ? '🔇' : '🔊';
        volR.value = audio.muted ? 0 : Math.round(audio.volume * 100);
      });
      audio.addEventListener('ended', () => nav(1));
      tgWireResume(audio, f2.id);
      mount.appendChild(wrap);
      mediaEl = wrap;
      bindMediaSession(audio, f2);
      // Capa embutida no arquivo (ID3) — se achar, o disco mostra a arte
      const coverImg = wrap.querySelector('.tg-mv-audio-cover');
      tgFetchCoverArt(url).then(async (u) => {
        if (!u || !coverImg.isConnected) return;
        coverImg.src = u;
        coverImg.classList.add('show');
        wrap.classList.add('has-cover');
        // Salva miniatura 96px pro grid da nuvem
        try {
          const bmp = await createImageBitmap(await (await fetch(u)).blob());
          const c = document.createElement('canvas');
          c.width = 96; c.height = 96;
          c.getContext('2d').drawImage(bmp, 0, 0, 96, 96);
          tgSaveCover(f2.id, c.toDataURL('image/jpeg', .65));
        } catch (e) {}
      });
      startPlayback(() => audio.play().catch(() => {}));
    } else if (k === 'vid') {
      // Player de vídeo customizado: controles glass que aparecem/somem,
      // play central, seek, volume e fullscreen — mesma identidade do áudio.
      const wrap = document.createElement('div');
      wrap.className = 'tg-mv-video-wrap';
      const v = document.createElement('video');
      v.src = url; v.className = 'tg-mv-video'; v.playsInline = true;
      v.preload = 'auto';
      v.addEventListener('ended', () => nav(1));
      tgWireResume(v, f2.id);
      wrap.appendChild(v);
      // Legendas: procura .srt/.vtt/.ass irmão na mesma pasta e injeta <track>
      (async () => {
        try {
          const stem = (f2.fileName || '').replace(/\.[a-z0-9]+$/i, '').toLowerCase();
          const sub = (tgLastFiles || []).find(x => !x.trashDate && (x.folder || '') === (f2.folder || '')
            && /\.(srt|vtt|ass)$/i.test(x.fileName || '')
            && (x.fileName || '').replace(/\.[a-z0-9]+$/i, '').toLowerCase() === stem);
          if (!sub) return;
          const sr = await api.telegramStreamUrl(sub.id);
          if (!sr?.success || !sr.url) return;
          const txt = await (await fetch(sr.url)).text();
          const vtt = /\.srt$/i.test(sub.fileName || '') ? tgSrtToVtt(txt) : txt;
          const track = document.createElement('track');
          track.kind = 'subtitles'; track.label = 'Legendas'; track.srclang = 'pt'; track.default = true;
          track.src = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
          v.appendChild(track);
        } catch (e) {}
      })();
      // Pôster: captura o 1º frame como fundo enquanto bufferiza
      let posterDone = false;
      v.addEventListener('loadeddata', () => { try { if (v.currentTime < 1) v.currentTime = 1; } catch (e) {} });
      v.addEventListener('seeked', () => {
        if (posterDone) return;
        try {
          const c = document.createElement('canvas');
          c.width = 320;
          c.height = Math.max(1, Math.round(320 * (v.videoHeight || 180) / (v.videoWidth || 320)));
          c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
          const u2 = c.toDataURL('image/jpeg', .7);
          v.poster = u2;
          wrap.style.backgroundImage = `url(${u2})`;
          wrap.style.backgroundSize = 'cover';
          wrap.style.backgroundPosition = 'center';
          posterDone = true;
        } catch (e) {}
      });
      wrap.insertAdjacentHTML('beforeend', `
        <button type="button" class="tg-mv-vplay" title="Tocar/Pausar"><span>▶</span></button>
        <div class="tg-mv-vbar">
          <button type="button" class="tg-mv-vbtn" data-v="prev" title="Anterior">⏮</button>
          <button type="button" class="tg-mv-vbtn tg-mv-vplaybtn" data-v="toggle" title="Tocar/Pausar">⏸</button>
          <button type="button" class="tg-mv-vbtn" data-v="next" title="Próxima">⏭</button>
          <span class="tg-mv-vtime"><b class="tg-mv-vcur">0:00</b><i>/</i><span class="tg-mv-vdur">0:00</span></span>
          <input type="range" class="tg-mv-vseek" min="0" max="1000" value="0" step="1">
          <div class="tg-mv-vvol">
            <button type="button" class="tg-mv-vbtn tg-mv-vmute" data-v="mute" title="Mudo">🔊</button>
            <input type="range" class="tg-mv-vvolr" min="0" max="100" value="100" step="1">
          </div>
          <button type="button" class="tg-mv-vbtn" data-v="full" title="Tela cheia">⛶</button>
        </div>`);
      const bar = wrap.querySelector('.tg-mv-vbar');
      const bigPlay = wrap.querySelector('.tg-mv-vplay');
      const bigPlaySpan = bigPlay.querySelector('span');
      const playBtn = wrap.querySelector('[data-v="toggle"]');
      const seek = wrap.querySelector('.tg-mv-vseek');
      const curEl = wrap.querySelector('.tg-mv-vcur');
      const durEl = wrap.querySelector('.tg-mv-vdur');
      const volR = wrap.querySelector('.tg-mv-vvolr');
      const muteBtn = wrap.querySelector('[data-v="mute"]');
      const fmtT = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
      const syncUI = () => {
        const playing = !v.paused && !v.ended;
        const ic = playing ? '⏸' : '▶';
        playBtn.textContent = ic;
        bigPlaySpan.textContent = ic;
        bigPlay.classList.toggle('hidden', playing);
        wrap.classList.toggle('playing', playing);
      };
      v.addEventListener('play', syncUI);
      v.addEventListener('pause', syncUI);
      v.addEventListener('ended', syncUI);
      v.addEventListener('loadedmetadata', () => { durEl.textContent = fmtT(v.duration); });
      v.addEventListener('timeupdate', () => {
        if (v.duration) {
          const pct = Math.round((v.currentTime / v.duration) * 1000);
          if (document.activeElement !== seek) { seek.value = pct; seek.style.setProperty('--fill', `${(pct / 10).toFixed(1)}%`); }
          curEl.textContent = fmtT(v.currentTime);
        }
      });
      seek.addEventListener('input', () => {
        seek.style.setProperty('--fill', `${(seek.value / 10).toFixed(1)}%`);
        if (v.duration) v.currentTime = (seek.value / 1000) * v.duration;
      });
      const toggle = () => { v.paused ? v.play() : v.pause(); };
      playBtn.addEventListener('click', toggle);
      bigPlay.addEventListener('click', toggle);
      v.addEventListener('click', toggle);
      v.addEventListener('dblclick', () => {
        if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => {});
      });
      wrap.querySelector('[data-v="prev"]').addEventListener('click', () => nav(-1));
      wrap.querySelector('[data-v="next"]').addEventListener('click', () => nav(1));
      wrap.querySelector('[data-v="full"]').addEventListener('click', () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => {});
      });
      // auto-hide da barra durante reprodução
      let hideTimer = 0;
      const poke = () => {
        wrap.classList.add('ui-on');
        clearTimeout(hideTimer);
        if (!v.paused) hideTimer = setTimeout(() => wrap.classList.remove('ui-on'), 2600);
      };
      ['mousemove', 'mousedown', 'play', 'pause'].forEach(ev => wrap.addEventListener(ev, poke));
      volR.addEventListener('input', () => {
        v.volume = volR.value / 100;
        v.muted = volR.value === 0;
        muteBtn.textContent = v.muted || v.volume === 0 ? '🔇' : '🔊';
      });
      muteBtn.addEventListener('click', () => {
        v.muted = !v.muted;
        muteBtn.textContent = v.muted ? '🔇' : '🔊';
        volR.value = v.muted ? 0 : Math.round(v.volume * 100);
      });
      v.addEventListener('volumechange', () => {
        muteBtn.textContent = v.muted || v.volume === 0 ? '🔇' : '🔊';
      });
      mount.appendChild(wrap);
      mediaEl = wrap;
      bindMediaSession(v, f2);
      syncUI();
      startPlayback(() => v.play().catch(() => {}));
    } else if (k === 'img') {
      const img = document.createElement('img');
      img.src = url; img.className = 'tg-mv-img'; img.alt = f2.fileName;
      img.addEventListener('click', () => img.classList.toggle('zoom'));
      body.appendChild(img);
    } else if (k === 'pdf') {
      body.innerHTML = '<div class="maintenance-message">Abrindo PDF...</div>';
      try {
        await renderCloudPdf(body, res.path, f2.fileName);
      } catch (e) {
        body.innerHTML = `<div class="maintenance-message">Erro ao abrir PDF: ${(e && e.message) || e}</div>`;
        const b = document.createElement('button');
        b.className = 'btn-primary tg-act-btn'; b.innerHTML = tgLucide('download', 'tg-lucide-btn') + ' Baixar';
        b.onclick = async () => { b.disabled = true; const r = await api.telegramDownloadFile(f2.id); b.disabled = false; if (r && r.success) alert(`Salvo em: ${r.path}`); };
        body.appendChild(b);
      }
    } else {
      body.innerHTML = '<div class="maintenance-message">Pré-visualização não disponível para este tipo.</div>';
      const b = document.createElement('button');
      b.className = 'btn-primary tg-act-btn'; b.innerHTML = tgLucide('download', 'tg-lucide-btn') + ' Baixar';
      b.onclick = async () => { b.disabled = true; const r = await api.telegramDownloadFile(f2.id); b.disabled = false; if (r && r.success) alert(`Salvo em: ${r.path}`); };
      body.appendChild(b);
    }
    updateNav();
  }

  updateNav();
  await load(f);
}

// Paginação da lista (índice ilimitado — renderiza em lotes)
let tgShown = 200;
// Direção da ordenação: 1 = padrão do select, -1 = invertida (⇅)
let tgSortDir = +(localStorage.getItem('td-tg-sortdir') || 1);
// Miniaturas de capa dos áudios, salvas localmente por id do arquivo
function tgCoversMap() { try { return JSON.parse(localStorage.getItem('td-cloud-covers') || '{}'); } catch (e) { return {}; } }
function tgSaveCover(fileId, dataUrl) {
  try {
    const m = tgCoversMap();
    m[fileId] = dataUrl;
    const keys = Object.keys(m);
    if (keys.length > 150) { for (let i = 0; i < keys.length - 150; i++) delete m[keys[i]]; }
    localStorage.setItem('td-cloud-covers', JSON.stringify(m));
  } catch (e) {}
}
function tgSrtToVtt(s) {
  return 'WEBVTT\n\n' + String(s || '')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
    .replace(/(\d{1,2}:\d{2}),(\d{3})/g, '$1:$2.$3');
}
// Retoma posição salva por arquivo (localStorage)
function tgWireResume(el, fileId) {
  const key = 'td-cloud-pos-' + fileId;
  let last = 0;
  el.addEventListener('loadedmetadata', () => {
    const p = +(localStorage.getItem(key) || 0);
    if (p > 5 && (!el.duration || p < el.duration - 15)) el.currentTime = p;
  });
  el.addEventListener('timeupdate', () => {
    const now = Date.now();
    if (now - last > 5000) { last = now; try { localStorage.setItem(key, String(el.currentTime | 0)); } catch (e) {} }
  });
  el.addEventListener('ended', () => { try { localStorage.removeItem(key); } catch (e) {} });
}

async function renderTelegramFiles() {
  if (!telegramFilesList) return;
  try {
    const allFiles = await api.telegramGetFiles();
    const foldersBar = document.getElementById('tg-folders-bar');
    const q = (document.getElementById('tg-search')?.value || '').trim().toLowerCase();
    const folderIcons = api.telegramGetFolderIcons ? await api.telegramGetFolderIcons() : {};
    const folderColors = api.telegramGetFolderColors ? await api.telegramGetFolderColors() : {};
    const favs = api.telegramGetFavorites ? await api.telegramGetFavorites() : { folders: [], files: [] };
    const allFolderStrings = new Set();
    allFiles.forEach(f => { if (f.folder) allFolderStrings.add(f.folder); });
    if (api.telegramGetFolders) (await api.telegramGetFolders()).forEach(cf => allFolderStrings.add(cf));

    const prefix = tgFolderPath ? tgFolderPath + '/' : '';
    const children = new Set();
    allFolderStrings.forEach(fo => {
      if (tgFolderPath === '') children.add(fo.split('/')[0]);
      else if (fo.startsWith(prefix)) {
        const seg = fo.slice(prefix.length).split('/')[0];
        if (seg) children.add(prefix + seg);
      }
    });

    if (foldersBar) {
      foldersBar.replaceChildren();
      const countUnder = (fp) => allFiles.filter(f => fileBelongsToFolder(f.folder, fp)).length;
      const mkCard = (icon, name, sub, pathVal, title, actions, droppable) => {
        const card = document.createElement('div');
        card.className = 'tg-folder-card' + (tgFolderPath === pathVal ? ' active' : '');
        card.dataset.folderPath = pathVal;
        card.innerHTML = `<div class="tg-fc-icon">${icon}</div><div class="tg-fc-name" title="${title || name}">${name}</div><div class="tg-fc-sub">${sub}</div>`;
        card.title = title || name;
        if (pathVal && folderColors[pathVal]) {
          const fc = folderColors[pathVal];
          if (fc.startsWith('linear-gradient')) {
            card.style.setProperty('--fc-grad', fc);
            const m = fc.match(/#[0-9a-fA-F]{3,8}/);
            card.style.setProperty('--fc-color', m ? m[0] : 'var(--accent, #4a9eff)');
          } else {
            card.style.setProperty('--fc-color', fc);
          }
        }
        card.addEventListener('click', (e) => {
          if (e.target.closest('.tg-folder-zip')) return;
          tgFolderPath = pathVal;
          setTgView('drive');
        });
        card.draggable = !!pathVal;
        card.addEventListener('dragstart', (e) => {
          if (pathVal) e.dataTransfer.setData('application/x-tg-folder', pathVal);
        });
        if (droppable && pathVal) {
          card.addEventListener('dragover', (e) => { e.preventDefault(); card.classList.add('tg-drop-target'); });
          card.addEventListener('dragleave', () => card.classList.remove('tg-drop-target'));
          card.addEventListener('drop', async (e) => {
            e.preventDefault(); e.stopPropagation();
            card.classList.remove('tg-drop-target');
            // Arquivos do PC arrastados direto pro card → sobem pra essa pasta
            if (e.dataTransfer.files && e.dataTransfer.files.length) {
              const paths = [...e.dataTransfer.files].map(f => { try { return webUtils.getPathForFile(f); } catch (_) { return ''; } }).filter(Boolean);
              if (paths.length) {
                await api.telegramUploadDropped([{ name: '', files: paths.map(p => ({ path: p, rel: '' })) }], pathVal);
                renderTelegramFiles();
              }
              return;
            }
            const fid = e.dataTransfer.getData('application/x-tg-file');
            const fdrop = e.dataTransfer.getData('application/x-tg-folder');
            if (fid) { await api.telegramMoveFile(fid, pathVal); renderTelegramFiles(); }
            else if (fdrop && fdrop !== pathVal && !pathVal.startsWith(fdrop + '/')) {
              const r = await api.telegramMoveFolder(fdrop, pathVal);
              if (r && r.success) renderTelegramFiles();
              else if (r && r.message) alert(r.message);
            }
          });
        }
        if (actions) card.appendChild(actions);
        return card;
      };
      const svgIcon = (id) => `<svg class="icon" aria-hidden="true"><use href="#${id}"/></svg>`;
      foldersBar.appendChild(mkCard(tgLucide('house'), 'Início', `${allFiles.filter(f => !f.trashDate).length} itens`, '', 'Raiz da nuvem', null, false));
      const folderStats = (fp) => {
        const fs2 = allFiles.filter(f => { const fo = f.folder || ''; return (fo === fp || fo.startsWith(fp + '/')) && !f.trashDate; });
        return {
          count: fs2.length,
          size: fs2.reduce((a, f) => a + (f.size || 0), 0),
          recent: fs2.reduce((a, f) => Math.max(a, f.date || 0), 0)
        };
      };
      const fSort = document.getElementById('tg-folders-sort')?.value || tgFolderSort;
      tgFolderSort = fSort;
      const pins = tgGetPins();
      [...children].sort((a, b) => {
        const pa = pins.includes(a), pb = pins.includes(b);
        if (pa !== pb) return pa ? -1 : 1;
        if (fSort === 'size') return folderStats(b).size - folderStats(a).size;
        if (fSort === 'count') return folderStats(b).count - folderStats(a).count;
        if (fSort === 'recent') return folderStats(b).recent - folderStats(a).recent;
        return a.localeCompare(b);
      }).forEach(cp => {
        const seg = cp.split('/').pop();
        const icon = tgFolderIconHtml(folderIcons[cp]);
        const acts = document.createElement('div');
        acts.className = 'tg-fc-actions';
        const mkAct = (icon, ttl, fn, active) => { const s = document.createElement('span'); s.className = 'tg-folder-zip' + (active ? ' tg-act-on' : ''); s.innerHTML = tgLucide(icon, 'tg-lucide-btn'); s.title = ttl; s.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return s; };
        acts.append(
          mkAct('download', 'Baixar pasta como .zip', async () => { const r = await api.telegramDownloadFolder(cp); if (r && r.success) alert(`Pasta salva em:\n${r.path}`); else if (!(r && r.canceled)) alert(r && r.message || 'Falha'); }),
          mkAct('package', 'Enviar pasta como .zip pra um destino', () => showTgSendPicker([], 'folder', cp)),
          mkAct('pencil', 'Renomear', async () => { const nn = await tdPrompt('Novo nome:', seg); if (nn && nn.trim()) { await api.telegramRenameFolder(cp, cp.slice(0, cp.length - seg.length) + nn.trim()); renderTelegramFiles(); } }),
          mkAct('palette', 'Estilo (cor/ícone)', () => showFolderStylePicker(cp, icon)),
          mkAct('star', 'Favoritar', async () => { await api.telegramToggleFavorite('folder', cp); renderTelegramFiles(); }, favs.folders.includes(cp)),
          mkAct('pin', pins.includes(cp) ? 'Desafixar do topo' : 'Fixar no topo', async () => {
            const p2 = tgGetPins();
            const i = p2.indexOf(cp);
            if (i >= 0) p2.splice(i, 1); else p2.push(cp);
            tgSetPins(p2); renderTelegramFiles();
          }, pins.includes(cp)),
          mkAct('trash-2', 'Excluir pasta', async () => { if (confirm(`Excluir "${cp}" e todos os arquivos?`)) { await api.telegramDeleteFolder(cp); if (tgFolderPath.startsWith(cp)) tgFolderPath = ''; renderTelegramFiles(); } })
        );
        foldersBar.appendChild(mkCard(icon, (pins.includes(cp) ? tgLucide('pin', 'tg-pin-ico') + ' ' : '') + seg, `${countUnder(cp)} itens`, cp, `Pasta: ${cp}`, acts, true));
      });
      const trashCount = allFiles.filter(f => f.trashDate).length;
      // Favoritos
      const favCount = favs.folders.length + favs.files.length;
      const favCard = document.createElement('div');
      favCard.className = 'tg-folder-card' + (tgView === 'starred' ? ' active' : '');
      favCard.innerHTML = `<div class="tg-fc-icon">${tgLucide('star')}</div><div class="tg-fc-name">Favoritos</div><div class="tg-fc-sub">${favCount} itens</div>`;
      favCard.addEventListener('click', () => setTgView(tgView === 'starred' ? 'drive' : 'starred'));
      foldersBar.appendChild(favCard);
      const trashCard = document.createElement('div');
      trashCard.className = 'tg-folder-card' + (tgView === 'trash' ? ' active' : '');
      trashCard.innerHTML = `<div class="tg-fc-icon">${tgLucide('trash-2')}</div><div class="tg-fc-name">Lixeira</div><div class="tg-fc-sub">${trashCount} itens</div>`;
      trashCard.addEventListener('click', () => setTgView(tgView === 'trash' ? 'drive' : 'trash'));
      foldersBar.appendChild(trashCard);
      const addCard = document.createElement('div');
      addCard.className = 'tg-folder-card tg-folder-new';
      addCard.innerHTML = `<div class="tg-fc-icon tg-fc-new-ico">${tgLucide('folder-plus')}</div><div class="tg-fc-name">Nova pasta</div><div class="tg-fc-sub">criar</div>`;
      addCard.addEventListener('click', async () => {
        const name = await tdPrompt('Nome da nova pasta:' + (tgFolderPath ? ` (em ${tgFolderPath})` : ''));
        if (!name || !name.trim()) return;
        const full = tgFolderPath ? `${tgFolderPath}/${name.trim()}` : name.trim();
        const res = await api.telegramCreateFolder(full);
        if (res && res.success) renderTelegramFiles();
        else alert(res && res.message || 'Falha ao criar pasta');
      });
      foldersBar.appendChild(addCard);
    }

    const bc = document.getElementById('tg-breadcrumb');
    if (bc) {
      bc.replaceChildren();
      const segs = tgFolderPath ? tgFolderPath.split('/') : [];
      const mkSeg = (label, pathVal) => {
        const s = document.createElement('span');
        s.className = 'tg-bc-seg' + (pathVal === tgFolderPath ? ' active' : '');
        s.textContent = label;
        s.onclick = () => { tgFolderPath = pathVal; setTgView('drive'); };
        return s;
      };
      bc.appendChild(mkSeg('🏠 Nuvem', ''));
      let acc = '';
      segs.forEach(sg => { acc = acc ? acc + '/' + sg : sg; bc.appendChild(document.createTextNode(' › ')); bc.appendChild(mkSeg(sg, acc)); });
    }

    let files;
    if (tgView === 'trash') {
      files = allFiles.filter(f => f.trashDate);
    } else if (tgView === 'starred') {
      const favFileIds = new Set(favs.files);
      const favFolders = favs.folders;
      files = allFiles.filter(f => {
        if (f.trashDate) return false;
        if (favFileIds.has(f.id)) return true;
        const fo = f.folder || '';
        return favFolders.some(fp => fo === fp || fo.startsWith(fp + '/'));
      });
    } else if (tgView === 'recent') {
      files = allFiles.filter(f => !f.trashDate);
    } else if (tgView === 'archived') {
      // Arquivados: arquivos com +30 dias que não são favoritos
      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const favFileIds = new Set(favs.files);
      files = allFiles.filter(f => !f.trashDate && f.date && f.date < cutoff && !favFileIds.has(f.id));
    } else if (tgView === 'backups') {
      files = allFiles.filter(f => !f.trashDate && f.source === 'watch');
    } else if (q) {
      files = allFiles.filter(f => !f.trashDate && ((f.fileName || '').toLowerCase().includes(q) || (f.title || '').toLowerCase().includes(q) || (f.chatTitle || '').toLowerCase().includes(q)));
    } else {
      files = allFiles.filter(f => !f.trashDate && (f.folder || '') === tgFolderPath);
    }
    // Filtro por tipo
    if (tgTypeFilter && tgView !== 'trash') {
      const IMG = ['jpg','jpeg','png','webp','gif','bmp'];
      const VID = ['mp4','mkv','webm','mov','avi','m4v'];
      const AUD = ['mp3','m4a','ogg','opus','wav','flac','aac'];
      const ZIP = ['zip','rar','7z','tar','tgz','gz'];
      const ALL = [...IMG, ...VID, ...AUD, ...ZIP];
      files = files.filter(f => {
        const e = (f.fileName.split('.').pop() || '').toLowerCase();
        if (tgTypeFilter === 'img') return IMG.includes(e);
        if (tgTypeFilter === 'vid') return VID.includes(e);
        if (tgTypeFilter === 'aud') return AUD.includes(e);
        if (tgTypeFilter === 'zip') return ZIP.includes(e);
        if (tgTypeFilter === 'doc') return !ALL.includes(e);
        return true;
      });
    }
    // Filtro por data (combinado com tipo/busca)
    if (tgDateFilter > 0) {
      const cutoff = Date.now() - tgDateFilter * 24 * 60 * 60 * 1000;
      files = files.filter(f => f.date && new Date(f.date).getTime() >= cutoff);
    }
    const sort = document.getElementById('tg-sort')?.value || 'date';
    files.sort((a, b) => {
      let r;
      if (sort === 'name') r = (a.fileName || '').localeCompare(b.fileName || '');
      else if (sort === 'size') r = (b.size || 0) - (a.size || 0);
      else if (sort === 'type') r = (a.fileName || '').split('.').pop().localeCompare((b.fileName || '').split('.').pop());
      else r = new Date(b.date) - new Date(a.date);
      return r * tgSortDir;
    });
    telegramFilesList.replaceChildren();
    if (!files.length) {
      if (tgView === 'trash') {
        const empty = document.createElement('p');
        empty.className = 'maintenance-message';
        empty.style.margin = '0';
        empty.textContent = 'Lixeira vazia.';
        telegramFilesList.appendChild(empty);
      } else {
        const wrap = document.createElement('div');
        wrap.className = 'tg-empty-state';
        const img = document.createElement('img');
        img.className = 'tg-empty-mascot';
        img.src = (typeof window.tdRandomMascot === 'function')
          ? window.tdRandomMascot()
          : '../assets/mascote/variacoes/mascote-robotico-neon-futurista-azul.webp';
        img.alt = 'TurboDown';
        const msg = document.createElement('p');
        msg.className = 'maintenance-message';
        msg.style.margin = '0';
        msg.textContent = q ? 'Nenhum arquivo encontrado.' : 'Nenhum arquivo nesta pasta — manda um arquivo pro bot no Telegram!';
        wrap.append(img, msg);
        telegramFilesList.appendChild(wrap);
      }
    }
    // Cabeçalho "selecionar todos" — marca/desmarca todos os arquivos visíveis
    if (files.length && tgView !== 'trash') {
      const head = document.createElement('div');
      head.className = 'tg-list-head';
      const allCb = document.createElement('input');
      allCb.type = 'checkbox';
      allCb.className = 'tg-row-check';
      allCb.title = 'Selecionar todos';
      const ids = files.map(f => f.id);
      const selCount = ids.filter(id => tgSelected.has(id)).length;
      allCb.checked = selCount === ids.length && ids.length > 0;
      allCb.indeterminate = selCount > 0 && selCount < ids.length;
      allCb.addEventListener('change', () => {
        if (allCb.checked) ids.forEach(id => tgSelected.add(id));
        else ids.forEach(id => tgSelected.delete(id));
        renderTelegramFiles();
      });
      const lbl = document.createElement('span');
      lbl.className = 'tg-list-head-label';
      lbl.textContent = selCount ? `${selCount}/${ids.length} selecionados` : `Selecionar todos (${ids.length})`;
      head.append(allCb, lbl);
      telegramFilesList.appendChild(head);
    }
    const totalSize = files.reduce((a, f) => a + (f.size || 0), 0);
    const covers = tgCoversMap();
    const visibleFiles = files.slice(0, tgShown);
    visibleFiles.forEach(f => {
      const row = document.createElement('div');
      row.className = 'telegram-file-row' + (tgSelected.has(f.id) ? ' selected' : '');
      row.draggable = tgView !== 'trash';
      row.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('application/x-tg-file', f.id);
        e.dataTransfer.effectAllowed = 'move';
      });
      if (tgView !== 'trash') {
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'tg-row-check';
        cb.checked = tgSelected.has(f.id);
        cb.addEventListener('click', (e) => e.stopPropagation());
        cb.addEventListener('change', () => {
          if (cb.checked) tgSelected.add(f.id); else tgSelected.delete(f.id);
          row.classList.toggle('selected', cb.checked);
          updateTgBulkBar();
        });
        row.appendChild(cb);
      }
      const icon = document.createElement('span');
      icon.className = 'telegram-file-icon tg-file-badge';
      const fi = f.isLink ? { icon: 'link-2', cls: 'lnk' } : telegramFileIconSvg(f.fileName);
      icon.classList.add('tg-ico-' + fi.cls);
      icon.innerHTML = tgLucide(fi.icon);
      if (f.thumb) { icon.innerHTML = ''; const im = document.createElement('img'); im.className = 'tg-row-cover tg-row-thumb'; im.src = f.thumb; im.alt = ''; im.loading = 'lazy'; icon.appendChild(im); }
      else if (!f.isLink && previewKindOf(f.fileName) === 'aud') {
        const cov = covers[f.id] || covers[f.fileId];
        if (cov) { icon.innerHTML = ''; const im = document.createElement('img'); im.className = 'tg-row-cover'; im.src = cov; im.alt = ''; icon.appendChild(im); }
      }
      const info = document.createElement('div');
      info.className = 'telegram-file-info';
      const name = document.createElement('div');
      name.className = 'telegram-file-name' + (f.isLink || previewKindOf(f.fileName) ? ' tg-previewable' : '');
      name.textContent = f.fileName;
      name.title = f.isLink ? 'Clique para abrir o link' : 'Clique para pré-visualizar';
      name.addEventListener('click', (e) => {
        e.stopPropagation();
        if (f.isLink) api.openExternalUrl(f.url);
        else showTelegramPreview(f).catch(err => alert('Erro no preview: ' + (err && err.message || err)));
      });
      const meta = document.createElement('div');
      meta.className = 'telegram-file-meta';
      const srcLabel = f.isLink ? '🔗 Link' : f.source === 'download' ? 'Download' : f.source === 'watch' ? 'Pasta vigiada' : f.source === 'chat' ? `💬 ${f.chatTitle || 'chat'}` : 'Manual';
      const folderLabel = f.folder && !q ? '' : (f.folder ? ` • 📁 ${f.folder}` : '');
      meta.textContent = f.isLink
        ? `${f.url} • ${new Date(f.date).toLocaleDateString('pt-BR')}${folderLabel}`
        : `${formatBytes(f.size)} • ${new Date(f.date).toLocaleDateString('pt-BR')} • ${srcLabel}${folderLabel}`;
      info.append(name, meta);
      const acts = document.createElement('div');
      acts.className = 'tg-row-acts';
      if (tgView === 'trash') {
        const res = tgActBtn('rotate-ccw', 'Restaurar', async () => { await api.telegramRestoreFile(f.id); renderTelegramFiles(); });
        const pur = tgActBtn('x', 'Excluir para sempre', async () => { if (confirm(`Excluir "${f.fileName}" permanentemente?`)) { await api.telegramDeleteForever(f.id); renderTelegramFiles(); } }, 'tg-folder-del');
        acts.append(res, pur);
      } else if (f.isLink) {
        const open = tgActBtn('link-2', 'Abrir link', (e) => { e.stopPropagation(); api.openExternalUrl(f.url); });
        const copy = tgActBtn('copy', 'Copiar link', async (e) => {
          e.stopPropagation();
          const b = e.currentTarget;
          try { await navigator.clipboard.writeText(f.url); } catch (_) { prompt('Copie o link:', f.url); return; }
          // Animação de confirmação: check verde + tooltip "Copiado!"
          b.classList.add('tg-copied');
          b.innerHTML = tgLucide('check', 'tg-lucide-btn') + '<span class="tg-copy-tip">Copiado!</span>';
          setTimeout(() => { b.classList.remove('tg-copied'); b.innerHTML = tgLucide('copy', 'tg-lucide-btn'); }, 1400);
        });
        const send = tgActBtn('send', 'Enviar link pra destinos', (e) => { e.stopPropagation(); showTgSendPicker([f.id], 'links'); });
        const del = tgActBtn('trash-2', 'Remover link', async (e) => { const b = e.currentTarget; b.disabled = true; await api.telegramDeleteFile(f.id); tgSelected.delete(f.id); renderTelegramFiles(); }, 'telegram-file-del');
        acts.append(open, copy, send, del);
      } else {
        const dl = tgActBtn('download', 'Baixar da nuvem', async (e) => { const b = e.currentTarget; b.disabled = true; const r = await api.telegramDownloadFile(f.id); if (r && r.success) alert(`Salvo em: ${r.path}`); else if (!(r && r.canceled)) alert(r && r.message || 'Falha'); b.disabled = false; }, 'telegram-file-dl');
        const del = tgActBtn('trash-2', 'Mover para lixeira', async (e) => { const b = e.currentTarget; b.disabled = true; await api.telegramDeleteFile(f.id); tgSelected.delete(f.id); renderTelegramFiles(); }, 'telegram-file-del');
        const fav = tgActBtn('star', favs.files.includes(f.id) ? 'Remover dos favoritos' : 'Favoritar', async () => { await api.telegramToggleFavorite('file', f.id); renderTelegramFiles(); });
        fav.classList.toggle('tg-fav-on', favs.files.includes(f.id));
        const share = tgActBtn('link-2', 'Copiar link do Telegram', async () => {
          const cfg = await api.getTelegramConfig();
          if (cfg && cfg.chatType === 'group' || cfg && cfg.chatType === 'supergroup') {
            const internal = String(cfg.chatId || '').replace(/^-100/, '');
            const link = `https://t.me/c/${internal}/${f.messageId}`;
            try { await navigator.clipboard.writeText(link); alert('Link copiado!'); } catch (e) { prompt('Copie o link:', link); }
          } else {
            alert('Links públicos só funcionam quando os arquivos estão em um GRUPO do Telegram.\nPara compartilhar, mova os arquivos para uma pasta e envie /start no grupo do bot.');
          }
        });
        const priv = tgActBtn('send', 'Enviar cópia pra um destino', (e) => { e.stopPropagation(); showTgSendPicker([f.id]); });
        // Botão de preview explícito para arquivos de mídia
        if (previewKindOf(f.fileName)) {
          const pv = tgActBtn('eye', 'Pré-visualizar', (e) => { e.stopPropagation(); showTelegramPreview(f).catch(err => alert('Erro no preview: ' + (err && err.message || err))); });
          acts.appendChild(pv);
        }
        acts.append(dl, fav, share, priv, del);
      }
      // Clique em qualquer lugar da linha (fora botões/checkbox) abre o preview de mídia
      if (!f.isLink && previewKindOf(f.fileName)) {
        row.classList.add('tg-previewable-row');
        row.addEventListener('click', (e) => {
          if (e.target.closest('button, input, a, .tg-row-acts')) return;
          showTelegramPreview(f).catch(err => alert('Erro no preview: ' + (err && err.message || err)));
        });
      }
      row.append(icon, info, acts);
      telegramFilesList.appendChild(row);
    });
    if (files.length > tgShown) {
      const more = document.createElement('button');
      more.className = 'btn-ghost tg-show-more';
      more.textContent = `Mostrar mais (${files.length - tgShown} restantes)`;
      more.addEventListener('click', () => { tgShown += 200; renderTelegramFiles(); });
      telegramFilesList.appendChild(more);
    }
    telegramCloudLabel.textContent = `${files.length} arquivo(s) • ${formatBytes(totalSize)} ${tgView === 'trash' ? 'na lixeira' : 'na nuvem'}`;
    tgLastFiles = files;
    // Armazenamento real usado na nuvem — com breakdown por pasta e maiores arquivos
    const storageBar = document.getElementById('tg-storage-bar');
    if (storageBar) {
      const active = allFiles.filter(f => !f.trashDate);
      const usedAll = active.reduce((a, f) => a + (f.size || 0), 0);
      const cloudCount = active.length;
      // Breakdown por pasta (top 5)
      const byFolder = new Map();
      active.forEach(f => {
        const fp = f.folder || '(sem pasta)';
        const cur = byFolder.get(fp) || { size: 0, count: 0 };
        cur.size += f.size || 0; cur.count++;
        byFolder.set(fp, cur);
      });
      const topFolders = [...byFolder.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 5);
      const maxFolder = topFolders.length ? topFolders[0][1].size : 1;
      const folderRows = topFolders.map(([fp, st]) =>
        `<div class="tg-stat-row"><span class="tg-stat-name" title="${fp}">${fp}</span><span class="tg-stat-bar"><i style="width:${Math.max(4, Math.round(st.size / maxFolder * 100))}%"></i></span><span class="tg-stat-val">${formatBytes(st.size)} · ${st.count}</span></div>`
      ).join('');
      // Maiores arquivos (top 5)
      const topFiles = [...active].sort((a, b) => (b.size || 0) - (a.size || 0)).slice(0, 5);
      const fileRows = topFiles.map(f =>
        `<div class="tg-stat-row"><span class="tg-stat-name" title="${f.fileName}">${tgLucide('file', 'tg-lucide-btn')} ${f.fileName}</span><span class="tg-stat-val">${formatBytes(f.size)}</span></div>`
      ).join('');
      storageBar.innerHTML = `
        <div class="tg-storage-head"><span>☁️ Armazenamento</span><span>${formatBytes(usedAll)}</span></div>
        <div class="tg-storage-sub">${cloudCount} arquivo(s) na nuvem • sem limite fixo</div>
        ${folderRows ? `<div class="tg-stat-section"><div class="tg-stat-title">Por pasta</div>${folderRows}</div>` : ''}
        ${fileRows ? `<div class="tg-stat-section"><div class="tg-stat-title">Maiores arquivos</div>${fileRows}</div>` : ''}`;
    }
    updateTgBulkBar();
  } catch (e) {}
}

function updateTgBulkBar() {
  let bar = document.getElementById('tg-bulkbar');
  if (tgSelected.size === 0) { if (bar) bar.remove(); return; }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'tg-bulkbar';
    bar.className = 'tg-bulkbar';
    document.querySelector('.nuvem-wrap')?.appendChild(bar);
  }
  bar.replaceChildren();
  const cnt = document.createElement('span');
  cnt.className = 'tg-bulk-count';
  cnt.textContent = `${tgSelected.size} selecionado(s)`;
  const mvBtn = document.createElement('button');
  mvBtn.className = 'btn-secondary btn-xs tg-act-btn'; mvBtn.innerHTML = tgLucide('folder-input', 'tg-lucide-btn') + ' Mover';
  mvBtn.onclick = () => showTgMovePicker([...tgSelected]);
  const delBtn = document.createElement('button');
  delBtn.className = 'btn-secondary btn-xs tg-act-btn'; delBtn.innerHTML = tgLucide('trash-2', 'tg-lucide-btn') + ' Lixeira';
  delBtn.onclick = async () => {
    if (!confirm(`Mover ${tgSelected.size} arquivo(s) para a lixeira?`)) return;
    for (const id of [...tgSelected]) await api.telegramDeleteFile(id);
    tgSelected.clear(); renderTelegramFiles();
  };
  const playBtn = document.createElement('button');
  playBtn.className = 'btn-secondary btn-xs tg-act-btn'; playBtn.innerHTML = tgLucide('play', 'tg-lucide-btn') + ' Assistir';
  playBtn.onclick = async () => {
    const all = await api.telegramGetFiles();
    const media = all.filter(f => tgSelected.has(f.id) && previewKindOf(f.fileName));
    if (!media.length) { alert('Nenhum arquivo de mídia (vídeo/áudio/imagem) na seleção.'); return; }
    showTelegramPreview(media[0], media).catch(err => alert('Erro: ' + (err && err.message || err)));
  };
  const dlBtn = document.createElement('button');
  dlBtn.className = 'btn-secondary btn-xs tg-act-btn'; dlBtn.innerHTML = tgLucide('download', 'tg-lucide-btn') + ' Baixar';
  dlBtn.onclick = async () => {
    dlBtn.disabled = true; dlBtn.textContent = '⏳ Baixando...';
    const onProg = (p) => { if (p && p.total) dlBtn.textContent = `⏳ ${p.percent ? p.percent + '% · ' : ''}${p.done}/${p.total}`; };
    api.on?.('telegram-download-progress', onProg);
    try {
      const r = await api.telegramDownloadFiles([...tgSelected]);
      if (r && r.canceled) return;
      if (r && r.done !== undefined) {
        alert(`${r.done} arquivo(s) baixado(s)${r.failed ? `, ${r.failed} falha(s)` : ''} em:\n${r.dir}`);
        if (r.errors && r.errors.length) alert('Erros:\n' + r.errors.join('\n'));
      } else alert(r && r.message || 'Falha no download em massa');
      // Garante que a barra zere mesmo com partes puladas (dedup de .partNNN)
      tgDl.filesDone = tgDl.filesTotal || tgDl.filesDone;
      tgDl.current = ''; tgDl.pct = 0;
      updateTelegramDlUI();
    } finally {
      api.off?.('telegram-download-progress', onProg);
      dlBtn.disabled = false; dlBtn.innerHTML = tgLucide('download', 'tg-lucide-btn') + ' Baixar';
    }
  };
  const privBtn = document.createElement('button');
  privBtn.className = 'btn-secondary btn-xs tg-act-btn'; privBtn.innerHTML = tgLucide('send', 'tg-lucide-btn') + ' Enviar cópia';
  privBtn.onclick = () => showTgSendPicker([...tgSelected]);
  const clrBtn = document.createElement('button');
  clrBtn.className = 'btn-ghost btn-xs tg-act-btn'; clrBtn.innerHTML = tgLucide('x', 'tg-lucide-btn'); clrBtn.title = 'Limpar seleção';
  clrBtn.onclick = () => { tgSelected.clear(); renderTelegramFiles(); };
  bar.append(cnt, playBtn, dlBtn, privBtn, mvBtn, delBtn, clrBtn);
}

if (btnTelegramUploadFile) {
  btnTelegramUploadFile.addEventListener('click', async () => {
    btnTelegramUploadFile.disabled = true;
    try {
      const res = await api.telegramPickUploadFile(tgFolderPath);
      if (res && res.message) alert(res.message);
      else if (res && res.success) renderTelegramFiles();
    } finally {
      btnTelegramUploadFile.disabled = false;
    }
  });
}

if (btnTelegramUploadFolder) {
  btnTelegramUploadFolder.addEventListener('click', async () => {
    btnTelegramUploadFolder.disabled = true;
    btnTelegramUploadFolder.textContent = '⏳ Enviando...';
    try {
      const res = await api.telegramPickUploadFolder(tgFolderPath);
      if (res && res.success && res.total !== undefined) {
        alert(`${res.uploaded} enviado(s), ${res.failed} falha(s) de ${res.total} arquivo(s).`);
        renderTelegramFiles();
      } else if (res && res.message) {
        alert(res.message);
      }
    } finally {
      btnTelegramUploadFolder.disabled = false;
      btnTelegramUploadFolder.textContent = '📁 Enviar pasta';
    }
  });
}

if (btnTelegramWatchFolder) {
  btnTelegramWatchFolder.addEventListener('click', async () => {
    const res = await api.telegramPickWatchFolder();
    if (res && res.folders) renderWatchFolders(res.folders);
    else if (res && res.message) alert(res.message);
  });
}

if (btnTelegramRefreshFiles) {
  btnTelegramRefreshFiles.addEventListener('click', renderTelegramFiles);
}

// Drag & drop de arquivos/pastas na aba Nuvem
const nuvemWrap = document.querySelector('.nuvem-wrap');
if (nuvemWrap && api.telegramUploadDropped) {
  ['dragenter', 'dragover'].forEach(ev => nuvemWrap.addEventListener(ev, (e) => {
    e.preventDefault();
    nuvemWrap.classList.add('tg-drop-active');
  }));
  ['dragleave', 'drop'].forEach(ev => nuvemWrap.addEventListener(ev, (e) => {
    e.preventDefault();
    nuvemWrap.classList.remove('tg-drop-active');
  }));
  nuvemWrap.addEventListener('drop', async (e) => {
    const groups = [];
    // Traversia entradas para manter nome da pasta e subpastas
    const readDir = (entry, base, out) => new Promise((resolve) => {
      const reader = entry.createReader();
      const batch = () => reader.readEntries((entries) => {
        if (!entries.length) return resolve();
        let pending = entries.length;
        const next = () => { if (--pending === 0) batch(); };
        for (const en of entries) {
          if (en.isFile) {
            en.file((file) => {
              const p = api.tdGetPathForFile(file);
              if (p) out.push({ path: p, rel: (en.fullPath || '').startsWith(base) ? en.fullPath.slice(base.length) : (en.fullPath || '') });
              next();
            }, next);
          } else if (en.isDirectory) {
            readDir(en, base, out).then(next);
          } else next();
        }
      });
      batch();
    });
    for (const item of e.dataTransfer.items) {
      const entry = item.webkitGetAsEntry && item.webkitGetAsEntry();
      if (!entry) continue;
      if (entry.isFile) {
        entry.file((file) => {
          const p = api.tdGetPathForFile(file);
          if (p) groups.push({ name: '', files: [{ path: p, rel: '' }] });
        });
      } else if (entry.isDirectory) {
        const files = [];
        await readDir(entry, entry.fullPath, files);
        if (files.length) groups.push({ name: entry.name, files });
      }
    }
    if (!groups.length) {
      for (const f of e.dataTransfer.files) {
        const p = api.tdGetPathForFile(f);
        if (p) groups.push({ name: '', files: [{ path: p, rel: '' }] });
      }
    }
    if (!groups.length) { alert('Não foi possível ler os itens soltos.'); return; }
    const res = await api.telegramUploadDropped(groups, tgFolderPath);
    if (res && res.message && !res.success) alert(res.message);
    else if (res) alert(`Upload concluído: ${res.ok} enviado(s), ${res.fail} falha(s)`);
    renderTelegramFiles();
  });
}

// Busca / ordenação / limpar índice da nuvem
const tgSearch = document.getElementById('tg-search');
const tgSort = document.getElementById('tg-sort');
const btnTelegramClearIndex = document.getElementById('btn-telegram-clear-index');
if (tgSearch) tgSearch.addEventListener('input', () => { tgShown = 200; clearTimeout(tgSearch._t); tgSearch._t = setTimeout(renderTelegramFiles, 250); });
if (tgSort) tgSort.addEventListener('change', () => { tgShown = 200; renderTelegramFiles(); });
const btnTgSortDir = document.getElementById('btn-tg-sort-dir');
if (btnTgSortDir) {
  const syncDirBtn = () => { btnTgSortDir.textContent = tgSortDir === 1 ? '↓↑' : '↑↓'; btnTgSortDir.title = tgSortDir === 1 ? 'Inverter ordem' : 'Ordem invertida — clicar p/ voltar'; };
  syncDirBtn();
  btnTgSortDir.addEventListener('click', () => {
    tgSortDir *= -1;
    try { localStorage.setItem('td-tg-sortdir', String(tgSortDir)); } catch (e) {}
    syncDirBtn(); tgShown = 200; renderTelegramFiles();
  });
}
const tgType = document.getElementById('tg-type');
if (tgType) tgType.addEventListener('change', () => { tgTypeFilter = tgType.value; tgShown = 200; renderTelegramFiles(); });
const tgDate = document.getElementById('tg-date');
if (tgDate) tgDate.addEventListener('change', () => { tgDateFilter = parseInt(tgDate.value, 10) || 0; tgShown = 200; renderTelegramFiles(); });
// 📥 Sincronizar nuvem → pasta local | 🖥️ Mapear como unidade do PC
const btnTgSyncDown = document.getElementById('btn-tg-sync-down');
if (btnTgSyncDown) btnTgSyncDown.addEventListener('click', async () => {
  btnTgSyncDown.disabled = true;
  const orig = btnTgSyncDown.textContent;
  const prog = (d) => { btnTgSyncDown.textContent = `${d.done}/${d.total}`; };
  api.on('telegram-sync-progress', prog);
  try {
    const r = await api.telegramSyncDown();
    if (r && r.canceled) return;
    if (!r || !r.success) { alert((r && r.message) || 'Falha na sincronização'); return; }
    alert(`Sincronização concluída em ${r.dir}\n\n⬇ ${r.downloaded} baixados • ⏭ ${r.skipped} já existiam • ❌ ${r.failed} falhas`);
  } finally {
    api.off('telegram-sync-progress', prog);
    btnTgSyncDown.textContent = orig;
    btnTgSyncDown.disabled = false;
  }
});
const btnTgMapDrive = document.getElementById('btn-tg-map-drive');
let driveMounted = false;
if (btnTgMapDrive) btnTgMapDrive.addEventListener('click', async () => {
  btnTgMapDrive.disabled = true;
  try {
    if (driveMounted) {
      const r = await api.cloudUnmapDrive();
      if (r && r.success) { driveMounted = false; btnTgMapDrive.textContent = '🖥️'; btnTgMapDrive.title = 'Montar nuvem como unidade do PC'; }
      else alert((r && r.message) || 'Nada montado');
    } else {
      const r = await api.cloudMapDrive();
      if (r && r.success) { driveMounted = true; btnTgMapDrive.textContent = '⏏️'; btnTgMapDrive.title = 'Desmontar unidade'; alert(r.message); }
      else alert((r && r.message) || 'Falha ao montar');
    }
  } finally { btnTgMapDrive.disabled = false; }
});

const btnTgHunter = document.getElementById('btn-tg-hunter');
if (btnTgHunter) btnTgHunter.addEventListener('click', async () => {
  btnTgHunter.disabled = true;
  const orig = btnTgHunter.textContent;
  btnTgHunter.textContent = '⏳';
  try {
    const r = await api.productHunterRun();
    if (r && r.success) alert(`🎯 ${r.saved} produtos coletados e salvos na pasta "Promoções" da nuvem!`);
    else alert((r && r.message) || 'Product Hunter falhou');
    tgShown = 200; renderTelegramFiles();
  } finally { btnTgHunter.textContent = orig; btnTgHunter.disabled = false; }
});

const btnTelegramRebuildIndex = document.getElementById('btn-telegram-rebuild-index');
if (btnTelegramRebuildIndex) btnTelegramRebuildIndex.addEventListener('click', async () => {
  btnTelegramRebuildIndex.disabled = true;
  try {
    const r = await api.telegramRebuildIndex();
    if (!r?.success) alert(r?.message || 'Falha ao reconstruir índice');
    else alert(r.added ? `${r.added} arquivo(s) recuperado(s) de ${r.scanned} varridos` : 'Índice já está completo — nada a recuperar');
    tgShown = 200; renderTelegramFiles();
  } finally { btnTelegramRebuildIndex.disabled = false; }
});
if (btnTelegramClearIndex) {
  btnTelegramClearIndex.addEventListener('click', async () => {
    if (!confirm('Limpar o índice local? Os arquivos continuam no Telegram, mas saem desta lista.')) return;
    await api.telegramClearIndex();
    renderTelegramFiles();
  });
}

// Ícones Lucide da sidebar (data-lucide) + tamanho dos cards de pasta
document.querySelectorAll('.tg-side-ico[data-lucide]').forEach(el => {
  el.innerHTML = tgLucide(el.dataset.lucide);
});
(function initTgFolderSize() {
  const bar = document.getElementById('tg-folders-bar');
  const sel = document.getElementById('tg-folder-size');
  if (!bar || !sel) return;
  const apply = (v) => {
    bar.classList.remove('tg-fs-s', 'tg-fs-m', 'tg-fs-l');
    bar.classList.add('tg-fs-' + (v || 'm'));
    try { localStorage.setItem('td-tg-fsize', v || 'm'); } catch (e) {}
  };
  let saved = 'm';
  try { saved = localStorage.getItem('td-tg-fsize') || 'm'; } catch (e) {}
  sel.value = ['s', 'm', 'l'].includes(saved) ? saved : 'm';
  apply(sel.value);
  sel.addEventListener('change', () => apply(sel.value));
  // foldersBar é recriado? não — replaceChildren mantém o elemento, a classe persiste
})();

// Sidebar Drive + engrenagem de configuração
document.querySelectorAll('.tg-side-item').forEach(el => {
  el.addEventListener('click', () => setTgView(el.dataset.tgview));
});
document.getElementById('btn-tg-backup-index')?.addEventListener('click', async () => {
  const btn = document.getElementById('btn-tg-backup-index');
  btn.disabled = true; btn.textContent = '⏳';
  const r = await api.telegramBackupIndex();
  btn.disabled = false; btn.textContent = '💾';
  if (r && r.success) alert('Índice da nuvem salvo no Telegram (turbodown-indice.json) e uma cópia local foi guardada. Se formatar o PC, baixe esse arquivo e use Importar configurações.');
  else alert(r && r.message || 'Falha ao salvar índice');
});

// Botão restaurar: lista snapshots locais do índice e aplica o escolhido
const btnRestore = document.getElementById('btn-tg-restore-index');
if (btnRestore) {
  btnRestore.innerHTML = tgLucide('clock', 'tg-lucide-btn');
  btnRestore.title = 'Restaurar backup do índice (pastas, arquivos, favoritos)';
  btnRestore.addEventListener('click', async () => {
    const backups = await api.telegramListIndexBackups();
    if (!backups || !backups.length) {
      alert('Nenhum backup local encontrado.\n\nOs backups são gerados automaticamente a cada hora enquanto o app está aberto — ou clique em 💾 pra forçar um agora.');
      return;
    }
    const ov = document.createElement('div');
    ov.className = 'tg-style-overlay';
    const box = document.createElement('div');
    box.className = 'tg-style-box tg-move-box';
    box.innerHTML = `<div class="tg-style-title">${tgLucide('clock', 'tg-lucide-btn')} Restaurar backup do índice</div>`;
    const listEl = document.createElement('div');
    listEl.className = 'tg-move-grid';
    backups.forEach(b => {
      const card = document.createElement('button');
      card.className = 'tg-move-card';
      const when = new Date(b.date);
      card.innerHTML = `<div class="tg-move-ico">${tgLucide('upload', 'tg-lucide-btn')}</div>
        <div class="tg-move-name"></div><div class="tg-move-sub"></div>`;
      card.querySelector('.tg-move-name').textContent = when.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      card.querySelector('.tg-move-sub').textContent = `${(b.size / 1024).toFixed(0)} KB`;
      card.onclick = async () => {
        ov.remove();
        card.disabled = true;
        card.querySelector('.tg-move-sub').textContent = '⏳ Restaurando...';
        const r = await api.telegramRestoreIndexBackup(b.file);
        if (r && r.success) {
          alert(`✅ Backup restaurado! ${r.sections} seções recuperadas (pastas, arquivos, favoritos, estilos).`);
          renderTelegramFiles();
        } else {
          alert('❌ Falha ao restaurar: ' + (r && r.message || 'erro desconhecido'));
          card.disabled = false;
          card.querySelector('.tg-move-sub').textContent = `${(b.size / 1024).toFixed(0)} KB`;
        }
      };
      listEl.appendChild(card);
    });
    box.appendChild(listEl);
    ov.appendChild(box);
    ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
    document.body.appendChild(ov);
  });
}
// Botão adicionar link: salva URL na nuvem (aparece como entrada 🔗 na lista)
const btnAddLink = document.getElementById('btn-tg-add-link');
if (btnAddLink) {
  btnAddLink.innerHTML = tgLucide('link-2', 'tg-lucide-btn');
  btnAddLink.title = 'Salvar link na nuvem';
  btnAddLink.addEventListener('click', () => {
    const ov = document.createElement('div');
    ov.className = 'tg-style-overlay';
    const box = document.createElement('div');
    box.className = 'tg-style-box tg-move-box';
    box.innerHTML = `
      <div class="tg-style-title">${tgLucide('link-2', 'tg-lucide-btn')} Salvar link na nuvem</div>
      <input type="url" class="tg-move-search tg-link-url" placeholder="https://..." />
      <input type="text" class="tg-move-search tg-link-title" placeholder="Título (opcional)" />
      <button class="tg-send-confirm tg-link-save">📨 Enviar pra nuvem</button>`;
    const urlIn = box.querySelector('.tg-link-url');
    const titleIn = box.querySelector('.tg-link-title');
    const save = box.querySelector('.tg-link-save');
    save.onclick = async () => {
      const url = urlIn.value.trim();
      if (!url) { urlIn.focus(); return; }
      save.disabled = true; save.textContent = '⏳ Enviando...';
      const r = await api.telegramAddLink({ url, title: titleIn.value.trim(), folder: tgFolderPath || '' });
      if (r && r.success) { ov.remove(); renderTelegramFiles(); if (r.sentToCloud === false) alert('⚠️ Link salvo só localmente — o bot não está conectado pra enviar ao grupo.'); }
      else { alert('❌ ' + (r && r.message || 'Falha ao salvar link')); save.disabled = false; save.textContent = 'Salvar link'; }
    };
    urlIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') titleIn.focus(); });
    titleIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') save.click(); });
    ov.appendChild(box);
    ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
    document.body.appendChild(ov);
    urlIn.focus();
  });
}

document.getElementById('btn-tg-settings')?.addEventListener('click', () => {
  document.getElementById('tg-config-modal')?.classList.remove('hidden');
});

// Atalhos de teclado na aba Nuvem: Ctrl+A seleciona tudo, Delete manda pra lixeira, Esc limpa
function tgNuvemTabActive() {
  const tab = document.getElementById('tab-nuvem');
  return !!(tab && (tab.classList.contains('active') || tab.style.display !== 'none'));
}
document.addEventListener('keydown', async (e) => {
  if (!tgNuvemTabActive()) return;
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea' || e.target.isContentEditable) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && tgView !== 'trash') {
    e.preventDefault();
    tgLastFiles.forEach(f => tgSelected.add(f.id));
    renderTelegramFiles();
  } else if (e.key === 'Delete' && tgSelected.size && tgView !== 'trash') {
    e.preventDefault();
    if (!confirm(`Mover ${tgSelected.size} arquivo(s) para a lixeira?`)) return;
    for (const id of [...tgSelected]) await api.telegramDeleteFile(id);
    tgSelected.clear(); renderTelegramFiles();
  } else if (e.key === 'Escape' && tgSelected.size) {
    tgSelected.clear(); renderTelegramFiles();
  }
});

api.on?.('telegram-files-changed', () => renderTelegramFiles());

async function refreshTelegramCloud() {
  try {
    const folders = await api.telegramGetWatchFolders();
    renderWatchFolders(folders);
  } catch (e) {}
  renderTelegramFiles();
}

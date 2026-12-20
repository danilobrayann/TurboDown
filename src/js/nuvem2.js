'use strict';
// ===== Nuvem 2 — UI da conta de usuário (MTProto) =====
// Estados: credenciais → login (QR/telefone) → escolher chat → lista de arquivos

const mt2 = {
  status: null,
  chats: [],
  files: [],
  askResolver: null,
  forceCreds: false,
  sel: new Set(),
  folder: '',
  folders: ['']
};

const mt2Root = () => document.getElementById('mt2-root');
const esc = (s) => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── Ponte de perguntas do login (main → renderer) ────────────────────────────
function mt2Answer(value) {
  if (mt2.askResolver) { const r = mt2.askResolver; mt2.askResolver = null; r(value); }
  api.mtAnswer && api.mtAnswer(value);
}
api.on && api.on('mtproto-ask', async (data) => {
  const { type } = data;
  if (type === 'qr') {
    // QR inline na tela de login (estilo Telegram Web) — sem modal
    const liveImg = document.getElementById('mt2-qr-live-img');
    if (liveImg) {
      if (mt2.mode && mt2.mode !== 'qr') { mt2Answer(null); return; }
      if (data.qrDataUrl) mt2.qrData = data.qrDataUrl;
      if (mt2.qrData) { liveImg.src = mt2.qrData; liveImg.style.display = ''; }
      const ld = document.getElementById('mt2-qr-loading'); if (ld) ld.style.display = 'none';
      mt2Answer({});
      return;
    }
    // O main chama isso a cada novo token — atualiza o MESMO modal e libera o ask
    let ov = document.querySelector('.mt2-qr-overlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.className = 'tg-style-overlay mt2-qr-overlay';
      const box = document.createElement('div');
      box.className = 'mt2-qr-modal';
      box.innerHTML = `
        <button class='mt2-qr-close' title='Fechar'>×</button>
        <div class='mt2-qr-title'>Login no TurboDown</div>
        <div class='mt2-qr-sub'>Conecte sua conta do Telegram escaneando o QR</div>
        <div class='mt2-qr-box'><img class='mt2-qr-img' alt='QR Login' /></div>
        <ol class='mt2-qr-steps'>
          <li>Abra o <b>Telegram</b> no celular</li>
          <li>Vá em <b>Aparelhos conectados</b> → <b>Conectar aparelho</b></li>
          <li>Aponte a câmera para este QR</li>
        </ol>
        <div class='mt2-qr-links'>
          <a href='#' class='mt2-qr-phone'>Usar número de telefone</a>
          <a href='#' class='mt2-qr-cancel'>Cancelar</a>
        </div>`;
      ov.appendChild(box);
      document.body.appendChild(ov);
      const cancelQr = () => { ov.remove(); api.mtCancelAsk && api.mtCancelAsk(); api.mtLogout(); };
      const toPhone = (e) => { e.preventDefault(); cancelQr(); setTimeout(() => doMt2Login('phone'), 300); };
      ov.querySelector('.mt2-qr-close').addEventListener('click', cancelQr);
      ov.querySelector('.mt2-qr-cancel').addEventListener('click', (e) => { e.preventDefault(); cancelQr(); });
      ov.querySelector('.mt2-qr-phone').addEventListener('click', toPhone);
      ov.addEventListener('click', (e) => { if (e.target === ov) cancelQr(); });
    }
    const img = ov.querySelector('.mt2-qr-img');
    if (img && data.qrDataUrl) img.src = data.qrDataUrl;
    mt2Answer({}); // libera o callback do gramjs pra buscar o próximo token
    return;
  }
  if (type === 'phone') {
    const pin = document.getElementById('mt2-phone-input');
    if (pin) { mt2Answer(pin.value.trim() || null); return; }
  }
  const labels = { phone: 'Seu número (com DDI, ex: +55...)', code: 'Código que chegou no Telegram', password: 'Senha de duas etapas (se tiver)' };
  const isPw = type === 'password';
  showMt2Modal(`
    <div class="tg-style-title">${tgLucide('settings', 'tg-lucide-btn')} ${labels[type] || 'Login'}</div>
    <input type="${isPw ? 'password' : 'text'}" class="tg-move-search mt2-ask-input" placeholder="${labels[type] || ''}" />
    <div class="mt2-ask-actions">
      <button class="tg-send-confirm mt2-ask-ok">Confirmar</button>
      <button class="tg-send-confirm mt2-modal-cancel" style="background:rgba(255,255,255,.08)">Cancelar</button>
    </div>`);
  const inp = document.querySelector('.mt2-ask-input');
  const ok = document.querySelector('.mt2-ask-ok');
  const cancel = document.querySelector('.mt2-modal-cancel');
  inp?.focus();
  const done = (v) => { closeMt2Modal(); mt2Answer(v); };
  ok?.addEventListener('click', () => done(inp.value.trim() || null));
  cancel?.addEventListener('click', () => done(null));
  inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(inp.value.trim() || null); });
});

function showMt2Modal(html) {
  closeMt2Modal();
  const ov = document.createElement('div');
  ov.className = 'tg-style-overlay mt2-ask-overlay';
  const box = document.createElement('div');
  box.className = 'tg-style-box tg-move-box';
  box.innerHTML = html;
  ov.appendChild(box);
  document.body.appendChild(ov);
  return ov;
}
function closeMt2Modal() {
  document.querySelectorAll('.mt2-ask-overlay').forEach(el => el.remove());
}

// ── Render principal ─────────────────────────────────────────────────────────
async function mt2Refresh() {
  const root = mt2Root();
  if (!root) return;
  mt2.status = await api.mtStatus();
  const s = mt2.status;

  if (!s.hasCreds || mt2.forceCreds) return renderMt2Creds(root);
  if (!s.authorized) return renderMt2Login(root, s);
  if (!s.cloudChat) return renderMt2ChatPicker(root, s);
  return renderMt2Files(root, s);
}

function renderMt2Creds(root) {
  root.innerHTML = `
    <div class="mt2-card">
      <div class="tg-style-title">${tgLucide('settings', 'tg-lucide-btn')} Conectar sua conta</div>
      <p class="maintenance-message">A Nuvem 2 usa <strong>sua conta</strong> do Telegram (não o bot) — você vê todos os seus chats e escolhe qual vira a nuvem.</p>
      <p class="maintenance-message">Usamos credenciais próprias do app — você não precisa configurar nada. Só preencha se quiser usar <strong>suas próprias</strong> credenciais do my.telegram.org (avançado).</p>
      <input type="text" id="mt2-apiid" class="tg-move-search" placeholder="api_id (opcional)" />
      <input type="text" id="mt2-apihash" class="tg-move-search" placeholder="api_hash (opcional)" style="margin-top:8px" />
      <button id="mt2-save-creds" class="tg-send-confirm">${mt2.forceCreds ? 'Salvar credenciais' : 'Usar credenciais próprias'}</button>
      ${mt2.forceCreds ? '<button id="mt2-creds-back" class="tg-send-confirm" style="margin-top:8px;background:rgba(255,255,255,.1)">Voltar</button>' : ''}
    </div>`;
  root.querySelector('#mt2-creds-back')?.addEventListener('click', () => { mt2.forceCreds = false; mt2Refresh(); });
  root.querySelector('#mt2-save-creds').onclick = async () => {
    const apiId = root.querySelector('#mt2-apiid').value.trim();
    const apiHash = root.querySelector('#mt2-apihash').value.trim();
    if (!apiId || !apiHash) { alert('Preencha api_id e api_hash'); return; }
    await api.mtSetCreds(apiId, apiHash);
    mt2.forceCreds = false;
    mt2Refresh();
  };
}

function renderMt2Login(root, s) {
  const me = s.me;
  root.innerHTML = `
    <div class="mt2-card mt2-login-card">
      <div class="mt2-login-title">Log in to TurboDown</div>
      <div class="mt2-login-sub">Escaneie o QR code com o app do Telegram</div>
      ${me ? `<p class="maintenance-message">Conectado como <strong>${esc(me.name)}</strong>${me.username ? ' (@' + esc(me.username) + ')' : ''} — sessão expirada, entre de novo.</p>` : ''}
      <div class="mt2-qr-live">
        <div class="mt2-qr-loading" id="mt2-qr-loading">Gerando QR code…</div>
        <img id="mt2-qr-live-img" class="mt2-qr-img" alt="QR Login" style="display:none" />
      </div>
      <p class="mt2-qr-steps-text">No celular: <b>Aparelhos conectados</b> → <b>Conectar aparelho</b> → aponte a câmera</p>
      <div class="mt2-login-or"><span>ou entre com seu número</span></div>
      <div class="mt2-phone-row">
        <input id="mt2-phone-input" type="tel" placeholder="+55 11 99999-9999" />
        <button id="mt2-phone-go" class="tg-send-confirm">Avançar</button>
      </div>
      <div class="mt2-login-links">
        <a href="#" id="mt2-qr-retry">gerar novo QR</a>
        <a href="#" id="mt2-edit-creds">trocar credenciais</a>
        <a href="#" id="mt2-logout">sair da conta</a>
      </div>
    </div>`;
  const img = root.querySelector('#mt2-qr-live-img');
  const loading = root.querySelector('#mt2-qr-loading');
  if (mt2.qrData && img) { img.src = mt2.qrData; img.style.display = ''; if (loading) loading.style.display = 'none'; }
  root.querySelector('#mt2-phone-go').onclick = startMt2PhoneLogin;
  root.querySelector('#mt2-phone-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') startMt2PhoneLogin(); });
  root.querySelector('#mt2-logout').onclick = async (e) => { e.preventDefault(); await api.mtLogout(); mt2.qrData = null; mt2.qrStarted = false; mt2Refresh(); };
  root.querySelector('#mt2-edit-creds').onclick = (e) => { e.preventDefault(); mt2.forceCreds = true; mt2Refresh(); };
  root.querySelector('#mt2-qr-retry').onclick = (e) => { e.preventDefault(); mt2.qrStarted = true; startMt2Login('qr'); };
  // QR começa sozinho — igual Telegram Web
  if (!mt2.qrStarted) { mt2.qrStarted = true; startMt2Login('qr'); }
}

async function startMt2Login(method) {
  mt2.mode = method;
  const r = await api.mtLogin(method);
  mt2.mode = null;
  if (r && r.success) {
    mt2.qrData = null; mt2.qrStarted = false;
    alert('✅ Conectado! Escolha qual chat será sua nuvem.');
    mt2Refresh();
    return;
  }
  if (r && r.message && !/cancelado/i.test(r.message)) alert('❌ ' + r.message);
}

async function startMt2PhoneLogin() {
  const inp = document.getElementById('mt2-phone-input');
  const v = inp ? inp.value.trim() : '';
  if (!v) { inp && inp.focus(); return; }
  const btn = document.getElementById('mt2-phone-go');
  if (btn) { btn.disabled = true; btn.textContent = '⏳…'; }
  // Para o fluxo de QR antes de iniciar o de telefone
  await api.mtCancelAsk();
  await api.mtLogout();
  mt2.qrData = null;
  await startMt2Login('phone');
  if (btn) { btn.disabled = false; btn.textContent = 'Avançar'; }
}
async function renderMt2ChatPicker(root, s) {
  root.innerHTML = `
    <div class="mt2-card">
      <div class="tg-style-title">${tgLucide('cloud', 'tg-lucide-btn')} Escolha a nuvem</div>
      <p class="maintenance-message">Conectado como <strong>${esc(s.me?.name || '')}</strong>. Selecione qual chat/grupo/canal será sua nuvem — o app indexa os arquivos dele.</p>
      <input id="mt2-chat-q" class="mt2-search" placeholder="🔍 Buscar chat..." style="width:100%;margin-bottom:10px" />
      <div id="mt2-chat-list" class="tg-move-grid"><p class="maintenance-message">Carregando chats…</p></div>
      <button id="mt2-logout2" class="tg-send-confirm" style="margin-top:10px;background:rgba(255,80,80,.15)">Trocar de conta</button>
    </div>`;
  root.querySelector('#mt2-logout2').onclick = async () => { await api.mtLogout(); mt2Refresh(); };
  const renderChats = (q) => {
    const list = root.querySelector('#mt2-chat-list');
    list.innerHTML = '';
    const qq = (q || '').toLowerCase();
    const shown = mt2.chats.filter(c => !qq || (c.title || '').toLowerCase().includes(qq) || (c.type || '').includes(qq));
    if (!shown.length) { list.innerHTML = '<p class="maintenance-message">Nenhum chat encontrado.</p>'; return; }
    shown.forEach(c => {
      const card = document.createElement('button');
      card.className = 'tg-move-card';
      const ico = c.type === 'channel' ? '📢' : c.type === 'group' ? '👥' : '👤';
      card.innerHTML = `<div class="tg-move-ico" style="font-size:22px">${ico}</div>
        <div class="tg-move-name"></div><div class="tg-move-sub"></div>`;
      card.querySelector('.tg-move-name').textContent = c.title;
      card.querySelector('.tg-move-sub').textContent = c.type + (c.unread ? ` • ${c.unread} não lidas` : '');
      card.onclick = async () => {
        card.disabled = true;
        await api.mtSetCloud(c);
        mt2Refresh();
      };
      list.appendChild(card);
    });
  };
  const qIn = root.querySelector('#mt2-chat-q');
  qIn.addEventListener('input', () => renderChats(qIn.value));
  const res = await api.mtListChats();
  const list = root.querySelector('#mt2-chat-list');
  if (!res || !res.success) { list.innerHTML = `<p class="maintenance-message">❌ ${esc(res && res.message || 'Falha ao listar chats')}</p>`; return; }
  mt2.chats = res.chats || [];
  if (!mt2.chats.length) { list.innerHTML = '<p class="maintenance-message">Nenhum chat encontrado.</p>'; return; }
  renderChats('');
}

async function renderMt2Files(root, s) {

  root.innerHTML = `

    <div class="mt2-cloud">

      <div class="mt2-cloud-head">

        <div class="mt2-cloud-id">

          <div class="mt2-cloud-title">${tgLucide('cloud', 'tg-lucide-btn')} <span id="mt2-chat-name"></span></div>

          <div class="mt2-cloud-sub" id="mt2-count">Carregando arquivos…</div>

        </div>

        <div class="mt2-cloud-actions">

          <button id="mt2-upload" class="mt2-btn-primary">${tgLucide('upload', 'tg-lucide-btn')} Enviar arquivos</button>

          <button id="mt2-refresh" class="btn-ghost btn-xs" title="Atualizar">${tgLucide('rotate-ccw', 'tg-lucide-btn')}</button>

          <button id="mt2-change-chat" class="btn-ghost btn-xs" title="Trocar chat">${tgLucide('settings', 'tg-lucide-btn')}</button>

          <button id="mt2-sync" class="btn-ghost btn-xs" title="Sincronizar pasta local">${tgLucide('hard-drive', 'tg-lucide-btn')}</button>

        </div>

      </div>

      <div class="mt2-sync-info" id="mt2-sync-info"></div>

      <div id="mt2-upload-bar" class="mt2-upload-bar hidden">

        <div class="mt2-upload-fill"></div>

        <span class="mt2-upload-txt"></span>

      </div>

      <div class="mt2-toolbar">

        <div class="mt2-search-wrap">${tgLucide('search', 'tg-lucide-btn')}<input id="mt2-q" class="mt2-search" placeholder="Filtrar arquivos..." /></div>

      </div>

      <div id="mt2-folders" class="mt2-folders"></div>

      <div id="mt2-selbar" class="mt2-selbar hidden">

        <span id="mt2-selcount" class="mt2-selcount"></span>

        <button id="mt2-sel-move" class="mt2-sel-btn">${tgLucide('folder-input', 'tg-lucide-btn')} Mover para…</button>

        <button id="mt2-sel-del" class="mt2-sel-btn mt2-sel-del">${tgLucide('trash-2', 'tg-lucide-btn')} Excluir</button>

        <button id="mt2-sel-clear" class="mt2-sel-btn">Limpar</button>

      </div>

      <div id="mt2-files" class="mt2-grid"></div>

    </div>`;

  const nameEl = root.querySelector('#mt2-chat-name');

  if (nameEl) nameEl.textContent = s.cloudChat?.title || 'Nuvem';

  root.querySelector('#mt2-refresh').onclick = () => { mt2.files = []; loadMt2Index(true); };

  root.querySelector('#mt2-change-chat').onclick = async () => { await api.mtSetCloud(null); mt2Refresh(); };

  root.querySelector('#mt2-upload').onclick = mt2UploadFiles;

  root.querySelector('#mt2-sync').onclick = mt2SyncToggle;

  loadMt2SyncInfo();

  const qInput = root.querySelector('#mt2-q');
  qInput.addEventListener('input', () => {
    mt2Shown = 200;
    clearTimeout(qInput._t);
    qInput._t = setTimeout(() => renderMt2FileRows(qInput.value.trim().toLowerCase()), 250);
  });

  root.querySelector('#mt2-sel-move').onclick = () => showMt2FolderPicker([...mt2.sel]);

  root.querySelector('#mt2-sel-del').onclick = mt2DeleteSelected;

  root.querySelector('#mt2-sel-clear').onclick = () => { mt2.sel.clear(); renderMt2FileRows(document.getElementById('mt2-q')?.value.trim().toLowerCase() || ''); };

  await loadMt2Folders();

  await loadMt2Index(false);

}



// ── Navegação em árvore: breadcrumb + cards de subpasta ──────────────────
const mt2Q = () => document.getElementById('mt2-q')?.value.trim().toLowerCase() || '';
function mt2FolderBelongs(fp, folder) {
  return fp === folder || (!!folder && fp.startsWith(folder + '/'));
}
function mt2Children() {
  const prefix = mt2.folder ? mt2.folder + '/' : '';
  const kids = new Set();
  const all = new Set([...(mt2.folders || []), ...mt2.files.map(f => String(f.folder || ''))]);
  all.forEach(fo => {
    if (!fo) return;
    if (mt2.folder === '') kids.add(fo.split('/')[0]);
    else if (fo.startsWith(prefix)) {
      const seg = fo.slice(prefix.length).split('/')[0];
      if (seg) kids.add(prefix + seg);
    }
  });
  return [...kids].sort((a, b) => a.localeCompare(b));
}
function mt2CountUnder(fp) {
  return mt2.files.filter(f => mt2FolderBelongs(String(f.folder || ''), fp)).length;
}
function renderFolderBar() {
  const bar = document.getElementById('mt2-folders');
  if (!bar) return;
  bar.innerHTML = '';
  // Breadcrumb: Nuvem › pasta › subpasta
  const crumbs = document.createElement('div');
  crumbs.className = 'mt2-crumbs';
  const mkCrumb = (label, path) => {
    const b = document.createElement('button');
    b.className = 'mt2-crumb' + (mt2.folder === path ? ' active' : '');
    b.textContent = label;
    b.onclick = () => { mt2.folder = path; mt2Shown = 200; renderFolderBar(); renderMt2FileRows(mt2Q()); };
    crumbs.appendChild(b);
  };
  mkCrumb('☁️ Nuvem', '');
  if (mt2.folder) {
    const segs = mt2.folder.split('/');
    segs.forEach((seg, i) => {
      const sep = document.createElement('span');
      sep.className = 'mt2-crumb-sep';
      sep.textContent = '›';
      crumbs.appendChild(sep);
      mkCrumb(seg, segs.slice(0, i + 1).join('/'));
    });
  }
  bar.appendChild(crumbs);
  // Cards das subpastas diretas
  const grid = document.createElement('div');
  grid.className = 'mt2-fcards';
  mt2Children().forEach(fp => {
    const card = document.createElement('button');
    card.className = 'mt2-folder-card';
    card.innerHTML = `<div class="mt2-fc-ico">📁</div><div class="mt2-fc-name"></div><div class="mt2-fc-count"></div>`;
    card.querySelector('.mt2-fc-name').textContent = fp.split('/').pop();
    card.querySelector('.mt2-fc-count').textContent = `${mt2CountUnder(fp)} item(ns)`;
    card.onclick = () => { mt2.folder = fp; mt2Shown = 200; renderFolderBar(); renderMt2FileRows(mt2Q()); };
    grid.appendChild(card);
  });
  // "+ Nova pasta" cria dentro da pasta atual
  const add = document.createElement('button');
  add.className = 'mt2-folder-card mt2-folder-add';
  add.innerHTML = `<div class="mt2-fc-ico">＋</div><div class="mt2-fc-name">Nova pasta</div><div class="mt2-fc-count"></div>`;
  add.onclick = async () => {
    const name = prompt('Nome da nova pasta:');
    if (!name || !name.trim()) return;
    const fp = (mt2.folder ? mt2.folder + '/' : '') + name.trim();
    await api.mtEnsureFolder(fp);
    mt2.folders = [...new Set([...(mt2.folders || []), fp])];
    renderFolderBar();
  };
  grid.appendChild(add);
  bar.appendChild(grid);
}

async function loadMt2Folders() {

  const r = await api.mtListFolders();

  mt2.folders = (r && r.folders) || [''];

  renderFolderBar();

  renderMt2FileRows(mt2Q());

}



async function loadMt2Index(force) {

  const cnt = document.getElementById('mt2-count');

  const r = await api.mtGetIndex(force);

  if (!r || !r.success) {

    if (cnt) cnt.textContent = '❌ ' + (r && r.message || 'Falha ao indexar');

    return;

  }

  mt2.files = r.files || [];

  mt2.sel = new Set([...mt2.sel].filter(id => mt2.files.some(f => f.id === id)));

  if (cnt) {

    const total = mt2.files.reduce((a, f) => a + (f.size || 0), 0);

    cnt.textContent = `${mt2.files.length} arquivo(s) • ${formatBytes(total)}`;

  }

  renderMt2FileRows(document.getElementById('mt2-q')?.value.trim().toLowerCase() || '');

}



// Paginação do grid (índice ilimitado — renderiza em lotes de 200)
let mt2Shown = 200;

function mt2Filtered(q) {

  return mt2.files.filter(f => {

    // Exato: dentro da pasta mostra só os arquivos dela (subpastas viram cards)
    if (String(f.folder || '') !== String(mt2.folder || '')) return false;

    if (!q) return true;

    return (f.fileName || '').toLowerCase().includes(q) || (f.folder || '').toLowerCase().includes(q);

  });

}



function renderMt2FileRows(q) {

  renderFolderBar();

  const grid = document.getElementById('mt2-files');

  const selbar = document.getElementById('mt2-selbar');

  if (!grid) return;

  const all = mt2Filtered(q);
  const files = all.slice(0, mt2Shown);

  if (selbar) {

    selbar.classList.toggle('hidden', !mt2.sel.size);

    const sc = document.getElementById('mt2-selcount');

    if (sc) sc.textContent = `${mt2.sel.size} selecionado(s)`;

  }

  grid.innerHTML = '';

  if (!all.length) {

    grid.innerHTML = `<div class="mt2-empty"><div class="mt2-empty-ico">☁️</div><p>${q || mt2.folder ? 'Nada encontrado aqui.' : 'Chat vazio — envie arquivos com o botão acima.'}</p></div>`;

    return;

  }

  files.forEach(f => {

    const fi = telegramFileIconSvg(f.fileName);

    const card = document.createElement('div');

    card.className = 'mt2-fcard' + (mt2.sel.has(f.id) ? ' sel' : '');

    card.innerHTML = `

      <div class="mt2-fcard-top">

        <span class="mt2-fcard-ico tg-file-badge tg-ico-${fi.cls || 'doc'}">${tgLucide(fi.icon, 'tg-lucide-btn')}</span>

        <input type="checkbox" class="mt2-fcard-check" ${mt2.sel.has(f.id) ? 'checked' : ''} title="Selecionar" />

      </div>

      <div class="mt2-fcard-name" title=""></div>

      <div class="mt2-fcard-meta"></div>

      <div class="mt2-fcard-acts">

        <button class="mt2-fact" data-act="dl" title="Baixar">${tgLucide('download', 'tg-lucide-btn')}</button>

        <button class="mt2-fact" data-act="mv" title="Mover de pasta">${tgLucide('folder-input', 'tg-lucide-btn')}</button>

        <button class="mt2-fact mt2-fact-del" data-act="del" title="Excluir">${tgLucide('trash-2', 'tg-lucide-btn')}</button>

      </div>`;

    card.querySelector('.mt2-fcard-name').textContent = f.fileName;

    card.querySelector('.mt2-fcard-meta').textContent = `${formatBytes(f.size)} • ${new Date(f.date).toLocaleDateString('pt-BR')}${f.folder ? ' • 📁' + f.folder : ''}`;

    const check = card.querySelector('.mt2-fcard-check');

    check.onclick = (e) => { e.stopPropagation(); mt2.sel.has(f.id) ? mt2.sel.delete(f.id) : mt2.sel.add(f.id); check.checked = mt2.sel.has(f.id); card.classList.toggle('sel', mt2.sel.has(f.id)); renderMt2SelBar(); };

    card.onclick = (e) => {

      if (e.target.closest('.mt2-fcard-acts, .mt2-fcard-check')) return;

      mt2.sel.has(f.id) ? mt2.sel.delete(f.id) : mt2.sel.add(f.id);

      check.checked = mt2.sel.has(f.id);

      card.classList.toggle('sel', mt2.sel.has(f.id));

      renderMt2SelBar();

    };

    card.querySelector('[data-act="dl"]').onclick = async (e) => {

      e.stopPropagation();

      const b = e.currentTarget; b.disabled = true;

      const r = await api.mtDownload(f.id, f.fileName);

      if (r && r.success) alert(`Salvo em: ${r.path}`);

      else if (!(r && r.canceled)) alert(r && r.message || 'Falha');

      b.disabled = false;

    };

    card.querySelector('[data-act="mv"]').onclick = (e) => { e.stopPropagation(); showMt2FolderPicker([f.id]); };

    card.querySelector('[data-act="del"]').onclick = async (e) => {

      e.stopPropagation();

      if (!confirm(`Excluir "${f.fileName}" do Telegram?`)) return;

      const b = e.currentTarget; b.disabled = true;

      const r = await api.mtDelete([f.id]);

      if (r && r.success) { mt2.sel.delete(f.id); loadMt2Index(true); } else alert(r && r.message || 'Falha');

      b.disabled = false;

    };

    grid.appendChild(card);

  });

  if (all.length > mt2Shown) {
    const more = document.createElement('button');
    more.className = 'btn-ghost mt2-show-more';
    more.textContent = `Mostrar mais (${all.length - mt2Shown} restantes)`;
    more.onclick = () => { mt2Shown += 200; renderMt2FileRows(q); };
    grid.appendChild(more);
  }

}



function renderMt2SelBar() {

  const selbar = document.getElementById('mt2-selbar');

  const sc = document.getElementById('mt2-selcount');

  if (!selbar || !sc) return;

  selbar.classList.toggle('hidden', !mt2.sel.size);

  sc.textContent = `${mt2.sel.size} selecionado(s)`;

}



async function mt2DeleteSelected() {

  const ids = [...mt2.sel];

  if (!ids.length) return;

  if (!confirm(`Excluir ${ids.length} arquivo(s) do Telegram?`)) return;

  const r = await api.mtDelete(ids);

  if (r && r.success) { mt2.sel.clear(); loadMt2Index(true); } else alert(r && r.message || 'Falha');

}



function showMt2FolderPicker(ids) {

  const ov = document.createElement('div');

  ov.className = 'tg-style-overlay';

  const box = document.createElement('div');

  box.className = 'tg-style-box tg-move-box';

  box.innerHTML = `<div class="tg-style-title">${tgLucide('folder-input', 'tg-lucide-btn')} Mover ${ids.length} arquivo(s) para:</div><div class="mt2-move-list"></div>`;

  const list = box.querySelector('.mt2-move-list');

  const folders = ['', ...(mt2.folders || []).filter(Boolean)];

  folders.forEach(fp => {

    const b = document.createElement('button');

    b.className = 'tg-send-dest mt2-move-dest';

    b.innerHTML = `${tgLucide(fp ? 'folder' : 'home', 'tg-lucide-btn')} <span>${fp ? esc(fp) : 'Sem pasta (raiz)'}</span>`;

    b.onclick = async () => {

      b.disabled = true;

      for (const id of ids) await api.mtSetFolder(id, fp);

      ov.remove();

      mt2.sel.clear();

      loadMt2Folders();

      renderMt2FileRows(document.getElementById('mt2-q')?.value.trim().toLowerCase() || '');

    };

    list.appendChild(b);

  });

  const nw = document.createElement('button');

  nw.className = 'tg-send-dest mt2-move-dest';

  nw.innerHTML = `${tgLucide('plus', 'tg-lucide-btn')} <span><i>Nova pasta…</i></span>`;

  nw.onclick = async () => {

    const name = prompt('Nome da nova pasta:');

    if (!name || !name.trim()) return;

    const fp = (mt2.folder ? mt2.folder + '/' : '') + name.trim();
    await api.mtEnsureFolder(fp);

    for (const id of ids) await api.mtSetFolder(id, fp);

    ov.remove(); mt2.sel.clear();

    loadMt2Folders();

    renderMt2FileRows(document.getElementById('mt2-q')?.value.trim().toLowerCase() || '');

  };

  list.appendChild(nw);

  ov.appendChild(box);

  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });

  document.body.appendChild(ov);

}



async function mt2UploadFiles() {

  const btn = document.getElementById('mt2-upload');

  const bar = document.getElementById('mt2-upload-bar');

  const picked = await api.mtPickFiles();

  if (!picked || !picked.success || !picked.filePaths || !picked.filePaths.length) return;

  if (btn) btn.disabled = true;

  if (bar) bar.classList.remove('hidden');

  const r = await api.mtUpload(picked.filePaths, '');

  if (btn) btn.disabled = false;

  if (bar) {

    const fill = bar.querySelector('.mt2-upload-fill');

    const txt = bar.querySelector('.mt2-upload-txt');

    if (fill) fill.style.width = '100%';

    if (txt) txt.textContent = r && r.success ? '✅ Enviado!' : '❌ ' + (r && r.message || 'Falha');

    setTimeout(() => bar.classList.add('hidden'), 1800);

  }

  if (r && r.success) loadMt2Index(true);

  else if (r && r.message) alert('❌ ' + r.message);

}



async function loadMt2SyncInfo() {
  const el = document.getElementById('mt2-sync-info');
  if (!el) return;
  const st = await api.mtSyncStatus();
  el.textContent = st && st.dir ? `📁 Pasta sincronizada: ${st.dir}` : '';
  el.title = st && st.dir ? st.dir : '';
}

async function mt2SyncToggle() {
  let st = await api.mtSyncStatus();
  if (!st || !st.dir) {
    const pick = await api.mtPickDir();
    if (!pick || !pick.success) return;
    await api.mtSetSyncDir(pick.dir);
    st = { dir: pick.dir };
  }
  const bar = document.getElementById('mt2-upload-bar');
  const fill = bar && bar.querySelector('.mt2-upload-fill');
  const txt = bar && bar.querySelector('.mt2-upload-txt');
  if (bar) { bar.classList.remove('hidden'); if (fill) fill.style.width = '0%'; if (txt) txt.textContent = '🔄 Sincronizando…'; }
  const r = await api.mtSyncNow();
  if (bar) {
    if (fill) fill.style.width = '100%';
    if (txt) txt.textContent = r && r.success
      ? `✅ Sync concluído — ${r.downloaded} baixado(s), ${r.uploaded} enviado(s)${r.errors && r.errors.length ? `, ${r.errors.length} erro(s)` : ''}`
      : '❌ ' + (r && r.message || 'Falha');
    setTimeout(() => bar.classList.add('hidden'), 4000);
  }
  if (r && r.success) loadMt2Index(true);
}

// Progresso de sincronização (main → renderer)
api.on && api.on('mtproto-sync-progress', (p) => {
  const bar = document.getElementById('mt2-upload-bar');
  if (!bar || !p) return;
  bar.classList.remove('hidden');
  const fill = bar.querySelector('.mt2-upload-fill');
  const txt = bar.querySelector('.mt2-upload-txt');
  if (fill) fill.style.width = Math.min(100, p.pct || 0) + '%';
  if (txt) txt.textContent = p.type === 'done' ? '✅ Concluído' : `${p.type === 'scan' ? '🔍' : '⬆'} ${p.name || ''} — ${p.pct || 0}%`;
});

// Progresso de upload (main → renderer)

api.on && api.on('mtproto-upload-progress', (p) => {

  const bar = document.getElementById('mt2-upload-bar');

  if (!bar) return;

  bar.classList.remove('hidden');

  const fill = bar.querySelector('.mt2-upload-fill');

  const txt = bar.querySelector('.mt2-upload-txt');

  if (fill && p.total) fill.style.width = Math.min(100, p.pct || 0) + '%';

  if (txt) txt.textContent = p.done2 ? `✅ ${p.file}` : `⬆ ${p.file} — ${p.pct || 0}%`;

});



// ── Alternância Bot ⇄ Conta ───────────────────────────────────────────────────
function mt2SetMode(mode) {
  const botBtn = document.getElementById('nuvem-mode-bot');
  const accBtn = document.getElementById('nuvem-mode-account');
  const botView = document.getElementById('nuvem-bot-view');
  const accView = document.getElementById('nuvem2-view');
  if (!botBtn || !accBtn || !botView || !accView) return;
  const isAcc = mode === 'account';
  botBtn.classList.toggle('active', !isAcc);
  accBtn.classList.toggle('active', isAcc);
  botView.classList.toggle('hidden', isAcc);
  accView.classList.toggle('hidden', !isAcc);
  if (isAcc) mt2Refresh();
}
document.getElementById('nuvem-mode-bot')?.addEventListener('click', () => mt2SetMode('bot'));
document.getElementById('nuvem-mode-account')?.addEventListener('click', () => mt2SetMode('account'));

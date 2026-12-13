'use strict';
// ===== Nuvem 2 — UI da conta de usuário (MTProto) =====
// Estados: credenciais → login (QR/telefone) → escolher chat → lista de arquivos

const mt2 = {
  status: null,
  chats: [],
  files: [],
  askResolver: null,
  forceCreds: false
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
      <div id="mt2-chat-list" class="tg-move-grid"><p class="maintenance-message">Carregando chats…</p></div>
      <button id="mt2-logout2" class="tg-send-confirm" style="margin-top:10px;background:rgba(255,80,80,.15)">Trocar de conta</button>
    </div>`;
  root.querySelector('#mt2-logout2').onclick = async () => { await api.mtLogout(); mt2Refresh(); };
  const res = await api.mtListChats();
  const list = root.querySelector('#mt2-chat-list');
  if (!res || !res.success) { list.innerHTML = `<p class="maintenance-message">❌ ${esc(res && res.message || 'Falha ao listar chats')}</p>`; return; }
  mt2.chats = res.chats || [];
  if (!mt2.chats.length) { list.innerHTML = '<p class="maintenance-message">Nenhum chat encontrado.</p>'; return; }
  list.innerHTML = '';
  mt2.chats.forEach(c => {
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
}

async function renderMt2Files(root, s) {
  root.innerHTML = `
    <div class="mt2-card">
      <div class="tg-style-title" style="display:flex;justify-content:space-between;align-items:center">
        <span>${tgLucide('cloud', 'tg-lucide-btn')} ${esc(s.cloudChat?.title || 'Nuvem')}</span>
        <span>
          <button id="mt2-refresh" class="btn-ghost btn-xs">↻ Atualizar</button>
          <button id="mt2-change-chat" class="btn-ghost btn-xs">Trocar chat</button>
        </span>
      </div>
      <p class="maintenance-message" id="mt2-count">Carregando arquivos…</p>
      <div id="mt2-search" class="tg-move-search" style="display:none">
        <input type="text" id="mt2-q" class="tg-move-search" placeholder="${tgLucide('search', 'tg-lucide-btn')} Filtrar arquivos..." style="width:100%" />
      </div>
      <div id="mt2-files" class="telegram-files-list"></div>
    </div>`;
  root.querySelector('#mt2-refresh').onclick = () => { mt2.files = []; renderMt2Files(root, s); loadMt2Index(true); };
  root.querySelector('#mt2-change-chat').onclick = async () => { await api.mtSetCloud(null); mt2Refresh(); };
  const q = root.querySelector('#mt2-q');
  q && q.addEventListener('input', () => renderMt2FileRows(q.value.trim().toLowerCase()));
  await loadMt2Index(false);
}

async function loadMt2Index(force) {
  const cnt = document.getElementById('mt2-count');
  const list = document.getElementById('mt2-files');
  const searchBox = document.getElementById('mt2-search');
  const r = await api.mtGetIndex(force);
  if (!r || !r.success) {
    if (cnt) cnt.textContent = '❌ ' + (r && r.message || 'Falha ao indexar');
    return;
  }
  mt2.files = r.files || [];
  if (cnt) cnt.textContent = `${mt2.files.length} arquivo(s) de mídia no chat`;
  if (searchBox) searchBox.style.display = mt2.files.length ? '' : 'none';
  renderMt2FileRows('');
}

function renderMt2FileRows(q) {
  const list = document.getElementById('mt2-files');
  if (!list) return;
  list.innerHTML = '';
  const files = mt2.files.filter(f => !q || (f.fileName || '').toLowerCase().includes(q));
  if (!files.length) {
    list.innerHTML = `<div class="tg-empty-state"><p class="maintenance-message" style="margin:0">${q ? 'Nada encontrado.' : 'Nenhuma mídia nesse chat.'}</p></div>`;
    return;
  }
  files.forEach(f => {
    const row = document.createElement('div');
    row.className = 'telegram-file-row';
    const icon = document.createElement('span');
    icon.className = 'telegram-file-icon tg-file-badge tg-ico-doc';
    icon.innerHTML = tgLucide(telegramFileIconSvg(f.fileName).icon);
    const info = document.createElement('div');
    info.className = 'telegram-file-info';
    const name = document.createElement('div');
    name.className = 'telegram-file-name';
    name.textContent = f.fileName;
    name.title = f.fileName;
    const meta = document.createElement('div');
    meta.className = 'telegram-file-meta';
    meta.textContent = `${formatBytes(f.size)} • ${new Date(f.date).toLocaleDateString('pt-BR')}`;
    info.append(name, meta);
    const acts = document.createElement('div');
    acts.className = 'tg-row-acts';
    const dl = tgActBtn('download', 'Baixar', async (e) => {
      const b = e.currentTarget; b.disabled = true;
      const r = await api.mtDownload(f.id, f.fileName);
      if (r && r.success) alert(`Salvo em: ${r.path}`);
      else if (!(r && r.canceled)) alert(r && r.message || 'Falha');
      b.disabled = false;
    }, 'telegram-file-dl');
    acts.appendChild(dl);
    row.append(icon, info, acts);
    list.appendChild(row);
  });
}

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

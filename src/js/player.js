// ===== Módulo: Player de música (rodapé fp-bar) =====
// Controla YouTube Music e YouTube via executeJavaScript.
// Depende de: FP_SELS (js/player-selectors.js), switchTab e fpDismissed (renderer.js)

// ===== Meta da música: capa + cor dominante pro dashboard =====
let lastDashColor = '';
let navTinted = false;
let lastTintRgb = null;
function clearNavTint() {
  if (!navTinted) return;
  navTinted = false;
  const sidebar = document.getElementById('sidebar');
  if (sidebar) {
    sidebar.style.background = '';
    sidebar.style.borderRightColor = '';
  }
  const titlebar = document.getElementById('titlebar');
  if (titlebar) {
    titlebar.style.background = '';
    titlebar.style.borderBottomColor = '';
  }
  const urlBar = document.getElementById('url-bar');
  if (urlBar) urlBar.style.background = '';
  clearYoutubeTint();
}

// Tinge o fundo da própria página do YouTube (dentro do webview): cor escura
// derivada da capa no background + uma camada de tinta sutil sobre tudo.
function applyYoutubeTint(sr, sg, sb) {
  const wv = fpWv();
  if (!wv || !wv.executeJavaScript) return;
  const k = tintIntensity() / 60;
  const dk = (v) => Math.round(v * 0.22);
  const bg = `rgb(${dk(sr)},${dk(sg)},${dk(sb)})`;
  const a = Math.min(0.16, 0.10 * k).toFixed(3);
  wv.executeJavaScript(`(() => {
    const bg = '${bg}';
    let st = document.getElementById('td-yt-tint');
    const css = 'html{color-scheme:dark;background:' + bg + '!important}' +
      'body,ytd-app{color:#f1f1f1}' +
      ':root{--yt-spec-text-primary:#f1f1f1!important;--yt-spec-text-secondary:#adadad!important;--yt-spec-text-disabled:#8a8a8a!important}' +
      'ytd-app ytd-rich-item-renderer #video-title,' +
      'ytd-watch-metadata yt-formatted-string,' +
      'ytd-comment-thread-renderer #content-text,' +
      'ytd-comment-view-model #content-text,' +
      '#content-text,' +
      'ytd-channel-name a,' +
      'yt-chip-cloud-chip-renderer yt-chip-cloud-chip-renderer,' +
      'h1,ytd-watch-metadata #title{color:#f1f1f1!important}' +
      'ytd-app,#background,ytd-browse{background-color:' + bg + '!important}';
    if (!st) { st = document.createElement('style'); st.id = 'td-yt-tint'; document.documentElement.appendChild(st); }
    st.textContent = css;
    let ov = document.getElementById('td-yt-tint-ov');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'td-yt-tint-ov';
      ov.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483000;transition:background .5s';
      document.documentElement.appendChild(ov);
    }
    ov.style.background = 'rgba(${sr},${sg},${sb},${a})';
  })()`, true).catch(() => {});
}

function clearYoutubeTint() {
  const wv = fpWv();
  if (!wv || !wv.executeJavaScript) return;
  wv.executeJavaScript(`(() => {
    document.getElementById('td-yt-tint')?.remove();
    document.getElementById('td-yt-tint-ov')?.remove();
  })()`, true).catch(() => {});
}
// Cor estável derivada da URL da capa — fallback quando a imagem não pode
// ser lida via canvas (CORS) ou falha ao carregar.
function hashTintColor(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const hue = h % 360, s = 0.62, l = 0.55;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (hue < 60) { r = c; g = x; }
  else if (hue < 120) { r = x; g = c; }
  else if (hue < 180) { g = c; b = x; }
  else if (hue < 240) { g = x; b = c; }
  else if (hue < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

// Intensidade do tinte configurável em Ajustes → Aparência (0-100, padrão 60)
function tintIntensity() {
  try { return Math.min(100, Math.max(0, parseInt(localStorage.getItem('td-tint-intensity') || '60', 10))); }
  catch (e) { return 60; }
}

function applyCoverTint(sr, sg, sb) {
  lastTintRgb = [sr, sg, sb];
  const k = tintIntensity() / 60;
  const hero = document.querySelector('.dash-hero');
  if (hero) hero.style.background = `linear-gradient(135deg, rgba(${sr},${sg},${sb},${Math.min(.7, .45 * k)}), rgba(${sb},${sr},${sg},${Math.min(.5, .3 * k)}), rgba(${sg},${sb},${sr},${Math.min(.45, .24 * k)}))`;
  document.documentElement.style.setProperty('--dash-glow', `rgba(${sr},${sg},${sb},${Math.min(.8, .5 * k)})`);
  // Sidebar assume a cor da capa enquanto a música toca
  const sidebar = document.getElementById('sidebar');
  if (sidebar && fpPlayingNow !== false) {
    navTinted = true;
    sidebar.style.background = `linear-gradient(180deg, rgba(${sr},${sg},${sb},${Math.min(.9, .68 * k)}), rgba(${sr},${sg},${sb},${Math.min(.7, .45 * k)}) 45%, rgba(10,10,22,.5))`;
    sidebar.style.borderRightColor = '';
  }
  const titlebar = document.getElementById('titlebar');
  if (titlebar && fpPlayingNow !== false) {
    navTinted = true;
    titlebar.style.background = `linear-gradient(90deg, rgba(${sr},${sg},${sb},${Math.min(.75, .5 * k)}), rgba(${sr},${sg},${sb},${Math.min(.55, .3 * k)}) 55%, rgba(10,10,22,.45))`;
    titlebar.style.borderBottomColor = '';
  }
  // Barra de URL da página do YouTube também assume a cor da capa
  const urlBar = document.getElementById('url-bar');
  if (urlBar && fpPlayingNow !== false) {
    navTinted = true;
    urlBar.style.background = `linear-gradient(90deg, rgba(${sr},${sg},${sb},${Math.min(.6, .38 * k)}), rgba(${sr},${sg},${sb},${Math.min(.4, .22 * k)}) 60%, rgba(10,10,22,.35))`;
  }
  if (fpPlayingNow !== false) applyYoutubeTint(sr, sg, sb);
}

function applyDominantColor(imgUrl) {
  if (!imgUrl || imgUrl === lastDashColor) return;
  lastDashColor = imgUrl;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 24;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 24, 24);
      const d = ctx.getImageData(0, 0, 24, 24).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        // ignora pixels muito escuros/quase brancos
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum > 30 && lum < 235) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      }
      if (!n) { const [hr, hg, hb] = hashTintColor(imgUrl); applyCoverTint(hr, hg, hb); return; }
      r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
      // satura um pouco pra ficar vibrante
      const f = 1.35;
      applyCoverTint(
        Math.min(255, Math.round(r * f)),
        Math.min(255, Math.round(g * f)),
        Math.min(255, Math.round(b * f))
      );
    } catch (e) {
      const [hr, hg, hb] = hashTintColor(imgUrl);
      applyCoverTint(hr, hg, hb);
    }
  };
  img.onerror = () => {
    const [hr, hg, hb] = hashTintColor(imgUrl);
    applyCoverTint(hr, hg, hb);
  };
  img.src = imgUrl;
}

const FP_META_YT_JS = FP_SELS.ytMeta;

async function pollMusicMeta() {
  const ytWv = document.getElementById('youtube-player');
  if (!ytWv) return;
  try {
    let meta = await fpExec(FP_META_YT_JS, ytWv);
    // YouTube Music não tem ?v= na URL — o ytMeta volta sem capa/título;
    // cai pro meta da player bar (ytmusic-player-bar).
    if ((!meta || (!meta.cover && !meta.title)) && FP_SELS.ytmMeta) {
      const ym = await fpExec(FP_SELS.ytmMeta, ytWv);
      if (ym && (ym.cover || ym.title)) {
        meta = { ...(meta || {}), cover: ym.cover || (meta && meta.cover) || '', title: ym.title || (meta && meta.title) || '', artist: ym.artist || (meta && meta.artist) || '' };
      }
    }
    if (meta && (meta.title || meta.artist)) {
      const fpTitle = document.getElementById('fp-title');
      const fpArtist = document.getElementById('fp-artist');
      if (fpTitle && meta.title) fpTitle.textContent = meta.title;
      if (fpArtist) fpArtist.textContent = meta.artist || '';
      if (meta.title) document.title = `TurboDown — ${meta.title}`;
    }
    if (meta && meta.cover) {
      lastFpCover = meta.coverHQ || meta.cover;
      const fpCover = document.getElementById('fp-cover');
      if (fpCover && fpCover.dataset.src !== meta.cover) {
        fpCover.dataset.src = meta.cover;
        fpCover.src = meta.cover;
        applyPlayerColor(meta.cover);
      }
      const reopenCover = document.getElementById('fp-reopen-cover');
      if (reopenCover && reopenCover.dataset.src !== lastFpCover) {
        reopenCover.dataset.src = lastFpCover;
        reopenCover.src = lastFpCover;
        reopenCover.classList.remove('hidden');
        document.getElementById('fp-reopen')?.classList.add('has-cover');
      }
      // Card "Agora tocando" no dashboard — capa em alta qualidade
      const dnp = document.getElementById('dash-nowplaying');
      if (dnp) {
        dnp.classList.remove('hidden');
        const dnpCover = document.getElementById('dnp-cover');
        const hq = meta.coverHQ || meta.cover;
        if (dnpCover && dnpCover.dataset.src !== hq) {
          dnpCover.dataset.src = hq;
          dnpCover.onerror = () => { if (meta.cover && dnpCover.src !== meta.cover) dnpCover.src = meta.cover; };
          dnpCover.src = hq;
        }
        const dnpT = document.getElementById('dnp-title');
        const dnpA = document.getElementById('dnp-artist');
        if (dnpT && meta.title) dnpT.textContent = meta.title;
        if (dnpA) dnpA.textContent = meta.artist || '';
      }
      applyDominantColor(meta.cover);
      syncDashHero();
    }
    // Bridge para a UI React: expõe metadados da faixa via CustomEvent
    window.dispatchEvent(new CustomEvent('td-nowplaying', {
      detail: {
        title: meta.title || '',
        artist: meta.artist || '',
        cover: meta.cover || '',
        coverHQ: meta.coverHQ || ''
      }
    }));
  } catch (e) { /* webview ocupado */ }
}
setInterval(() => { if (!document.hidden) pollMusicMeta(); }, 5000);
pollMusicMeta();

// O tinte injetado some em reload/navegação full do YouTube — reaplica
fpWv()?.addEventListener?.('did-stop-loading', () => {
  if (navTinted && lastTintRgb) applyYoutubeTint(lastTintRgb[0], lastTintRgb[1], lastTintRgb[2]);
});

// ── Player funcional: controla o <video> do YouTube ──
let fpSrc = null; // 'yt' | null — fonte ativa (só YouTube agora)
function fpWv() {
  return document.getElementById('youtube-player');
}
function fpExec(js, wvOverride) {
  const wv = wvOverride || fpWv();
  if (!wv) return Promise.resolve(null);
  // Timeout: executeJavaScript pendurado não pode travar o poll.
  return Promise.race([
    wv.executeJavaScript(js, true).catch(() => null),
    new Promise(r => setTimeout(() => r(null), 2500))
  ]);
}
function fpFmt(s) {
  s = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
async function fpToggle() {
  await fpExec(`(() => { const v = ${FP_SELS.video}; if (v) v.paused ? v.play() : v.pause(); })()`);
}
async function fpSeek(frac) {
  await fpExec(`(() => { const v = ${FP_SELS.video}; if (v && v.duration) v.currentTime = v.duration * ${frac}; })()`);
}
document.querySelector('.fp-disc-wrap')?.addEventListener('click', () => switchTab('home'));
document.getElementById('dash-nowplaying')?.addEventListener('click', () => switchTab('home'));

// ── Letra da música (LRCLIB) ──
const fpLyricsBtn = document.getElementById('fp-lyrics');
const fpLyricsModal = document.getElementById('fp-lyrics-modal');
const fpLyricsBody = document.getElementById('fp-lyrics-body');
const fpLyricsTitle = document.getElementById('fp-lyrics-title');
function stripLrc(s) {
  return s.split('\n').map(l => l.replace(/^\[\d+:[\d.]+\]\s?/, '')).join('\n').trim();
}
fpLyricsBtn?.addEventListener('click', async () => {
  if (!fpLyricsModal) return;
  fpLyricsModal.classList.remove('hidden');
  const title = (document.getElementById('fp-title')?.textContent || '').trim();
  const artistRaw = (document.getElementById('fp-artist')?.textContent || '').trim();
  const artist = artistRaw.split('•')[0].split('-')[0].trim();
  fpLyricsTitle.textContent = title || 'Letra';
  fpLyricsBody.textContent = 'Buscando letra...';
  if (!title) { fpLyricsBody.textContent = 'Nenhuma música tocando.'; return; }
  try {
    const url = `https://lrclib.net/api/get?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('not found');
    const data = await res.json();
    const lyrics = data.plainLyrics || (data.syncedLyrics ? stripLrc(data.syncedLyrics) : '');
    fpLyricsBody.textContent = lyrics || 'Letra não encontrada.';
  } catch (e) {
    fpLyricsBody.textContent = 'Letra não encontrada para esta música.';
  }
});
document.getElementById('fp-lyrics-close')?.addEventListener('click', () => fpLyricsModal?.classList.add('hidden'));
fpLyricsModal?.addEventListener('click', (e) => { if (e.target === fpLyricsModal) fpLyricsModal.classList.add('hidden'); });
document.getElementById('fp-play')?.addEventListener('click', fpToggle);
document.getElementById('fp-prev')?.addEventListener('click', () => {
  fpExec(`${FP_SELS.prev}?.click()`);
});
document.getElementById('fp-next')?.addEventListener('click', () => {
  fpExec(`${FP_SELS.next}?.click()`);
});
document.getElementById('fp-shuffle')?.addEventListener('click', function () {
  fpExec(`${FP_SELS.shuffle}?.click()`);
  this.classList.toggle('active');
});
document.getElementById('fp-repeat')?.addEventListener('click', function () {
  fpExec(`${FP_SELS.repeat}?.click()`);
  this.classList.toggle('active');
});
// Temas do player — cicla e persiste (0-5 = cores, t = transparente)
const FP_THEMES = ['fp-theme-0','fp-theme-1','fp-theme-2','fp-theme-3','fp-theme-4','fp-theme-5','fp-theme-t'];
function syncFpReopenColor() {
  const reopen = document.getElementById('fp-reopen');
  const bar = document.getElementById('fp-bar');
  if (!reopen || !bar) return;
  const cs = getComputedStyle(bar);
  const a = cs.getPropertyValue('--fp-accent').trim() || '#7ab8ff';
  const a2 = cs.getPropertyValue('--fp-accent2').trim() || '#a78bfa';
  reopen.style.background = `linear-gradient(135deg, ${a}, ${a2})`;
  reopen.style.boxShadow = `0 6px 20px ${a}66, 0 2px 8px rgba(0,0,0,.4)`;
}
function fpSetTheme(name) {
  const bar = document.getElementById('fp-bar');
  if (!bar) return;
  FP_THEMES.forEach(c => bar.classList.remove(c));
  bar.classList.add(name);
  syncFpReopenColor();
  try { localStorage.setItem('td-fp-theme', name); } catch (e) {}
}
document.getElementById('fp-theme')?.addEventListener('click', function () {
  const bar = document.getElementById('fp-bar');
  const cur = FP_THEMES.findIndex(c => bar.classList.contains(c));
  fpSetTheme(FP_THEMES[(cur + 1) % FP_THEMES.length]);
});
(function () {
  try {
    const t = localStorage.getItem('td-fp-theme');
    if (t && FP_THEMES.includes(t)) fpSetTheme(t);
  } catch (e) {}
})();
// Posição do player — cicla rodapé → topo → esquerda → direita
const FP_POS = ['bottom', 'top', 'left', 'right'];
const FP_POS_LABELS = { bottom: 'Rodapé', top: 'Topo', left: 'Esquerda', right: 'Direita' };
function fpSetPos(p) {
  const bar = document.getElementById('fp-bar');
  const reopen = document.getElementById('fp-reopen');
  if (!bar) return;
  FP_POS.forEach(c => {
    bar.classList.remove('fp-pos-' + c);
    reopen?.classList.remove('fp-pos-' + c);
    document.body.classList.remove('fp-pos-' + c);
  });
  bar.classList.add('fp-pos-' + p);
  reopen?.classList.add('fp-pos-' + p);
  document.body.classList.add('fp-pos-' + p);
  const btn = document.getElementById('fp-pos');
  if (btn) btn.title = `Posição: ${FP_POS_LABELS[p]} — clique p/ trocar`;
  try { localStorage.setItem('td-fp-pos', p); } catch (e) {}
}
document.getElementById('fp-pos')?.addEventListener('click', function () {
  const bar = document.getElementById('fp-bar');
  const cur = FP_POS.findIndex(p => bar.classList.contains('fp-pos-' + p));
  fpSetPos(FP_POS[(Math.max(0, cur) + 1) % FP_POS.length]);
});
(function () {
  try {
    const p = localStorage.getItem('td-fp-pos');
    if (p && FP_POS.includes(p)) fpSetPos(p);
    else fpSetPos('bottom');
  } catch (e) { fpSetPos('bottom'); }
})();

// Progresso: vertical nas posições laterais, horizontal embaixo/ topo
document.querySelector('.fp-progress')?.addEventListener('click', (e) => {
  const bar = document.getElementById('fp-bar');
  const vert = bar && (bar.classList.contains('fp-pos-left') || bar.classList.contains('fp-pos-right'));
  const r = e.currentTarget.getBoundingClientRect();
  const frac = vert
    ? Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))
    : Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  fpSeek(frac);
});

// Volume + mudo
const fpVol = document.getElementById('fp-vol');
const fpMute = document.getElementById('fp-mute');
fpVol?.addEventListener('input', () => {
  fpExec(`(() => { const v = ${FP_SELS.video}; if (v) { v.volume = ${fpVol.value / 100}; v.muted = false; } })()`);
});
fpMute?.addEventListener('click', function () {
  fpExec(`(() => { const v = ${FP_SELS.video}; if (v) v.muted = !v.muted; return v ? v.muted : null; })()`)
    .then(m => { if (m !== null) syncMuteIcon(!!m); });
});
function syncMuteIcon(muted) {
  document.querySelectorAll('.fp-vol-waves').forEach(el => el.style.display = muted ? 'none' : '');
  document.querySelectorAll('.fp-vol-x').forEach(el => el.style.display = muted ? '' : 'none');
}

// Cor customizada do player
const fpColorBtn = document.getElementById('fp-color');
const fpColorInput = document.getElementById('fp-color-input');
fpColorBtn?.addEventListener('click', () => fpColorInput?.click());
fpColorInput?.addEventListener('input', () => {
  const hex = fpColorInput.value;
  const bar = document.getElementById('fp-bar');
  if (!bar) return;
  // accent2 = versão mais clara do accent
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) + 60), g = Math.min(255, ((n >> 8) & 255) + 60), b = Math.min(255, (n & 255) + 60);
  const c2 = `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
  bar.style.setProperty('--fp-accent', hex);
  bar.style.setProperty('--fp-accent2', c2);
  syncFpReopenColor();
  try { localStorage.setItem('td-fp-custom', hex); } catch (e) {}
});
(function () {
  try {
    const c = localStorage.getItem('td-fp-custom');
    if (c) {
      const bar = document.getElementById('fp-bar');
      const n = parseInt(c.slice(1), 16);
      const r = Math.min(255, ((n >> 16) & 255) + 60), g = Math.min(255, ((n >> 8) & 255) + 60), b = Math.min(255, (n & 255) + 60);
      if (bar) {
        bar.style.setProperty('--fp-accent', c);
        bar.style.setProperty('--fp-accent2', `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`);
        syncFpReopenColor();
      }
    }
  } catch (e) {}
})();
// Trocar de tema limpa a cor customizada
const _fpThemeBtn = document.getElementById('fp-theme');
_fpThemeBtn?.addEventListener('click', () => {
  const bar = document.getElementById('fp-bar');
  bar?.style.removeProperty('--fp-accent');
  bar?.style.removeProperty('--fp-accent2');
  syncFpReopenColor();
  try { localStorage.removeItem('td-fp-custom'); } catch (e) {}
}, true);

// Cor dominante da capa → accent do player (se não houver cor custom)
let lastFpColorSrc = '';
function applyPlayerColor(imgUrl) {
  if (!imgUrl || imgUrl === lastFpColorSrc) return;
  lastFpColorSrc = imgUrl;
  try { if (localStorage.getItem('td-fp-custom')) return; } catch (e) {}
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 24;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 24, 24);
      const d = ctx.getImageData(0, 0, 24, 24).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum > 30 && lum < 235) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      }
      if (!n) return;
      r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
      const hex = `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
      const bar = document.getElementById('fp-bar');
      if (!bar) return;
      const r2 = Math.min(255, r + 60), g2 = Math.min(255, g + 60), b2 = Math.min(255, b + 60);
      bar.style.setProperty('--fp-accent', hex);
      bar.style.setProperty('--fp-accent2', `#${((r2 << 16) | (g2 << 8) | b2).toString(16).padStart(6, '0')}`);
      syncFpReopenColor();
    } catch (e) {}
  };
  img.src = imgUrl;
}

// Atalhos de teclado do player (quando o app está com foco)
document.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (['input', 'textarea', 'select'].includes(tag) || e.ctrlKey || e.altKey || e.metaKey) return;
  const bar = document.getElementById('fp-bar');
  if (!bar || bar.classList.contains('hidden')) return;
  if (e.code === 'Space') { e.preventDefault(); fpToggle(); }
  else if (e.code === 'ArrowRight') { e.preventDefault(); fpSeekBy(5); }
  else if (e.code === 'ArrowLeft') { e.preventDefault(); fpSeekBy(-5); }
  else if (e.code === 'ArrowUp') { e.preventDefault(); fpVolBump(0.05); }
  else if (e.code === 'ArrowDown') { e.preventDefault(); fpVolBump(-0.05); }
  else if (e.key === 'm' || e.key === 'M') fpMute?.click();
});
function fpSeekBy(sec) {
  fpExec(`(() => { const v = ${FP_SELS.video}; if (v && v.duration) v.currentTime = Math.min(v.duration, Math.max(0, v.currentTime + ${sec})); })()`);
}
function fpVolBump(d) {
  if (!fpVol) return;
  fpVol.value = Math.min(100, Math.max(0, parseInt(fpVol.value, 10) + Math.round(d * 100)));
  fpVol.dispatchEvent(new Event('input'));
}

// ── SponsorBlock: pula trechos de patrocínio/intros no YouTube ──
let sbEnabled = true;
let sbEnabledAt = 0;
let sbVideoId = '';
let sbSegments = [];
let sbLoading = false;
function ytVideoIdFromUrl(u) {
  try {
    const url = new URL(u);
    const v = url.searchParams.get('v');
    if (v) return v;
    const m = url.pathname.match(/\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  } catch { return ''; }
}
function refreshSbEnabled() {
  if (Date.now() - sbEnabledAt < 30000) return;
  sbEnabledAt = Date.now();
  api.getSponsorblock?.().then(v => { sbEnabled = v !== false; }).catch(() => {});
}
function loadSbSegments(vid) {
  if (sbLoading || !vid || !api.sponsorblockSegments) return;
  sbLoading = true;
  api.sponsorblockSegments(vid)
    .then(r => { sbSegments = (r && r.segments) || []; })
    .catch(() => { sbSegments = []; })
    .finally(() => { sbLoading = false; });
}

// Poll 1s: estado do vídeo → barra + progresso + play/pause
// Verifica YouTube Music e YouTube — prefere o que está tocando
const FP_STATE_JS = `(() => { const v = ${FP_SELS.video}; if (!v || !v.duration) return null; return { paused: v.paused, t: v.currentTime, d: v.duration }; })()`;
let fpPlayingNow = false;
let lastFpCover = '';
function syncDashHero() {
  const hc = document.getElementById('dash-hero-cover');
  if (!hc) return;
  const on = fpPlayingNow && !!lastFpCover;
  if (on && hc.dataset.src !== lastFpCover) {
    hc.dataset.src = lastFpCover;
    hc.style.backgroundImage = `url(${lastFpCover})`;
  }
  hc.classList.toggle('on', on);
  document.body.classList.toggle('dash-cover-on', on);
  document.getElementById('dash-nowplaying')?.classList.toggle('playing', on);
  const hero = document.querySelector('.dash-hero');
  if (hero) hero.style.background = on ? 'transparent' : '';
}
// Cadência adaptativa: 1s tocando, 3s idle, 5s com a janela oculta — o exec
// no webview do YouTube é o poll mais caro do app.
let fpNextRun = 0;
setInterval(async () => {
  const cadence = document.hidden ? 5000 : (fpPlayingNow ? 1000 : 3000);
  if (Date.now() < fpNextRun) return;
  fpNextRun = Date.now() + cadence;
  const bar = document.getElementById('fp-bar');
  if (!bar) return;
  const ytWv = document.getElementById('youtube-player');
  const st = await fpExec(FP_STATE_JS, ytWv);
  fpSrc = st ? 'yt' : null;
  fpPlayingNow = !!(st && !st.paused);
  // Parou de tocar (pausado ou sem vídeo) → sidebar volta ao normal;
  // ao retomar, reaplica a última cor calculada (o dedup por capa
  // impediria um novo cálculo).
  if (!fpPlayingNow) clearNavTint();
  else if (!navTinted && lastTintRgb) applyCoverTint(lastTintRgb[0], lastTintRgb[1], lastTintRgb[2]);
  document.getElementById('fp-reopen')?.classList.toggle('playing', fpPlayingNow);
  syncDashHero();
  if (!st) {
    fpDismissed = false;
    document.getElementById('dash-nowplaying')?.classList.add('hidden');
    sbVideoId = '';
    sbSegments = [];
    return;
  }
  // SponsorBlock: detecta o vídeo e pula trechos marcados
  refreshSbEnabled();
  const sbVid = ytWv ? ytVideoIdFromUrl(ytWv.getURL()) : '';
  if (sbVid && sbVid !== sbVideoId) {
    sbVideoId = sbVid;
    sbSegments = [];
    loadSbSegments(sbVid);
  }
  if (sbEnabled && sbSegments.length && !st.paused) {
    const seg = sbSegments.find(s => st.t >= s[0] - 0.25 && st.t < s[1]);
    if (seg) {
      fpExec(`(() => { const v = ${FP_SELS.video}; if (v) v.currentTime = ${seg[1] + 0.15}; })()`);
      console.log('[sponsorblock] pulando trecho', seg);
    }
  }
  // vídeo do YouTube Music tocando → garante a barra visível (se não minimizada)
  if (bar.classList.contains('hidden') && !fpDismissed) {
    bar.classList.remove('hidden');
    document.body.classList.add('fp-visible');
    document.getElementById('fp-reopen')?.classList.add('hidden');
  }
  const fill = document.getElementById('fp-progress-fill');
  if (fill) {
    const pct = Math.min(100, (st.t / st.d) * 100);
    const vert = bar.classList.contains('fp-pos-left') || bar.classList.contains('fp-pos-right');
    fill.style.width = vert ? '100%' : `${pct}%`;
    fill.style.height = vert ? `${pct}%` : '';
  }
  const cur = document.getElementById('fp-cur'), dur = document.getElementById('fp-dur');
  if (cur) cur.textContent = fpFmt(st.t);
  if (dur) dur.textContent = fpFmt(st.d);
  const icoPlay = document.getElementById('fp-ico-play');
  const icoPause = document.getElementById('fp-ico-pause');
  if (icoPlay && icoPause) {
    icoPlay.style.display = st.paused ? '' : 'none';
    icoPause.style.display = st.paused ? 'none' : '';
  }
  document.querySelector('.fp-disc-wrap')?.classList.toggle('playing', !st.paused);
  bar.classList.toggle('playing', !st.paused);
  // Sincroniza volume/mudo do YouTube Music ↔ player em tempo real
  fpExec(`(() => { const v = ${FP_SELS.video}; if (!v) return null; return { muted: v.muted, vol: Math.round(v.volume * 100) }; })()`)
    .then(s => {
      if (s === null) return;
      syncMuteIcon(!!s.muted);
      if (fpVol && document.activeElement !== fpVol && String(fpVol.value) !== String(s.vol)) fpVol.value = s.vol;
    });
}, 1000);

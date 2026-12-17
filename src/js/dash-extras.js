// ===== Dashboard Glass/Clássica: mini-player, sparkline, orbes, modo foco =====
// Depende de: FP_SELS (player-selectors.js), fpExec (player.js), loadHistory (renderer.js)
(function () {
  'use strict';

  const dash = document.getElementById('tab-dashboard');
  if (!dash) return;

  const $ = (id) => document.getElementById(id);
  const wv = () => $('youtube-player');
  const exec = (js) => {
    const w = wv();
    if (!w?.executeJavaScript) return Promise.resolve(null);
    return Promise.race([
      w.executeJavaScript(js, true).catch(() => null),
      new Promise((r) => setTimeout(() => r(null), 2500)),
    ]);
  };
  const fmt = (s) => {
    s = Math.max(0, Math.floor(s || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  // ── Mini-player: controles + progresso ──────────────────────────────────
  const STATE_JS = `(() => { const v = ${FP_SELS.video}; if (!v || !v.duration) return null; return { paused: v.paused, t: v.currentTime, d: v.duration }; })()`;
  const TOGGLE_JS = `(() => { const v = ${FP_SELS.video}; if (v) v.paused ? v.play() : v.pause(); })()`;
  const SEEK_JS = (frac) => `(() => { const v = ${FP_SELS.video}; if (v && v.duration) v.currentTime = v.duration * ${frac}; })()`;

  const dnp = $('dash-nowplaying');
  const fill = $('dnp-fill');
  const curEl = $('dnp-cur');
  const durEl = $('dnp-dur');
  const icoPlay = $('dnp-ico-play');
  const icoPause = $('dnp-ico-pause');

  if (dnp) {
    // Não propaga cliques dos controles pro card (que navega pro YouTube)
    dnp.querySelectorAll('.dnp-controls, .dnp-progress').forEach((el) => {
      el.addEventListener('click', (e) => e.stopPropagation());
    });
    $('dnp-prev')?.addEventListener('click', () => exec(`${FP_SELS.prev}?.click()`));
    $('dnp-next')?.addEventListener('click', () => exec(`${FP_SELS.next}?.click()`));
    $('dnp-toggle')?.addEventListener('click', () => exec(TOGGLE_JS));
    $('dnp-bar')?.addEventListener('click', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      exec(SEEK_JS(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))));
    });
  }

  // Poll 1s — só quando o dashboard está visível, o card tem música e a
  // janela não está oculta (cada tick executa JS dentro do webview)
  setInterval(async () => {
    if (document.hidden) return;
    if (!dash.classList.contains('active')) return;
    if (!dnp || dnp.classList.contains('hidden')) return;
    const st = await exec(STATE_JS);
    if (!st) return;
    if (fill) fill.style.width = `${Math.min(100, (st.t / st.d) * 100)}%`;
    if (curEl) curEl.textContent = fmt(st.t);
    if (durEl) durEl.textContent = fmt(st.d);
    if (icoPlay && icoPause) {
      icoPlay.classList.toggle('hidden', !st.paused);
      icoPause.classList.toggle('hidden', st.paused);
    }
  }, 1000);

  // ── Sparkline: downloads concluídos por dia (7 dias) ────────────────────
  const sparkEl = $('dash-spark');
  function renderSpark() {
    if (!sparkEl || !dash.classList.contains('active') || typeof loadHistory !== 'function') return;
    const days = new Array(7).fill(0);
    const now = Date.now();
    const DAY = 86400000;
    try {
      for (const h of loadHistory()) {
        const age = Math.floor((now - (h.date || 0)) / DAY);
        if (age >= 0 && age < 7) days[6 - age]++;
      }
    } catch {}
    const max = Math.max(...days, 1);
    const w = 72, h = 20;
    const pts = days.map((v, i) => {
      const x = (i / 6) * w;
      const y = h - 2 - (v / max) * (h - 5);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#7ab8ff';
    sparkEl.innerHTML =
      `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<polyline points="${pts}" fill="none" stroke="${accent}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>` +
      `<circle cx="${w}" cy="${h - 2 - (days[6] / max) * (h - 5)}" r="2.4" fill="${accent}"/>` +
      `</svg>`;
  }
  renderSpark();
  setInterval(renderSpark, 30000);

  // ── Orbes reativas ao mouse (dentro do dashboard) ───────────────────────
  const orbA = dash.querySelector('.dash-orb.a');
  const orbB = dash.querySelector('.dash-orb.b');
  if (orbA && orbB) {
    const pos = { x: innerWidth / 2, y: innerHeight / 3 };
    const cur = { x: pos.x, y: pos.y };
    // rAF só roda enquanto o mouse se move sobre o dashboard — antes girava
    // 60x/s o tempo todo, mesmo com a aba inativa.
    let raf = 0, idleUntil = 0;
    const onMove = (e) => {
      pos.x = e.clientX; pos.y = e.clientY;
      idleUntil = Date.now() + 500;
      if (!raf && dash.classList.contains('active')) raf = requestAnimationFrame(loop);
    };
    const loop = () => {
      raf = 0;
      if (!dash.classList.contains('active') || Date.now() >= idleUntil) return;
      cur.x += (pos.x - cur.x) * 0.04;
      cur.y += (pos.y - cur.y) * 0.04;
      const r = dash.getBoundingClientRect();
      orbA.style.transform = `translate(${cur.x - r.left - 140}px, ${cur.y - r.top - 140}px)`;
      orbB.style.transform = `translate(${cur.x - r.left - 60}px, ${cur.y - r.top - 60}px)`;
      raf = requestAnimationFrame(loop);
    };
    dash.addEventListener('mousemove', onMove);
  }

  // ── Modo foco: esconde tudo menos o relógio ─────────────────────────────
  const focusBtn = $('dash-focus');
  try {
    if (localStorage.getItem('td-dash-focus') === '1') dash.classList.add('focus');
  } catch {}
  focusBtn?.addEventListener('click', () => {
    const on = dash.classList.toggle('focus');
    try { localStorage.setItem('td-dash-focus', on ? '1' : '0'); } catch {}
    focusBtn.textContent = on ? '🗗' : '⛶';
    focusBtn.title = on ? 'Sair do modo foco' : 'Modo foco (só relógio)';
  });

  // ── Minimizar dashboard → bolinha flutuante ─────────────────────────────
  const minBtn = $('dash-min');
  const bubble = $('dash-bubble');
  const bubbleArt = $('dash-bubble-art');
  const bubbleIco = dash.querySelector('.dash-bubble-ico');
  const setMin = (on) => {
    dash.classList.toggle('min', on);
    bubble?.classList.toggle('hidden', !on);
    try { localStorage.setItem('td-dash-min', on ? '1' : '0'); } catch {}
  };
  try { if (localStorage.getItem('td-dash-min') === '1') setMin(true); } catch {}
  minBtn?.addEventListener('click', () => setMin(true));
  bubble?.addEventListener('click', () => setMin(false));

  // ── Bolinha = mini-player: capa do vídeo + glow quando toca ──────────────
  // Poll 3s — ytMeta retorna {cover, coverHQ, title, artist}; combinamos com
  // o estado paused do vídeo pra saber se está tocando de verdade.
  const BUBBLE_META_JS = `(() => {
    const meta = (${FP_SELS.ytMeta});
    if (!meta) return null;
    const v = ${FP_SELS.video};
    return { cover: meta.coverHQ || meta.cover || '', title: meta.title || '', artist: meta.artist || '', paused: v ? !!v.paused : true };
  })()`;
  let lastCover = '';
  async function updateBubble() {
    if (!bubble || bubble.classList.contains('hidden')) return;
    const m = await exec(BUBBLE_META_JS);
    if (!m) { bubble.classList.remove('playing', 'arting'); return; }
    const playing = !!m.cover && !m.paused;
    bubble.classList.toggle('playing', playing);
    bubble.classList.toggle('arting', !!m.cover);
    if (bubbleArt && m.cover && m.cover !== lastCover) {
      lastCover = m.cover;
      bubbleArt.src = m.cover;
      bubbleArt.classList.remove('hidden');
    } else if (bubbleArt && !m.cover) {
      lastCover = '';
      bubbleArt.classList.add('hidden');
    }
    bubble.title = m.title ? `${m.title}${m.artist ? ' — ' + m.artist : ''}\n(clique para abrir o dashboard)` : 'Abrir dashboard';
  }
  setInterval(updateBubble, 3000);
  updateBubble();
})();

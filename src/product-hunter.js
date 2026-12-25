// ── Product Hunter: coleta semanal de produtos gamer → links c/ thumb na nuvem ──
// Busca listagens dos sites configurados, extrai links de produto, sorteia um
// total e salva na Nuvem 1 como itens de link (com thumbnail og:image).
'use strict';
const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

// Páginas de listagem/busca por loja — URLs de categoria amplas de hardware gamer
const SITES = {
  terabyte: {
    name: 'Terabyte',
    listUrls: [
      'https://www.terabyteshop.com.br/search?str=placa%20de%20video',
      'https://www.terabyteshop.com.br/search?str=processador',
      'https://www.terabyteshop.com.br/search?str=ssd%20nvme'
    ],
    // hrefs de produto costumam ter /produto/ ou /p/
    linkRe: /href=["']([^"']*(?:terabyteshop\.com\.br)?\/[^"']*(?:produto|p\/)[^"']*)["']/gi
  },
  pichau: {
    name: 'Pichau',
    listUrls: [
      'https://www.pichau.com.br/search?q=placa%20de%20video',
      'https://www.pichau.com.br/search?q=processador',
      'https://www.pichau.com.br/search?q=memoria%20ram'
    ],
    linkRe: /href=["']([^"']*pichau\.com\.br\/[^"']+)["']/gi
  },
  kabum: {
    name: 'KaBuM',
    listUrls: [
      'https://www.kabum.com.br/busca?query=placa%20de%20video',
      'https://www.kabum.com.br/busca?query=processador',
      'https://www.kabum.com.br/busca?query=ssd'
    ],
    linkRe: /href=["']([^"']*kabum\.com\.br\/produto\/[^"']+)["']/gi
  },
  mercadolivre: {
    name: 'Mercado Livre',
    listUrls: [
      'https://lista.mercadolivre.com.br/placa-de-video',
      'https://lista.mercadolivre.com.br/processador-gamer'
    ],
    linkRe: /href=["']([^"']*(?:mercadolivre\.com\.br|mercadolibre\.com)\/[^"']*(?:MLB-|\/p\/MLB)[^"']*)["']/gi
  }
};

const SKIP_RE = /\/(?:busca|categoria|departamento|ofertas|search|brand|institucional|ajuda|conta|carrinho|login|cadastro|politica|termos|anuncio\?|suporte|blog)(?:[/?"']|$)/i;

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

async function fetchText(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9' }, signal: ctrl.signal, redirect: 'follow' });
    if (!r.ok) return null;
    const ct = r.headers.get('content-type') || '';
    if (!ct.includes('html') && !ct.includes('text')) return null;
    return await r.text();
  } catch (e) { return null; }
  finally { clearTimeout(t); }
}

function absoluteUrl(href, base) {
  try { return new URL(href, base).href; } catch (e) { return null; }
}

// Extrai candidatos a produto das páginas de listagem de uma loja
async function collectSiteProducts(siteKey) {
  const site = SITES[siteKey];
  if (!site) return [];
  const found = new Map(); // url -> title?
  for (const lu of site.listUrls) {
    const html = await fetchText(lu);
    if (!html) continue;
    site.linkRe.lastIndex = 0;
    let m;
    while ((m = site.linkRe.exec(html))) {
      let href = m[1];
      if (!href) continue;
      if (href.startsWith('/')) href = new URL(lu).origin + href;
      if (!/^https?:\/\//i.test(href)) continue;
      try {
        const u = new URL(href);
        if (SKIP_RE.test(u.pathname)) continue;
        // Limpa trackers/params inúteis mas mantém os que identificam o produto
        u.hash = '';
        const clean = u.href;
        if (!found.has(clean)) found.set(clean, '');
      } catch (e) {}
      if (found.size >= 40) break;
    }
    if (found.size >= 40) break;
  }
  return [...found.keys()];
}

// Busca og:title + og:image na página do produto
async function fetchProductMeta(url) {
  const html = await fetchText(url, 12000);
  if (!html) return { title: '', thumb: '' };
  const grab = (prop) => {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i');
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i');
    const m = html.match(re) || html.match(re2);
    return m ? m[1].trim() : '';
  };
  let title = grab('og:title') || grab('twitter:title') || '';
  const thumb = grab('og:image') || grab('twitter:image') || '';
  // ML/MLB: título costuma estar em <title>
  if (!title) {
    const t = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (t) title = t[1].replace(/\s*[-|–].*$/, '').trim();
  }
  // Limpa sufixos comuns de título
  title = title.replace(/\s*(\||–|-)\s*(Mercado\s*Livre|Pichau|KaBuM|Terabyte).*$/i, '').trim();
  return { title: title.slice(0, 140), thumb: thumb.slice(0, 500) };
}

/**
 * Roda uma coleta: sorteia produtos entre as lojas habilitadas e salva na nuvem.
 * deps: { getFiles(), saveFiles(list), sendToCloud(text)->Promise, notify(msg) }
 */
async function runHunter(cfg, deps) {
  const total = Math.max(1, Math.min(30, cfg.total || 10));
  const sites = Object.keys(SITES).filter(k => cfg.sites?.[k] !== false);
  if (!sites.length) return { success: false, message: 'Nenhuma loja habilitada' };
  const perSite = Math.max(1, Math.ceil(total / sites.length));
  const picked = [];
  const seen = new Set((deps.getFiles() || []).filter(f => f.url).map(f => f.url));
  for (const key of shuffle([...sites])) {
    try {
      const urls = await collectSiteProducts(key);
      const fresh = shuffle(urls.filter(u => !seen.has(u)));
      const need = Math.min(perSite, fresh.length);
      for (let i = 0; i < need; i++) {
        const meta = await fetchProductMeta(fresh[i]);
        picked.push({
          site: SITES[key].name,
          url: fresh[i],
          title: meta.title || `${SITES[key].name} — produto`,
          thumb: meta.thumb
        });
        seen.add(fresh[i]);
      }
    } catch (e) { /* loja fora do ar — segue pras outras */ }
    if (picked.length >= total) break;
  }
  // Se faltou, completa de qualquer loja que respondeu
  if (picked.length < total) {
    for (const key of sites) {
      if (picked.filter(p => p.site === SITES[key].name).length >= perSite) continue;
      try {
        const urls = await collectSiteProducts(key);
        for (const u of shuffle(urls.filter(u => !seen.has(u)))) {
          if (picked.length >= total) break;
          const meta = await fetchProductMeta(u);
          picked.push({ site: SITES[key].name, url: u, title: meta.title || `${SITES[key].name} — produto`, thumb: meta.thumb });
          seen.add(u);
        }
      } catch (e) {}
      if (picked.length >= total) break;
    }
  }
  const trimmed = picked.slice(0, total);
  let saved = 0;
  for (const p of trimmed) {
    const title = `[${p.site}] ${p.title}`;
    // Envia pro grupo como mensagem (vira item real do Telegram, como add-link)
    try { await deps.sendToCloud(`🛒 ${title}\n${p.url}`); } catch (e) {}
    const list = deps.getFiles();
    list.unshift({
      id: `link-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fileName: title,
      url: p.url,
      thumb: p.thumb || '',
      isLink: true,
      size: 0,
      date: Date.now(),
      folder: cfg.folder || 'Promoções',
      source: 'link'
    });
    deps.saveFiles(list);
    saved++;
  }
  return { success: true, saved, picked: trimmed.length };
}

function init({ store, getFiles, saveFiles, sendToCloud, notify }) {
  const KEY = 'productHunter';
  const defaults = { enabled: true, weekday: 0, hour: 10, total: 10, folder: 'Promoções', sites: {} };
  const getCfg = () => ({ ...defaults, ...(store.get(KEY) || {}) });
  const setCfg = (c) => store.set(KEY, { ...getCfg(), ...c });

  // Diário: roda todo dia a partir das cfg.hour (até `total` produtos/dia)
  const schedToday = () => {
    const d = new Date();
    d.setHours(getCfg().hour, 0, 0, 0);
    return d.getTime();
  };
  const nextRun = () => {
    const t = schedToday();
    return t > Date.now() ? t : t + 86400000;
  };
  const maybeRun = async () => {
    const cfg = getCfg();
    if (!cfg.enabled) return;
    const last = store.get('productHunterLast') || 0;
    const sched = schedToday();
    if (Date.now() >= sched && last < sched) {
      store.set('productHunterLast', Date.now());
      try {
        const r = await runHunter(cfg, { getFiles, saveFiles, sendToCloud });
        if (r.success) notify?.(`🎯 Product Hunter: ${r.saved} produtos salvos na nuvem`);
      } catch (e) { notify?.(`🎯 Product Hunter falhou: ${e.message}`); }
    }
  };
  setInterval(maybeRun, 30 * 60000);
  setTimeout(maybeRun, 60 * 1000);

  return {
    getCfg, setCfg,
    runNow: () => runHunter(getCfg(), { getFiles, saveFiles, sendToCloud }),
    nextRun
  };
}

module.exports = { init, runHunter, SITES };

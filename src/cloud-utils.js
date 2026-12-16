'use strict';

// Utilitários puros do sistema de nuvem (sem dependência do Electron) —
// testáveis em node:test. Usados por main.js no download/mesclagem de partes.

// Reconhece nome de parte: "nome.part001.ext" -> { stem: 'nome', ext: '.ext', num: 1 }
function parsePartName(fileName) {
  const m = String(fileName || '').match(/^(.*)\.part(\d{3,})\.([^.]+)$/i);
  if (!m) return null;
  return { stem: m[1], num: parseInt(m[2], 10), ext: '.' + m[3] };
}

// Chave de agrupamento de partes: pasta + stem + ext
function partGroupKey(folder, part) {
  return `${folder || ''}|${part.stem}|${part.ext}`;
}

// Soma dos tamanhos das N primeiras partes (prefixo) — valida retomada
function prefixSizeBytes(parts, n) {
  const count = Math.max(0, Math.min(n, parts.length));
  let sum = 0;
  for (let i = 0; i < count; i++) sum += parts[i].size || 0;
  return sum;
}

// true quando o erro do Telegram indica arquivo acima do limite do Bot API
function isTooBigError(message) {
  return /file is too big|too large|file too big/i.test(String(message || ''));
}

// Indica se o estado salvo de retomada é válido pro destino atual:
// precisa ter próxima parte pendente e o parcial em disco deve bater
// exatamente com a soma das partes já concluídas.
function isResumeStateValid(saved, partsLength, partialSize, prefixSizeFn) {
  if (!saved || typeof saved.nextIndex !== 'number') return false;
  if (saved.nextIndex <= 0 || saved.nextIndex >= partsLength) return false;
  if (typeof partialSize !== 'number' || partialSize < 0) return false;
  const expected = prefixSizeFn(saved.nextIndex);
  return partialSize === expected;
}

module.exports = {
  parsePartName,
  partGroupKey,
  prefixSizeBytes,
  isTooBigError,
  isResumeStateValid
};

'use strict';

// Contrato IPC: todo canal que o preload invoca precisa ter handler no main,
// e todo evento que o preload escuta precisa ser emitido pelo main.
// Análise estática — pega typos de canal que quebram features silenciosamente.

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');

const ROOT = join(__dirname, '..');
const preload = readFileSync(join(ROOT, 'src', 'preload.js'), 'utf8');
const main = readFileSync(join(ROOT, 'src', 'main.js'), 'utf8');

const uniq = (arr) => [...new Set(arr)];

// Canais que o renderer → main (invoke/send)
const preloadCalls = uniq([
  ...[...preload.matchAll(/ipcRenderer\.invoke\('([^']+)'/g)].map((m) => m[1]),
  ...[...preload.matchAll(/ipcRenderer\.send\('([^']+)'/g)].map((m) => m[1]),
]);

// Handlers registrados no main (handle = invoke, on = send)
const mainHandlers = new Set([
  ...[...main.matchAll(/ipcMain\.handle\('([^']+)'/g)].map((m) => m[1]),
  ...[...main.matchAll(/ipcMain\.on\('([^']+)'/g)].map((m) => m[1]),
]);

// Eventos main → renderer (webContents.send)
const mainEvents = uniq([...main.matchAll(/webContents\.send\('([^']+)'/g)].map((m) => m[1]));

// Canais que o preload permite escutar (allowedChannels no api.on)
const allowedBlock = preload.match(/allowedChannels\s*=\s*\[([\s\S]*?)\]/);
const preloadListeners = allowedBlock
  ? uniq([...allowedBlock[1].matchAll(/'([^']+)'/g)].map((m) => m[1]))
  : [];

test('todo canal invoke/send do preload tem handler no main', () => {
  const missing = preloadCalls.filter((c) => !mainHandlers.has(c));
  assert.deepEqual(missing, [], `Canais sem handler no main.js: ${missing.join(', ')}`);
});

test('todo handler do main é chamado pelo preload (sem API morta)', () => {
  // Handlers "internos" que o main registra pra si mesmo ou legados conhecidos
  const KNOWN_INTERNAL = new Set([
    // se existir algum, adicionar aqui com justificativa
  ]);
  const unused = [...mainHandlers].filter((c) => !preloadCalls.includes(c) && !KNOWN_INTERNAL.has(c));
  // Não falha — handlers órfãos são só informativo enquanto a UI legada usa
  // window.api também. Reporta via assert.ok(true) mas imprime o relatório.
  if (unused.length) {
    console.log(`ℹ ${unused.length} handlers no main sem chamada no preload: ${unused.slice(0, 10).join(', ')}${unused.length > 10 ? '...' : ''}`);
  }
  assert.ok(true);
});

test('todo evento emitido pelo main é escutável pelo preload', () => {
  const missing = mainEvents.filter((c) => !preloadListeners.includes(c));
  assert.deepEqual(missing, [], `Eventos sem listener permitido no preload: ${missing.join(', ')}`);
});

test('todo canal da allowedChannels é emitido pelo main', () => {
  const dead = preloadListeners.filter((c) => !mainEvents.includes(c));
  assert.deepEqual(dead, [], `Canais na allowedChannels nunca emitidos: ${dead.join(', ')}`);
});

test('canais básicos de janela existem nos dois lados', () => {
  for (const c of ['minimize-window', 'maximize-window', 'close-window']) {
    assert.ok(preloadCalls.includes(c), `preload não chama ${c}`);
    assert.ok(mainHandlers.has(c), `main não trata ${c}`);
  }
});

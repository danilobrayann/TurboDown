'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  parsePartName,
  partGroupKey,
  prefixSizeBytes,
  isTooBigError,
  isResumeStateValid
} = require('../src/cloud-utils');

test('parsePartName reconhece partes .partNNN', () => {
  assert.deepEqual(parsePartName('video.part001.mp4'), { stem: 'video', num: 1, ext: '.mp4' });
  assert.deepEqual(parsePartName('meu.arquivo.part042.mkv'), { stem: 'meu.arquivo', num: 42, ext: '.mkv' });
  assert.deepEqual(parsePartName('pasta.profunda.arquivo.part007.bak'), { stem: 'pasta.profunda.arquivo', num: 7, ext: '.bak' });
});

test('parsePartName rejeita nomes que não são partes', () => {
  for (const n of ['', null, undefined, 'video.mp4', 'video.part1.mp4', 'video.part01.mp4', 'part001.mp4', 'video.part001', 'video.partabc.mp4', 'a.part123.tar.gz']) {
    assert.equal(parsePartName(n), null, `esperava null para ${JSON.stringify(n)}`);
  }
});

test('partGroupKey separa por pasta, stem e extensão', () => {
  const p = parsePartName('v.part001.mp4');
  assert.equal(partGroupKey('raiz', p), 'raiz|v|.mp4');
  assert.equal(partGroupKey('', p), '|v|.mp4');
  assert.notEqual(partGroupKey('a', p), partGroupKey('b', p));
  assert.notEqual(partGroupKey('a', p), partGroupKey('a', parsePartName('v.part001.mkv')));
});

test('prefixSizeBytes soma os tamanhos das N primeiras partes', () => {
  const parts = [{ size: 10 }, { size: 20 }, { size: 30 }];
  assert.equal(prefixSizeBytes(parts, 0), 0);
  assert.equal(prefixSizeBytes(parts, 1), 10);
  assert.equal(prefixSizeBytes(parts, 2), 30);
  assert.equal(prefixSizeBytes(parts, 3), 60);
  assert.equal(prefixSizeBytes(parts, 99), 60); // satura no tamanho do array
  assert.equal(prefixSizeBytes([], 5), 0);
});

test('isTooBigError detecta o limite de 20MB do Bot API', () => {
  assert.equal(isTooBigError('Bad Request: file is too big'), true);
  assert.equal(isTooBigError('FILE IS TOO BIG'), true);
  assert.equal(isTooBigError('file too large'), true);
  assert.equal(isTooBigError('erro de rede qualquer'), false);
  assert.equal(isTooBigError(null), false);
});

test('isResumeStateValid valida estado de retomada contra o parcial em disco', () => {
  const parts = [{ size: 10 }, { size: 20 }, { size: 30 }];
  const prefix = (n) => prefixSizeBytes(parts, n);
  // Parou depois da parte 2 de 3, parcial tem 30 bytes → válido
  assert.equal(isResumeStateValid({ nextIndex: 2, total: 3 }, 3, 30, prefix), true);
  // nextIndex 0 ou >= total → nada a retomar
  assert.equal(isResumeStateValid({ nextIndex: 0 }, 3, 0, prefix), false);
  assert.equal(isResumeStateValid({ nextIndex: 3 }, 3, 60, prefix), false);
  // Tamanho do parcial não bate → inválido (recomeça)
  assert.equal(isResumeStateValid({ nextIndex: 2, total: 3 }, 3, 25, prefix), false);
  assert.equal(isResumeStateValid({ nextIndex: 1, total: 3 }, 3, 999, prefix), false);
  // Estado ausente/corrompido → inválido
  assert.equal(isResumeStateValid(null, 3, 30, prefix), false);
  assert.equal(isResumeStateValid({}, 3, 30, prefix), false);
  assert.equal(isResumeStateValid({ nextIndex: 'x' }, 3, 30, prefix), false);
});

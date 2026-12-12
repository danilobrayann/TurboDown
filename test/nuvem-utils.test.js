'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  formatBytes,
  telegramFileIconKey,
  previewKindOf,
  fileBelongsToFolder,
  countFilesUnderFolder
} = require('../src/js/nuvem-utils');

test('formatBytes formata tamanhos em B/KB/MB/GB', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(-5), '0 B');
  assert.equal(formatBytes(null), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1024), '1.0 KB');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatBytes(2 * 1024 * 1024 * 1024), '2.0 GB');
  // acima de GB satura em GB
  assert.equal(formatBytes(500 * 1024 * 1024 * 1024), '500.0 GB');
});

test('telegramFileIconKey mapeia extensões para ícones Lucide', () => {
  assert.deepEqual(telegramFileIconKey('video.mp4'), { icon: 'file-video', cls: 'vid' });
  assert.deepEqual(telegramFileIconKey('MUSICA.MP3'), { icon: 'file-audio', cls: 'aud' });
  assert.deepEqual(telegramFileIconKey('foto.png'), { icon: 'file-image', cls: 'img' });
  assert.deepEqual(telegramFileIconKey('pack.rar'), { icon: 'file-archive', cls: 'zip' });
  assert.deepEqual(telegramFileIconKey('sistema.iso'), { icon: 'hard-drive', cls: 'iso' });
  assert.deepEqual(telegramFileIconKey('app.apk'), { icon: 'app-window', cls: 'app' });
  assert.deepEqual(telegramFileIconKey('script.py'), { icon: 'file-code', cls: 'code' });
  assert.deepEqual(telegramFileIconKey('planilha.xlsx'), { icon: 'file-spreadsheet', cls: 'doc' });
  assert.deepEqual(telegramFileIconKey('slides.pptx'), { icon: 'presentation', cls: 'doc' });
  assert.deepEqual(telegramFileIconKey('livro.epub'), { icon: 'book-open', cls: 'doc' });
  assert.deepEqual(telegramFileIconKey('documento.pdf'), { icon: 'file-text', cls: 'doc' });
  assert.deepEqual(telegramFileIconKey('filme.torrent'), { icon: 'magnet', cls: 'def' });
});

test('telegramFileIconKey cai no genérico para extensões desconhecidas', () => {
  assert.deepEqual(telegramFileIconKey('arquivo.xyz'), { icon: 'file', cls: 'def' });
  assert.deepEqual(telegramFileIconKey('semextensao'), { icon: 'file', cls: 'def' });
  assert.deepEqual(telegramFileIconKey(''), { icon: 'file', cls: 'def' });
  assert.deepEqual(telegramFileIconKey(null), { icon: 'file', cls: 'def' });
  assert.deepEqual(telegramFileIconKey('arquivo.'), { icon: 'file', cls: 'def' });
});

test('previewKindOf detecta tipos visualizáveis', () => {
  assert.equal(previewKindOf('foto.JPG'), 'img');
  assert.equal(previewKindOf('a.png'), 'img');
  assert.equal(previewKindOf('musica.flac'), 'aud');
  assert.equal(previewKindOf('filme.mkv'), 'vid');
  assert.equal(previewKindOf('doc.pdf'), 'pdf');
  // não visualizáveis
  assert.equal(previewKindOf('notas.txt'), null);
  assert.equal(previewKindOf('planilha.xlsx'), null);
  assert.equal(previewKindOf('semext'), null);
  assert.equal(previewKindOf(''), null);
  assert.equal(previewKindOf(null), null);
});

test('fileBelongsToFolder casa pasta exata e subpastas', () => {
  assert.equal(fileBelongsToFolder('Fotos', 'Fotos'), true);
  assert.equal(fileBelongsToFolder('Fotos/2024', 'Fotos'), true);
  assert.equal(fileBelongsToFolder('Fotos', 'Fotos/2024'), false);
  // prefixo parecido NÃO conta (Fotos2 não é subpasta de Fotos)
  assert.equal(fileBelongsToFolder('Fotos2', 'Fotos'), false);
  // raiz
  assert.equal(fileBelongsToFolder('', ''), true);
  assert.equal(fileBelongsToFolder(null, ''), true);
  assert.equal(fileBelongsToFolder('Fotos', ''), false);
  assert.equal(fileBelongsToFolder('', 'Fotos'), false);
});

test('countFilesUnderFolder conta subpastas e ignora lixeira', () => {
  const files = [
    { fileName: 'a.txt', folder: 'Fotos' },
    { fileName: 'b.txt', folder: 'Fotos/2024' },
    { fileName: 'c.txt', folder: 'Musicas' },
    { fileName: 'd.txt' },
    { fileName: 'lixo.txt', folder: 'Fotos', trashDate: 123 }
  ];
  assert.equal(countFilesUnderFolder(files, 'Fotos'), 2); // a + b (lixo excluído)
  assert.equal(countFilesUnderFolder(files, 'Fotos/2024'), 1); // b
  assert.equal(countFilesUnderFolder(files, 'Musicas'), 1); // c
  assert.equal(countFilesUnderFolder(files, ''), 1); // só d (raiz)
  assert.equal(countFilesUnderFolder([], 'Fotos'), 0);
  assert.equal(countFilesUnderFolder(null, 'Fotos'), 0);
});

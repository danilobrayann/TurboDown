'use strict';
// Helpers puros da Nuvem (sem DOM) — testaveis via node:test.
// No browser expoe como globais; no Node exporta via module.exports.
(function (root, factory) {
  const api = factory();
  // nodeIntegration fica ligado no renderer: 'module' existe nos dois
  // ambientes, então exporta E expõe globais sempre.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function () {

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }

  // Mapa ext -> icone Lucide + classe de cor do badge
  const FILE_ICON_MAP = [
    [['mp3', 'm4a', 'ogg', 'opus', 'wav', 'flac', 'aac', 'wma'], 'file-audio', 'aud'],
    [['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v'], 'file-video', 'vid'],
    [['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg'], 'file-image', 'img'],
    [['zip', 'rar', '7z', 'tar', 'gz', 'tgz'], 'file-archive', 'zip'],
    [['iso', 'img', 'dmg'], 'hard-drive', 'iso'],
    [['apk', 'exe', 'msi'], 'app-window', 'app'],
    [['js', 'ts', 'html', 'css', 'json', 'py', 'java', 'cpp', 'c', 'rs', 'go', 'php', 'rb', 'sql'], 'file-code', 'code'],
    [['xls', 'xlsx', 'csv', 'ods'], 'file-spreadsheet', 'doc'],
    [['ppt', 'pptx', 'odp'], 'presentation', 'doc'],
    [['epub', 'mobi'], 'book-open', 'doc'],
    [['pdf', 'doc', 'docx', 'txt', 'rtf', 'odt'], 'file-text', 'doc'],
    [['torrent'], 'magnet', 'def'],
  ];

  function telegramFileIconKey(name) {
    const ext = (String(name || '').split('.').pop() || '').toLowerCase();
    for (const [exts, icon, cls] of FILE_ICON_MAP) {
      if (exts.includes(ext)) return { icon, cls };
    }
    return { icon: 'file', cls: 'def' };
  }

  const PREVIEW_IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.svg', '.avif'];
  const PREVIEW_AUD_EXT = ['.mp3', '.m4a', '.ogg', '.opus', '.wav', '.flac', '.aac'];
  const PREVIEW_VID_EXT = ['.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v'];
  const PREVIEW_PDF_EXT = ['.pdf'];

  function previewKindOf(name) {
    const ext = (String(name || '').match(/\.[a-z0-9]+$/i) || [''])[0].toLowerCase();
    if (PREVIEW_IMG_EXT.includes(ext)) return 'img';
    if (PREVIEW_AUD_EXT.includes(ext)) return 'aud';
    if (PREVIEW_VID_EXT.includes(ext)) return 'vid';
    if (PREVIEW_PDF_EXT.includes(ext)) return 'pdf';
    return null;
  }

  // Um arquivo pertence à pasta fp? fp='' conta só arquivos da raiz (sem pasta).
  function fileBelongsToFolder(fileFolder, fp) {
    const folder = fileFolder || '';
    if (fp === '') return folder === '';
    return folder === fp || folder.startsWith(fp + '/');
  }

  // Conta itens (fora da lixeira) de uma pasta, incluindo subpastas.
  function countFilesUnderFolder(files, fp) {
    return (files || []).filter(f => !f.trashDate && fileBelongsToFolder(f.folder, fp)).length;
  }

  return {
    formatBytes,
    telegramFileIconKey,
    previewKindOf,
    fileBelongsToFolder,
    countFilesUnderFolder
  };
});

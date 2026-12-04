// Ponte com o <webview id="youtube-player"> — mesma técnica do PlayerBar:
// executa JS dentro do webview do YouTube pra ler estado e controlar playback.
// O webview fica montado (display:none) mesmo fora da aba YouTube.

const VIDEO_JS = `(() => {
  const vids = Array.from(document.querySelectorAll('video'));
  let pick = null;
  for (const v of vids) {
    if (!v.duration) continue;
    if (!pick || (pick.paused && !v.paused) || (pick.paused === v.paused && v.duration > pick.duration)) pick = v;
  }
  return pick || document.querySelector('video.html5-main-video') || document.querySelector('video');
})()`

export const PLAYER_STATE_JS = `(() => { const v = ${VIDEO_JS}; if (!v || !v.duration) return null; return { paused: v.paused, t: v.currentTime, d: v.duration, ended: !!v.ended }; })()`
export const PLAYER_TOGGLE_JS = `(() => { const v = ${VIDEO_JS}; if (v) v.paused ? v.play() : v.pause(); })()`
export const PLAYER_PREV_JS = `document.querySelector('ytmusic-player-bar .previous-button, ytmusic-player-bar [class*="previous"], .ytp-prev-button')?.click()`
export const PLAYER_NEXT_JS = `document.querySelector('ytmusic-player-bar .next-button, ytmusic-player-bar [class*="next"], .ytp-next-button')?.click()`
export const PLAYER_SEEK_JS = (t: number) =>
  `(() => { const v = ${VIDEO_JS}; if (v && v.duration) v.currentTime = Math.max(0, Math.min(${t}, v.duration - 0.1)); })()`

interface WebviewTag extends HTMLElement {
  executeJavaScript?: (code: string, userGesture?: boolean) => Promise<any>
}

export function getYouTubeWebview(): WebviewTag | null {
  return document.getElementById('youtube-player') as WebviewTag | null
}

export function execYouTube(js: string): Promise<any> {
  const w = getYouTubeWebview()
  if (!w?.executeJavaScript) return Promise.resolve(null)
  return Promise.race([
    w.executeJavaScript(js, true).catch(() => null),
    new Promise((r) => setTimeout(() => r(null), 2500)),
  ])
}

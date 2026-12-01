(() => {
  'use strict';
  const ALBUM_ID = '1kHZZkGS1xFgWWdoCFyCp4VyfXsVj2D04';
  const PROGRESS_KEY = 'lhs.vod.music.chapterProgress.v1';
  const FOLDER_RULES = new Map([
    ['1CAS8IeC8aIbzCSqyx-_JC-w9MtFFAXNX', 1],
    ['1MGFrsxdbbilAB373q8_E5VEn2vbsdkgR', 2],
    ['1lNVv6GRKkcMmdDufMrFEWX9HYnFm4f6h', 5],
    ['1XDc2OW-uvaqNYTU7nZVZfdC6n-dTZQMp', 7],
    ['1DBjvzVFRg-gXWbnJH3vmNqbmN205HmL7', 8],
    ['1rNZalOtXpmocWjep7sTXNLBUfoJwumLr', 9],
    ['1wpWv0lExELPwK27r6ejl7ioh7TnOr5-p', 10],
    ['1T-WhjPbXKQTyqlTW0knyCLQ8Z6h68TFw', 11],
    ['1gz3mVoUyTqQqUXiR6BPGYRVV-pOIcdS1', 11],
    ['1udFhsZYHPtkjO7qAk74FEqw-U7BUcmgB', 12],
    ['1Aj6jH0__St862-C3WrR3_7vjK8YAwn83', 13],
    ['1yLPEkFwDbwZ_FUEZFXLp3N1VGzdKacI0', 14],
    ['1vcAvzVn6GxKoZJFqz2OAlrqejki9l5XH', 15],
    ['1FvEUVDwh1zfQtPEyusWil5KyKkQ0L1jy', 16],
    ['1yx1s79EfrbMbXrt4DP1SKRBJHkWgNKwv', 16]
  ]);
  const HIDDEN_FOLDERS = new Set(['1Gkgh7-ylOE2_DOPSrSbYeMrjHS7dL1fh']);
  const reachedChapter = () => {
    try { return Math.max(0, Number(localStorage.getItem(PROGRESS_KEY)) || 0); }
    catch { return 0; }
  };
  const gate = (albumId, trackId, trackName) => {
    if (albumId !== ALBUM_ID) return null;
    if (HIDDEN_FOLDERS.has(trackId)) return { hidden: true, allowed: false };
    const requiredChapter = FOLDER_RULES.get(trackId);
    if (!requiredChapter) return { allowed: false, requiredChapter: null, reason: 'Belum ada pemetaan chapter.' };
    return { allowed: reachedChapter() >= requiredChapter, requiredChapter, reachedChapter: reachedChapter() };
  };
  window.lhsVodTrackGate = gate;
  window.lhsShowVodTrackLock = info => {
    const status = document.getElementById('status') || document.getElementById('trackNotice');
    if (status) status.textContent = info.requiredChapter
      ? 'Track ini terbuka setelah mencapai Chapter ' + String(info.requiredChapter).padStart(2, '0') + '.'
      : 'Track ini belum memiliki pemetaan chapter yang disetujui.';
  };
  const style = document.createElement('style');
  style.textContent = '.track-card.vod-track-locked{opacity:.52!important;filter:grayscale(.65);cursor:not-allowed!important}.track-card .vod-track-lock{display:block;margin-top:4px;color:#e5cc91;font-size:11px;font-weight:600}.track-card:disabled{pointer-events:none}';
  document.head.append(style);
})();
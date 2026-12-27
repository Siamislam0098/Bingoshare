const fileNameEl = document.getElementById('fileName');
const metaLineEl = document.getElementById('metaLine');
const expiryBadgeEl = document.getElementById('expiryBadge');
const barFillEl = document.getElementById('barFill');
const barTextEl = document.getElementById('barText');
const speedLineEl = document.getElementById('speedLine');
const linkBoxEl = document.getElementById('linkBox');
const copyBtnEl = document.getElementById('copyBtn');
const statusLineEl = document.getElementById('statusLine');

let currentLink = '';

function formatMB(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

window.bingoshare.onMeta(({ fileName, expiry }) => {
  fileNameEl.textContent = fileName;
  expiryBadgeEl.textContent = expiry === 'never' ? 'NEVER' : expiry.toUpperCase();
});

window.bingoshare.onStatus(({ phase, message }) => {
  statusLineEl.textContent = message;
  metaLineEl.textContent = message;

  if (phase === 'error') {
    barFillEl.style.background = '#dc2626';
    linkBoxEl.textContent = message;
  }
});

window.bingoshare.onProgress((p) => {
  metaLineEl.textContent = 'Uploading to Google Drive...';
  barFillEl.style.width = p.pct + '%';
  barTextEl.textContent = p.pct.toFixed(1) + '%';
  speedLineEl.textContent =
    `Speed: ${p.speedText} | ETA: ${p.etaText} | Uploaded: ${formatMB(p.uploaded)} / ${formatMB(p.totalBytes)}`;
});

window.bingoshare.onDone(({ name, link, expiresAt, copied }) => {
  currentLink = link;
  barFillEl.style.width = '100%';
  barFillEl.style.background = '#22c55e';
  barTextEl.textContent = '100.0%';
  metaLineEl.textContent = `Uploaded • Expires: ${expiresAt || 'never'}`;
  speedLineEl.textContent = 'Complete';
  linkBoxEl.textContent = link;
  linkBoxEl.style.color = '#f4f4f8';
  copyBtnEl.disabled = false;
  statusLineEl.textContent = 'Cleanup runs automatically via Task Scheduler.';

  if (copied) {
    setCopiedState();
  }
});

function setCopiedState() {
  copyBtnEl.textContent = 'Link coppied';
  copyBtnEl.classList.add('copied');
  setTimeout(() => {
    copyBtnEl.textContent = 'Copy link';
    copyBtnEl.classList.remove('copied');
  }, 2500);
}

copyBtnEl.addEventListener('click', async () => {
  if (!currentLink) return;
  await window.bingoshare.copyLink(currentLink);
  setCopiedState();
});
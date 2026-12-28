// ---------- Tabs ----------
const navItems = document.querySelectorAll('.nav-item');
const navIndicator = document.getElementById('navIndicator');
const panels = document.querySelectorAll('.tab-panel');

function positionIndicator(el) {
  const rect = el.getBoundingClientRect();
  const parentRect = el.closest('.sidebar').getBoundingClientRect();
  navIndicator.style.top = (rect.bottom - parentRect.top + 2) + 'px';
  navIndicator.classList.remove('draw');
  void navIndicator.offsetWidth;
  navIndicator.classList.add('draw');
}

navItems.forEach((item) => {
  item.addEventListener('click', () => {
    navItems.forEach((n) => n.classList.remove('active'));
    item.classList.add('active');
    panels.forEach((p) => p.classList.remove('active'));
    document.getElementById('tab-' + item.dataset.tab).classList.add('active');
    positionIndicator(item);
  });
});
window.addEventListener('load', () => {
  const active = document.querySelector('.nav-item.active');
  if (active) positionIndicator(active);
});

// ---------- Modal ----------
function openModal({ title, body, actions }) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').textContent = body;
  const actionsEl = document.getElementById('modalActions');
  actionsEl.innerHTML = '';
  actions.forEach((a) => {
    const btn = document.createElement('button');
    btn.textContent = a.label;
    if (a.danger) btn.classList.add('danger');
    btn.addEventListener('click', async () => {
      await a.onClick();
      closeModal();
    });
    actionsEl.appendChild(btn);
  });
  document.getElementById('modalOverlay').classList.add('open');
}
function closeModal() {
  document.getElementById('modalOverlay').classList.remove('open');
}
document.getElementById('modalCancel').addEventListener('click', closeModal);
document.getElementById('modalOverlay').addEventListener('click', (e) => {
  if (e.target.id === 'modalOverlay') closeModal();
});

// ---------- History ----------
let shares = [];

function expiryLabel(expiresAt) {
  if (!expiresAt) return { text: 'Never expires', expired: false };
  const diff = new Date(expiresAt).getTime() - Date.now();
  if (diff <= 0) return { text: 'Expired', expired: true };
  const totalSec = Math.floor(diff / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return { text: `${d}d ${h}h left`, expired: false };
  if (h > 0) return { text: `${h}h ${m}m left`, expired: false };
  if (m > 0) return { text: `${m}m ${s}s left`, expired: false };
  return { text: `${s}s left`, expired: false };
}

function closeAllMenus() {
  document.querySelectorAll('.row-menu.open').forEach((m) => m.classList.remove('open'));
}
document.addEventListener('click', closeAllMenus);

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function renderHistory() {
  const list = document.getElementById('historyList');
  const count = document.getElementById('historyCount');
  count.textContent = shares.length ? `${shares.length} total` : '';

  if (shares.length === 0) {
    list.innerHTML = '<div class="empty muted">No files shared yet. Right-click any file to get started.</div>';
    return;
  }

  const sorted = [...shares].reverse();
  list.innerHTML = sorted.map((s) => {
    const { text, expired } = expiryLabel(s.expiresAt);
    const link = s.webContentLink || s.webViewLink || '';
    return `
      <div class="history-row">
        <div class="file-info">
          <div class="file-name">${escapeHtml(s.name)}</div>
        </div>
        <div class="row-right">
          <span class="expiry-text countdown ${expired ? 'expired' : ''}" data-expires="${s.expiresAt || ''}">${text}</span>
          <button class="menu-btn interactive" data-fileid="${s.fileId}" data-link="${link}">&#8942;</button>
          <div class="row-menu" data-menu-for="${s.fileId}">
            <button data-action="copy" data-link="${link}">Copy link</button>
            <button data-action="extend">Increase expiry date</button>
            <div class="divider"></div>
            <button data-action="remove" class="danger">Remove</button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  document.querySelectorAll('.menu-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const fileId = btn.dataset.fileid;
      const menu = document.querySelector(`.row-menu[data-menu-for="${fileId}"]`);
      const wasOpen = menu.classList.contains('open');
      closeAllMenus();
      if (!wasOpen) menu.classList.add('open');
    });
  });

  document.querySelectorAll('.row-menu [data-action="copy"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await window.bingoshare.copyLink(btn.dataset.link);
      closeAllMenus();
    });
  });

  document.querySelectorAll('.row-menu [data-action="extend"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const menu = btn.closest('.row-menu');
      const fileId = menu.dataset.menuFor;
      closeAllMenus();
      openModal({
        title: 'Increase expiry date',
        body: 'Choose a new expiry, starting from now.',
        actions: [
          { label: '5 minutes', onClick: () => extendShare(fileId, '5m') },
          { label: '10 minutes', onClick: () => extendShare(fileId, '10m') },
          { label: '30 minutes', onClick: () => extendShare(fileId, '30m') },
          { label: '1 hour', onClick: () => extendShare(fileId, '1h') },
          { label: '1 day', onClick: () => extendShare(fileId, '1d') },
          { label: '7 days', onClick: () => extendShare(fileId, '7d') },
          { label: 'Never expire', onClick: () => extendShare(fileId, 'never') },
        ],
      });
    });
  });

  document.querySelectorAll('.row-menu [data-action="remove"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const menu = btn.closest('.row-menu');
      const fileId = menu.dataset.menuFor;
      closeAllMenus();
      openModal({
        title: 'Remove file',
        body: 'Removing from dashboard only keeps the file on Drive, untracked by auto-cleanup. Removing from Drive deletes it permanently.',
        actions: [
          { label: 'Remove from dashboard', onClick: () => removeShare(fileId, false) },
          { label: 'Remove from Drive', danger: true, onClick: () => removeShare(fileId, true) },
        ],
      });
    });
  });
}

async function extendShare(fileId, duration) {
  const result = await window.bingoshare.extendShare({ fileId, duration });
  if (result.ok) {
    shares = result.shares;
    renderHistory();
  }
}

async function removeShare(fileId, alsoFromDrive) {
  const result = await window.bingoshare.removeShare({ fileId, alsoFromDrive });
  if (result.ok) {
    shares = result.shares;
    renderHistory();
  }
}

function tickCountdowns() {
  document.querySelectorAll('.countdown').forEach((cell) => {
    const expiresAt = cell.dataset.expires;
    const { text, expired } = expiryLabel(expiresAt || null);
    cell.textContent = text;
    cell.classList.toggle('expired', expired);
  });
}

// ---------- Account + Settings ----------

let signInBusy = false;

async function runSignIn(button, fallbackLabel) {
  if (signInBusy) return;
  signInBusy = true;
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = 'Signing in...';

  const result = await window.bingoshare.startSignIn();

  button.disabled = false;
  button.textContent = fallbackLabel || originalText;
  signInBusy = false;

  if (result.ok) {
    loadAll();
  }
}

async function loadAll() {
  const account = await window.bingoshare.getAccount();
  const avatar = document.getElementById('accountAvatar');
  const dotBadge = document.getElementById('accountDotBadge');
  const nameEl = document.getElementById('accountName');
  const emailEl = document.getElementById('accountEmail');
  const settingsLabel = document.getElementById('settingsAccountLabel');
  const settingsEmail = document.getElementById('settingsAccountEmail');

  if (account.signedIn) {
    dotBadge.className = 'dot-badge on';
    nameEl.textContent = account.name || 'Signed in';
    emailEl.textContent = account.email || '';
    avatar.src = account.photoLink || '';
    avatar.style.visibility = account.photoLink ? 'visible' : 'hidden';
    settingsLabel.textContent = account.name || 'Signed in';
    settingsEmail.textContent = account.email || '';
  } else {
    dotBadge.className = 'dot-badge off';
    nameEl.textContent = 'Not signed in';
    emailEl.textContent = '';
    avatar.style.visibility = 'hidden';
    settingsLabel.textContent = 'Not signed in';
    settingsEmail.textContent = 'Sign in to start sharing files';
  }

  // Sidebar sign-in button / account switcher
  const sidebarSignIn = document.getElementById('signInSidebarBtn');
  const switcherWrap = document.getElementById('accountSwitcherWrap');
  const switcherSelect = document.getElementById('accountSwitcher');
  const accounts = await window.bingoshare.listAccounts();

  if (!account.signedIn) {
    sidebarSignIn.style.display = 'block';
    switcherWrap.style.display = 'none';
  } else {
    sidebarSignIn.style.display = 'none';
    if (accounts.length > 1) {
      switcherWrap.style.display = 'block';
      switcherSelect.innerHTML =
        accounts
          .map(
            (a) =>
              `<option value="${escapeHtml(a.email)}" ${a.active ? 'selected' : ''}>${escapeHtml(
                a.name || a.email
              )}</option>`
          )
          .join('') + '<option value="__add__">+ Add account</option>';
    } else {
      switcherWrap.style.display = 'none';
    }
  }

  // Settings → Account card buttons
  const addAccountBtn = document.getElementById('addAccountBtn');
  const signOutBtn = document.getElementById('signOutBtn');
  const signInBtn = document.getElementById('signInBtn');
  if (account.signedIn) {
    addAccountBtn.style.display = '';
    signOutBtn.style.display = '';
    signInBtn.style.display = 'none';
  } else {
    addAccountBtn.style.display = 'none';
    signOutBtn.style.display = 'none';
    signInBtn.style.display = '';
  }

  shares = await window.bingoshare.getShares();
  renderHistory();

  const settings = await window.bingoshare.getSettings();
  document.getElementById('defaultExpiry').value = settings.defaultExpiry;
  const toggle = document.getElementById('autostartToggle');
  toggle.setAttribute('aria-checked', String(!!settings.autostart));
}

document.getElementById('defaultExpiry').addEventListener('change', (e) => {
  window.bingoshare.saveSettings({ defaultExpiry: e.target.value });
});

document.getElementById('autostartToggle').addEventListener('click', () => {
  const toggle = document.getElementById('autostartToggle');
  const next = toggle.getAttribute('aria-checked') !== 'true';
  toggle.setAttribute('aria-checked', String(next));
  toggle.classList.add('hop');
  setTimeout(() => toggle.classList.remove('hop'), 350);
  window.bingoshare.saveSettings({ autostart: next });
});

document.getElementById('signOutBtn').addEventListener('click', async () => {
  await window.bingoshare.signOut();
  loadAll();
});

document.getElementById('signInSidebarBtn').addEventListener('click', (e) => {
  runSignIn(e.currentTarget, 'Sign in with Google');
});

document.getElementById('signInBtn').addEventListener('click', (e) => {
  runSignIn(e.currentTarget, 'Sign in with Google');
});

document.getElementById('addAccountBtn').addEventListener('click', (e) => {
  runSignIn(e.currentTarget, 'Add account');
});

document.getElementById('accountSwitcher').addEventListener('change', async (e) => {
  const value = e.target.value;
  if (value === '__add__') {
    await window.bingoshare.startSignIn();
  } else {
    await window.bingoshare.switchAccount(value);
  }
  loadAll();
});

setInterval(tickCountdowns, 1000);
loadAll();
setInterval(loadAll, 10000);

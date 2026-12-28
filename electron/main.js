const { app, BrowserWindow, ipcMain, clipboard, Tray, Menu, nativeImage, Notification } = require('electron');
const path = require('path');
const fs = require('fs');

const { google } = require('googleapis');
const { authorize, startSignIn } = require('./core/auth');
const {
  uploadFile,
  readShares,
  writeShares,
  removeShareEntry,
  updateShareExpiry,
  deleteFromDrive,
  revokeAccess,
  restoreAccess,
} = require('./core/upload');
const { getSettings, saveSettings } = require('./core/settings');
const {
  getAccount,
  signOut,
  listAccounts,
  switchAccount,
  removeAccount,
  setAccount,
} = require('./core/account');
const { makeError } = require('./core/errors');
const { logError } = require('./core/errorLog');

let tray = null;
let dashboardWin = null;
let uploadWin = null;
let isQuitting = false;

// Timers for immediate expiry enforcement. Keyed by fileId. These revoke
// public access the instant a share is due to expire, instead of waiting
// for the next cleanup cycle. This only covers time the app is running;
// run-cleanup.bat (via Task Scheduler) remains the safety net for shares
// that expire while BingoShare isn't open (e.g. computer was off).
const expiryTimers = new Map();

// In-process cleanup: runs the same "delete expired files from Drive"
// logic the scheduled task does, but directly inside this already-running
// process instead of spawning an external node/cmd/vbs chain. This is the
// primary cleanup path whenever the app is open (which, with autostart on,
// is effectively always) — it avoids ever creating a console window, so
// there's nothing for Task Scheduler or any terminal app to flash. The
// scheduled task stays in place purely as a fallback for the case where
// the app isn't running when something expires.
const CLEANUP_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
let cleanupTimer = null;

async function runCleanupCycle() {
  let shares;
  try {
    shares = readShares();
  } catch (e) {
    logError(makeError('BGS301', e.message), 'main.js:runCleanupCycle:readShares');
    return;
  }

  if (!shares.length) return;

  const now = Date.now();
  const remaining = [];
  let deletedCount = 0;

  for (const item of shares) {
    const isExpired = item.expiresAt && Date.parse(item.expiresAt) <= now;
    if (!isExpired) {
      remaining.push(item);
      continue;
    }

    try {
      await deleteFromDrive(item.fileId);
      deletedCount++;
    } catch (e) {
      // deleteFromDrive already logs; keep the item so we retry next cycle
      // instead of silently losing track of a file that failed to delete.
      remaining.push(item);
    }
  }

  if (deletedCount > 0) {
    try {
      writeShares(remaining);
    } catch (e) {
      logError(makeError('BGS206', e.message), 'main.js:runCleanupCycle:writeShares');
    }
  }
}

function startCleanupLoop() {
  if (cleanupTimer) clearInterval(cleanupTimer);
  // Run once at startup to catch anything that expired while the app was
  // closed, then on the regular interval after that.
  runCleanupCycle();
  cleanupTimer = setInterval(runCleanupCycle, CLEANUP_INTERVAL_MS);
}

function notifyError(err) {
  if (!err || !err.userFacing) return;
  try {
    new Notification({
      title: 'BingoShare',
      body: err.shortMessage || err.message,
    }).show();
  } catch (_) {
    // Notifications aren't available in every environment; never crash on this.
  }
}

function scheduleExpiry(entry) {
  if (!entry || !entry.expiresAt || !entry.fileId) return;

  const existing = expiryTimers.get(entry.fileId);
  if (existing) clearTimeout(existing);

  const msUntilExpiry = new Date(entry.expiresAt).getTime() - Date.now();

  const runRevoke = () => {
    expiryTimers.delete(entry.fileId);
    revokeAccess(entry.fileId).catch((e) => {
      const err = e.code ? e : makeError('BGS302', e.message);
      logError(err, 'main.js:scheduleExpiry');
    });
  };

  if (msUntilExpiry <= 0) {
    runRevoke();
    return;
  }

  expiryTimers.set(entry.fileId, setTimeout(runRevoke, msUntilExpiry));
}

function scheduleAllPendingExpiries() {
  try {
    const shares = readShares();
    shares.forEach(scheduleExpiry);
  } catch (e) {
    logError(makeError('BGS301', e.message), 'main.js:scheduleAllPendingExpiries');
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
  handleLaunchArgs(argv);
});

  app.whenReady().then(() => {
    applyAutostartSetting();
    createTray();
    scheduleAllPendingExpiries();
    startCleanupLoop();
    handleLaunchArgs(process.argv);
  });

  app.on('window-all-closed', (e) => {
    // Persistent app: never quit just because windows closed.
    e.preventDefault?.();
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });
}

function applyAutostartSetting() {
  const settings = getSettings();
  app.setLoginItemSettings({ openAtLogin: !!settings.autostart });
}

function trayIconPath() {
  const iconPath = path.join(__dirname, 'assets', 'tray.png');
  if (fs.existsSync(iconPath)) {
    return iconPath;
  }
  logError(makeError('BGS404'), 'main.js:trayIconPath');
  return null;
}

function createTray() {
  const iconPath = trayIconPath();
  const image = iconPath
    ? nativeImage.createFromPath(iconPath)
    : nativeImage.createEmpty();

  tray = new Tray(image);
  tray.setToolTip('BingoShare');

  const menu = Menu.buildFromTemplate([
    { label: 'Open Dashboard', click: () => openDashboard() },
    { type: 'separator' },
    {
      label: 'Quit BingoShare',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on('click', () => openDashboard());
}

function parseArgs(argv) {
  // Drop the exe/electron entry point and any --flag style switches
  // (Electron/Chromium can inject its own switches when forwarding
  // a second-instance launch, e.g. "--allow-file-access-from-files").
  const candidates = argv.slice(1).filter((a) => !a.startsWith('--'));

  // The real file path is whichever candidate actually points to an
  // existing file on disk (not a directory, not a flag).
  const filePath = candidates.find((a) => {
    try {
      return fs.existsSync(a) && fs.statSync(a).isFile();
    } catch (_) {
      return false;
    }
  }) || null;

  // Expiry is whatever candidate comes right after the file path.
  const idx = filePath ? candidates.indexOf(filePath) : -1;
  const expiry = (idx >= 0 ? candidates[idx + 1] : null) || getSettings().defaultExpiry || '1h';

  return { filePath, expiry };
}

function handleLaunchArgs(argv) {
  const { filePath, expiry } = parseArgs(argv);
  if (filePath) {
    openUploadWindow(filePath, expiry);
  } else if (argv.length > 1) {
    // We were launched with arguments but couldn't find a real file path
    // among them — worth knowing about if a user reports "nothing happens".
    logError(makeError('BGS403', JSON.stringify(argv)), 'main.js:handleLaunchArgs');
  }
}

function openDashboard() {
  if (dashboardWin && !dashboardWin.isDestroyed()) {
    dashboardWin.show();
    dashboardWin.focus();
    return;
  }

  dashboardWin = new BrowserWindow({
    title: 'BingoShare Dashboard',
    width: 640,
    height: 560,
    backgroundColor: '#0e0e11',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  dashboardWin.loadFile('dashboard.html');

  dashboardWin.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      dashboardWin.hide();
    }
  });
}

function openUploadWindow(filePath, expiry) {
  uploadWin = new BrowserWindow({
    title: 'BingoShare',
    width: 520,
    height: 300,
    resizable: false,
    backgroundColor: '#0e0e11',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  uploadWin.loadFile('index.html');

  uploadWin.webContents.once('did-finish-load', () => {
    runUploadFlow(uploadWin, filePath, expiry);
  });

  uploadWin.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      uploadWin.hide();
    }
  });
}

function send(win, channel, payload) {
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
}

async function runUploadFlow(win, filePath, expiry) {
  try {
    send(win, 'meta', { fileName: path.basename(filePath), expiry });
    send(win, 'status', { phase: 'checking-auth', message: 'Checking Google sign-in...' });

    const account = getAccount();
    if (!account.signedIn) {
      send(win, 'status', {
        phase: 'waiting-signin',
        message: 'Waiting for Google sign-in in your browser...',
      });
    }

    let focused = false;
    const file = await uploadFile(
      filePath,
      expiry,
      (progress) => {
        if (!focused) {
          focused = true;
          win.show();
          win.focus();
        }
        send(win, 'progress', progress);
      },
      (statusInfo) => {
        if (statusInfo.phase === 'signed-in') {
          send(win, 'status', {
            phase: 'signed-in',
            message: statusInfo.email ? `Signed in as ${statusInfo.email}` : 'Signed in to Google',
          });
        }
      }
    );

    // Enforce this share's expiry immediately when it comes due, rather
    // than waiting for the next 30-minute cleanup cycle.
    scheduleExpiry(file);

    let link = file.webContentLink || file.webViewLink;
    try {
      clipboard.writeText(link);
    } catch (e) {
      const err = makeError('BGS207', e.message);
      logError(err, 'main.js:runUploadFlow:clipboard');
      notifyError(err);
    }

    send(win, 'done', {
      name: file.name,
      link,
      expiresAt: file.expiresAt,
      copied: true,
    });
  } catch (e) {
    const err = e.code ? e : makeError('BGS203', e.message || String(e));
    logError(err, 'main.js:runUploadFlow');
    notifyError(err);
    send(win, 'status', { phase: 'error', message: err.shortMessage || err.message });
  }
}

// --- IPC handlers (shared across upload + dashboard windows) ---

ipcMain.handle('copy-link', (_event, text) => {
  try {
    clipboard.writeText(text);
    return true;
  } catch (e) {
    const err = makeError('BGS207', e.message);
    logError(err, 'main.js:ipc:copy-link');
    notifyError(err);
    return false;
  }
});

ipcMain.handle('get-account', () => {
  try {
    return getAccount();
  } catch (e) {
    logError(makeError('BGS401', e.message), 'main.js:ipc:get-account');
    return { signedIn: false };
  }
});

ipcMain.handle('get-shares', () => {
  try {
    return readShares();
  } catch (e) {
    logError(makeError('BGS301', e.message), 'main.js:ipc:get-shares');
    return [];
  }
});

ipcMain.handle('get-settings', () => {
  try {
    return getSettings();
  } catch (e) {
    logError(makeError('BGS401', e.message), 'main.js:ipc:get-settings');
    return {};
  }
});

ipcMain.handle('save-settings', (_event, partial) => {
  try {
    const updated = saveSettings(partial);
    applyAutostartSetting();
    return updated;
  } catch (e) {
    const err = makeError('BGS401', e.message);
    logError(err, 'main.js:ipc:save-settings');
    notifyError(err);
    return getSettings();
  }
});

ipcMain.handle('remove-share', async (_event, { fileId, alsoFromDrive }) => {
  try {
    if (alsoFromDrive) {
      await deleteFromDrive(fileId);
    }
    const timer = expiryTimers.get(fileId);
    if (timer) {
      clearTimeout(timer);
      expiryTimers.delete(fileId);
    }
    const updated = removeShareEntry(fileId);
    return { ok: true, shares: updated };
  } catch (e) {
    const err = e.code ? e : makeError('BGS302', e.message || String(e));
    logError(err, 'main.js:ipc:remove-share');
    notifyError(err);
    return { ok: false, error: err.shortMessage || err.message };
  }
});

ipcMain.handle('extend-share', async (_event, { fileId, duration }) => {
  try {
    // Restore public access first in case this share already expired and
    // had its "anyone" permission revoked — otherwise extending the
    // deadline alone leaves the link broken even though it's "not expired".
    await restoreAccess(fileId);
    const updated = updateShareExpiry(fileId, duration);
    const entry = updated.find((s) => s.fileId === fileId);
    if (entry) scheduleExpiry(entry);
    return { ok: true, shares: updated };
  } catch (e) {
    const err = e.code ? e : makeError('BGS206', e.message || String(e));
    logError(err, 'main.js:ipc:extend-share');
    notifyError(err);
    return { ok: false, error: err.shortMessage || err.message };
  }
});

ipcMain.handle('sign-out', () => {
  try {
    signOut();
    return true;
  } catch (e) {
    const err = makeError('BGS406', e.message);
    logError(err, 'main.js:ipc:sign-out');
    notifyError(err);
    return false;
  }
});

// --- Multi-account IPC handlers ---

ipcMain.handle('list-accounts', () => {
  try {
    return listAccounts();
  } catch (e) {
    logError(makeError('BGS401', e.message), 'main.js:ipc:list-accounts');
    return [];
  }
});

ipcMain.handle('start-signin', async () => {
  try {
    const client = await startSignIn();
    const drive = google.drive({ version: 'v3', auth: client });
    const about = await drive.about.get({ fields: 'user(displayName,emailAddress,photoLink)' });
    const user = about.data.user || {};

    if (!user.emailAddress) {
      throw makeError('BGS405', 'No email returned from Google');
    }

    setAccount({
      email: user.emailAddress,
      name: user.displayName || null,
      photoLink: user.photoLink || null,
    });

    scheduleAllPendingExpiries();
    return { ok: true, account: getAccount() };
  } catch (e) {
    const err = e.code ? e : makeError('BGS105', e.message || String(e));
    logError(err, 'main.js:ipc:start-signin');
    notifyError(err);
    return { ok: false, error: err.shortMessage || err.message };
  }
});

ipcMain.handle('switch-account', (_event, email) => {
  try {
    const account = switchAccount(email);
    scheduleAllPendingExpiries();
    return { ok: true, account };
  } catch (e) {
    const err = makeError('BGS401', e.message);
    logError(err, 'main.js:ipc:switch-account');
    notifyError(err);
    return { ok: false, error: err.shortMessage || err.message };
  }
});

ipcMain.handle('remove-account', (_event, email) => {
  try {
    const account = removeAccount(email);
    return { ok: true, account };
  } catch (e) {
    const err = makeError('BGS406', e.message);
    logError(err, 'main.js:ipc:remove-account');
    notifyError(err);
    return { ok: false, error: err.shortMessage || err.message };
  }
});

const { app, BrowserWindow, ipcMain, clipboard, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const { authorize } = require('./core/auth');
const { uploadFile, readShares, removeShareEntry, updateShareExpiry, deleteFromDrive } = require('./core/upload');
const { getSettings, saveSettings } = require('./core/settings');
const { getAccount, signOut } = require('./core/account');

let tray = null;
let dashboardWin = null;
let uploadWin = null;
let isQuitting = false;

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

    const link = file.webContentLink || file.webViewLink;
    clipboard.writeText(link);

    send(win, 'done', {
      name: file.name,
      link,
      expiresAt: file.expiresAt,
      copied: true,
    });
  } catch (err) {
    send(win, 'status', { phase: 'error', message: err.message || String(err) });
  }
}

// --- IPC handlers (shared across upload + dashboard windows) ---

ipcMain.handle('copy-link', (_event, text) => {
  clipboard.writeText(text);
  return true;
});

ipcMain.handle('get-account', () => getAccount());

ipcMain.handle('get-shares', () => {
  try {
    return readShares();
  } catch (_) {
    return [];
  }
});

ipcMain.handle('get-settings', () => getSettings());

ipcMain.handle('save-settings', (_event, partial) => {
  const updated = saveSettings(partial);
  applyAutostartSetting();
  return updated;
});

ipcMain.handle('remove-share', async (_event, { fileId, alsoFromDrive }) => {
  try {
    if (alsoFromDrive) {
      await deleteFromDrive(fileId);
    }
    const updated = removeShareEntry(fileId);
    return { ok: true, shares: updated };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

ipcMain.handle('extend-share', async (_event, { fileId, duration }) => {
  try {
    const updated = updateShareExpiry(fileId, duration);
    return { ok: true, shares: updated };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

ipcMain.handle('sign-out', () => {
  signOut();
  return true;
});
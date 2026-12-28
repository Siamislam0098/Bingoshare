const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');
const { authorize } = require('./auth');
const { makeError } = require('./errors');
const { logError } = require('./errorLog');

const EXPIRY_MS = {
  '5m': 5 * 60 * 1000,
  '10m': 10 * 60 * 1000,
  '30m': 30 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
};

const MIME_TYPES = {
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
};

const DATA_DIR = path.join(process.env.LOCALAPPDATA || __dirname, 'BingoShare');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
const SHARES_PATH = path.join(DATA_DIR, 'shares.json');

function readShares() {
  if (!fs.existsSync(SHARES_PATH)) {
    return [];
  }
  try {
    return JSON.parse(fs.readFileSync(SHARES_PATH, 'utf8'));
  } catch (e) {
    const err = makeError('BGS301', e.message);
    logError(err, 'upload.js:readShares');
    return [];
  }
}

function writeShares(list) {
  try {
    fs.writeFileSync(SHARES_PATH, JSON.stringify(list, null, 2));
  } catch (e) {
    const err = makeError('BGS206', e.message);
    logError(err, 'upload.js:writeShares');
    throw err;
  }
}

function recordShare(entry) {
  const list = readShares();
  list.push(entry);
  writeShares(list);
}

function removeShareEntry(fileId) {
  const list = readShares().filter((s) => s.fileId !== fileId);
  writeShares(list);
  return list;
}

function updateShareExpiry(fileId, duration) {
  const expiresAt =
    duration === 'never' ? null : new Date(Date.now() + EXPIRY_MS[duration]).toISOString();
  const list = readShares().map((s) => (s.fileId === fileId ? { ...s, expiresAt } : s));
  writeShares(list);
  return list;
}

// Revoke the public ("anyone") permission on a file without deleting the
// file itself. Used to enforce expiry the instant it's due, instead of
// waiting for the next scheduled cleanup run. After this, visiting the
// link shows Google's own "you need access" page instead of downloading.
async function revokeAccess(fileId) {
  const auth = await authorize();
  const drive = google.drive({ version: 'v3', auth });

  try {
    const perms = await drive.permissions.list({ fileId, fields: 'permissions(id,type)' });
    const anyone = (perms.data.permissions || []).find((p) => p.type === 'anyone');
    if (anyone) {
      await drive.permissions.delete({ fileId, permissionId: anyone.id });
    }
  } catch (e) {
    if (e.code === 404) {
      // File already gone — nothing to revoke.
      const err = makeError('BGS303', e.message);
      logError(err, 'upload.js:revokeAccess');
      return;
    }
    const err = makeError('BGS302', e.message);
    logError(err, 'upload.js:revokeAccess');
    throw err;
  }
}

// Re-grant public ("anyone") read access if it was previously revoked.
// Needed when a user extends an already-expired share's deadline — without
// this, extending the expiry only pushes the timestamp forward but leaves
// the file inaccessible, since revokeAccess already removed the permission.
async function restoreAccess(fileId) {
  const auth = await authorize();
  const drive = google.drive({ version: 'v3', auth });

  try {
    const perms = await drive.permissions.list({ fileId, fields: 'permissions(id,type)' });
    const hasAnyone = (perms.data.permissions || []).some((p) => p.type === 'anyone');
    if (!hasAnyone) {
      await drive.permissions.create({
        fileId,
        requestBody: { role: 'reader', type: 'anyone' },
      });
    }
  } catch (e) {
    const err = makeError('BGS205', e.message);
    logError(err, 'upload.js:restoreAccess');
    throw err;
  }
}

async function deleteFromDrive(fileId) {
  const auth = await authorize();
  const drive = google.drive({ version: 'v3', auth });
  try {
    await drive.files.delete({ fileId });
  } catch (e) {
    if (e.code === 404) {
      const err = makeError('BGS303', e.message);
      logError(err, 'upload.js:deleteFromDrive');
      return; // already gone — treat as success
    }
    const err = makeError('BGS302', e.message);
    logError(err, 'upload.js:deleteFromDrive');
    throw err;
  }
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let val = bytes / 1024;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(1)} ${units[i]}`;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--';
  const s = Math.ceil(seconds);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins}m`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function createProgressStream(filePath, totalBytes, onProgress) {
  const stream = fs.createReadStream(filePath, { highWaterMark: 1024 * 1024 });
  const startTime = Date.now();
  const samples = [];
  let lastRender = 0;

  const emit = (force = false) => {
    const now = Date.now();
    if (!force && now - lastRender < 150) return;
    lastRender = now;

    const uploaded = Math.min(stream.bytesRead, totalBytes);
    samples.push({ t: now, bytes: uploaded });
    while (samples.length > 0 && now - samples[0].t > 2000) {
      samples.shift();
    }

    const ratio = totalBytes > 0 ? uploaded / totalBytes : 1;
    const pct = Number((ratio * 100).toFixed(1));

    const windowSpanSec =
      samples.length >= 2 ? (samples[samples.length - 1].t - samples[0].t) / 1000 : 0;
    const windowBytes =
      samples.length >= 2 ? samples[samples.length - 1].bytes - samples[0].bytes : 0;
    const elapsedSec = (now - startTime) / 1000;

    const speed =
      windowSpanSec > 0.25
        ? windowBytes / windowSpanSec
        : elapsedSec > 0.2
          ? uploaded / elapsedSec
          : 0;

    const speedMBs = Number((speed / (1024 * 1024)).toFixed(2));
    const remainingBytes = Math.max(0, totalBytes - uploaded);
    const etaSec = speed > 0 ? remainingBytes / speed : Infinity;

    if (typeof onProgress === 'function') {
      onProgress({
        uploaded,
        totalBytes,
        pct,
        speed,
        speedMBs,
        etaSec,
        speedText: `${speedMBs.toFixed(2)} MB/s`,
        etaText: formatDuration(etaSec),
        done: force,
      });
    } else {
      const barWidth = 24;
      const filled = Math.round(ratio * barWidth);
      const bar = '#'.repeat(filled) + '-'.repeat(Math.max(0, barWidth - filled));
      const line = `[${bar}] ${pct.toFixed(1)}% | ${formatBytes(uploaded)}/${formatBytes(totalBytes)} | ${speedMBs.toFixed(2)} MB/s | ETA ${formatDuration(etaSec)}`;
      process.stdout.write(`\r${line.padEnd(78, ' ')}`);
    }
  };

  stream.on('data', () => emit(false));
  stream.on('end', () => {
    emit(true);
    if (typeof onProgress !== 'function') {
      process.stdout.write('\n');
    }
  });
  stream.on('error', (e) => {
    const err = makeError('BGS202', e.message);
    logError(err, 'upload.js:createProgressStream');
    stream.emit('bingoshare-error', err);
  });

  return stream;
}

async function uploadFile(filePath, expiry = '1h', onProgress = null, onStatus = null) {
  const auth = await authorize();
  const drive = google.drive({ version: 'v3', auth });

  try {
    const about = await drive.about.get({ fields: 'user(displayName,emailAddress,photoLink)' });
    const user = about.data.user || {};
    require('./account').setAccount({
      email: user.emailAddress || null,
      name: user.displayName || null,
      photoLink: user.photoLink || null,
    });
    if (typeof onStatus === 'function') {
      onStatus({ phase: 'signed-in', email: user.emailAddress });
    }
  } catch (e) {
    logError(makeError('BGS405', e.message), 'upload.js:uploadFile:about');
    if (typeof onStatus === 'function') {
      onStatus({ phase: 'signed-in', email: null });
    }
  }

  const resolvedPath = path.resolve(filePath);

  if (!fs.existsSync(resolvedPath)) {
    const err = makeError('BGS201', resolvedPath);
    logError(err, 'upload.js:uploadFile:fileCheck');
    throw err;
  }

  let totalBytes;
  try {
    ({ size: totalBytes } = fs.statSync(resolvedPath));
  } catch (e) {
    const err = makeError('BGS202', e.message);
    logError(err, 'upload.js:uploadFile:stat');
    throw err;
  }

  const mediaStream = createProgressStream(resolvedPath, totalBytes, onProgress);

  let created;
  try {
    created = await drive.files.create({
      requestBody: { name: path.basename(resolvedPath) },
      media: {
        mimeType: getMimeType(resolvedPath),
        body: mediaStream,
      },
      fields: 'id, name, webViewLink, webContentLink',
    });
  } catch (e) {
    const quotaExceeded =
      e.code === 403 && /quota/i.test(e.message || '');
    const err = quotaExceeded
      ? makeError('BGS204', e.message)
      : makeError('BGS203', e.message);
    logError(err, 'upload.js:uploadFile:filesCreate');
    throw err;
  }

  const fileId = created.data.id;

  try {
    await drive.permissions.create({
      fileId,
      requestBody: { role: 'reader', type: 'anyone' },
    });
  } catch (e) {
    const err = makeError('BGS205', e.message);
    logError(err, 'upload.js:uploadFile:permissionsCreate');
    throw err;
  }

  const expiresAt =
    expiry === 'never'
      ? null
      : (() => {
          const delta = EXPIRY_MS[expiry];
          if (!delta) {
            const err = makeError('BGS403', `Unsupported expiry "${expiry}"`);
            logError(err, 'upload.js:uploadFile:expiryLookup');
            throw err;
          }
          return new Date(Date.now() + delta).toISOString();
        })();

  const entry = {
    fileId,
    name: created.data.name,
    webViewLink: created.data.webViewLink,
    webContentLink: created.data.webContentLink,
    expiresAt,
    createdAt: new Date().toISOString(),
  };

  recordShare(entry);
  return entry;
}

module.exports = {
  uploadFile,
  readShares,
  writeShares,
  removeShareEntry,
  updateShareExpiry,
  deleteFromDrive,
  revokeAccess,
  restoreAccess,
  SHARES_PATH,
};

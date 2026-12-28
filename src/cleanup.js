const fs = require('fs');
const { google } = require('googleapis');
const { authorize } = require('./auth');
const { readShares, SHARES_PATH } = require('./upload');
const { makeError } = require('./errors');
const { logError } = require('./errorLog');

async function cleanupExpired() {
  const shares = readShares();
  if (shares.length === 0) {
    console.log('No shares recorded.');
    return;
  }

  const now = Date.now();
  const remaining = [];
  let deletedCount = 0;
  let drive = null;

  for (const item of shares) {
    const isExpired = item.expiresAt && Date.parse(item.expiresAt) <= now;
    if (!isExpired) {
      remaining.push(item);
      continue;
    }

    if (!drive) {
      try {
        const auth = await authorize();
        drive = google.drive({ version: 'v3', auth });
      } catch (e) {
        const err = makeError('BGS304', e.message);
        logError(err, 'cleanup.js:authorize');
        console.error(err.shortMessage);
        // Can't reach Drive this run — keep every remaining item and try
        // again next scheduled run instead of losing track of them.
        remaining.push(item, ...shares.slice(shares.indexOf(item) + 1));
        break;
      }
    }

    try {
      await drive.files.delete({ fileId: item.fileId });
      console.log(`Deleted expired file: ${item.name} (${item.fileId})`);
      deletedCount++;
    } catch (err) {
      if (err.code === 404) {
        logError(makeError('BGS303', err.message), 'cleanup.js:filesDelete');
        console.log(`Already missing on Drive, removing record: ${item.fileId}`);
        deletedCount++;
      } else {
        const wrapped = makeError('BGS302', err.message);
        logError(wrapped, 'cleanup.js:filesDelete');
        console.error(`Failed to delete ${item.fileId}: ${err.message}`);
        remaining.push(item);
      }
    }
  }

  try {
    fs.writeFileSync(SHARES_PATH, JSON.stringify(remaining, null, 2));
  } catch (e) {
    logError(makeError('BGS206', e.message), 'cleanup.js:writeShares');
  }
  console.log(`Cleanup finished. Deleted: ${deletedCount}, Kept: ${remaining.length}`);
}

cleanupExpired().catch((err) => {
  logError(err.code ? err : makeError('BGS302', err.message || String(err)), 'cleanup.js:top-level');
  console.error(err.message || err);
  process.exit(1);
});

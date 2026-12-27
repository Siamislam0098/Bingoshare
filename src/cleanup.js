const fs = require('fs');
const { google } = require('googleapis');
const { authorize } = require('./auth');
const { readShares, SHARES_PATH } = require('./upload');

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
      const auth = await authorize();
      drive = google.drive({ version: 'v3', auth });
    }

    try {
      await drive.files.delete({ fileId: item.fileId });
      console.log(`Deleted expired file: ${item.name} (${item.fileId})`);
      deletedCount++;
    } catch (err) {
      if (err.code === 404) {
        console.log(`Already missing on Drive, removing record: ${item.fileId}`);
        deletedCount++;
      } else {
        console.error(`Failed to delete ${item.fileId}: ${err.message}`);
        remaining.push(item);
      }
    }
  }

  fs.writeFileSync(SHARES_PATH, JSON.stringify(remaining, null, 2));
  console.log(`Cleanup finished. Deleted: ${deletedCount}, Kept: ${remaining.length}`);
}

cleanupExpired().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
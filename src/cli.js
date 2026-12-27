const { execFileSync } = require('child_process');
const { authorize } = require('./auth');
const { uploadFile } = require('./upload');

function copyToClipboard(text) {
  if (!text || process.platform !== 'win32') {
    return false;
  }
  try {
    execFileSync('clip', { input: text });
    return true;
  } catch {
    return false;
  }
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let filePath = null;
  let expiry = '1h';
  let jsonProgress = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--expiry' && args[i + 1]) {
      expiry = args[i + 1];
      i++;
    } else if (args[i] === '--json-progress') {
      jsonProgress = true;
    } else if (!filePath) {
      filePath = args[i];
    }
  }
  return { filePath, expiry, jsonProgress };
}

async function main() {
  const { filePath, expiry, jsonProgress } = parseArgs(process.argv);

  if (!filePath) {
    await authorize();
    console.log('Authorized! Token saved.');
    return;
  }

  if (!jsonProgress) {
    console.log(`Uploading ${filePath} (expiry: ${expiry})...`);
  }

  const file = await uploadFile(filePath, expiry, jsonProgress ? (p) => {
    process.stdout.write(JSON.stringify({ type: 'progress', ...p }) + '\n');
  } : null);

  const link = file.webContentLink || file.webViewLink;
  const copied = copyToClipboard(link);

  if (jsonProgress) {
    process.stdout.write(JSON.stringify({
      type: 'done',
      name: file.name,
      directLink: file.webContentLink || null,
      viewLink: file.webViewLink,
      expiresAt: file.expiresAt,
      copied,
    }) + '\n');
    return;
  }

  console.log(`Done: ${file.name}`);
  console.log(`Direct link: ${file.webContentLink || 'n/a'}`);
  console.log(`View link: ${file.webViewLink}`);
  console.log(`Expires: ${file.expiresAt || 'never'}`);
  if (copied) {
    console.log('Copied link to clipboard.');
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
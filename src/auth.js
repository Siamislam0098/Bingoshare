const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');
const http = require('http');
const url = require('url');
const { exec } = require('child_process');
const { makeError } = require('./errors');
const { logError } = require('./errorLog');

const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

const DATA_DIR = path.join(process.env.LOCALAPPDATA || __dirname, 'BingoShare');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const ACCOUNTS_DIR = path.join(DATA_DIR, 'accounts');
if (!fs.existsSync(ACCOUNTS_DIR)) {
  fs.mkdirSync(ACCOUNTS_DIR, { recursive: true });
}

// A freshly-completed sign-in is saved here first, because we don't know
// which Google account it belongs to until the caller does a
// drive.about.get() afterwards. account.js's setAccount() moves it into
// its final per-account slot once the email is known.
const PENDING_TOKEN_PATH = path.join(ACCOUNTS_DIR, '_pending.token.json');

const LEGACY_TOKEN_PATH = path.join(DATA_DIR, 'token.json');
const LEGACY_ACCOUNT_PATH = path.join(DATA_DIR, 'account.json');

const CREDENTIALS_PATH = path.join(__dirname, '..', 'credentials', 'client_secret.json');

function sanitizeEmail(email) {
  return (email || 'unknown').toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function tokenPathFor(email) {
  return path.join(ACCOUNTS_DIR, `${sanitizeEmail(email)}.token.json`);
}

// One-time migration: if this is an upgrade from the single-account
// version, the old token.json/account.json get adopted as the first
// entry in the new per-account layout instead of being silently ignored
// (which would otherwise look like being signed out after updating).
function migrateLegacyIfNeeded() {
  if (!fs.existsSync(LEGACY_TOKEN_PATH)) return;

  let email = null;
  if (fs.existsSync(LEGACY_ACCOUNT_PATH)) {
    try {
      email = JSON.parse(fs.readFileSync(LEGACY_ACCOUNT_PATH, 'utf8')).email || null;
    } catch (_) {
      // ignore — we'll fall back to the pending-token path below
    }
  }

  try {
    if (email) {
      fs.renameSync(LEGACY_TOKEN_PATH, tokenPathFor(email));
      if (fs.existsSync(LEGACY_ACCOUNT_PATH)) {
        // account.js owns profile files; just leave the data where
        // account.js's own migration-aware getAccount/listAccounts can
        // find it the first time they run (handled there).
      }
      const { saveSettings } = require('./settings');
      saveSettings({ activeAccount: email });
    } else {
      fs.renameSync(LEGACY_TOKEN_PATH, PENDING_TOKEN_PATH);
    }
  } catch (e) {
    logError(makeError('BGS106', e.message), 'auth.js:migrateLegacyIfNeeded');
  }
}

function getOAuthClient() {
  let credentials;
  try {
    const raw = fs.readFileSync(CREDENTIALS_PATH, 'utf8');
    try {
      credentials = JSON.parse(raw);
    } catch (e) {
      const err = makeError('BGS102', e.message);
      logError(err, 'auth.js:getOAuthClient:parse');
      throw err;
    }
  } catch (e) {
    if (e.code) throw e; // already a BingoShare error
    const err = makeError('BGS101', e.message);
    logError(err, 'auth.js:getOAuthClient:read');
    throw err;
  }

  const config = credentials.installed || credentials.web;
  const { client_id, client_secret } = config;
  return new google.auth.OAuth2(
    client_id,
    client_secret,
    'http://localhost:3000/oauth2callback'
  );
}

function openInBrowser(targetUrl) {
  if (process.platform === 'win32') {
    exec(`start "" "${targetUrl}"`);
  } else if (process.platform === 'darwin') {
    exec(`open "${targetUrl}"`);
  } else {
    exec(`xdg-open "${targetUrl}"`);
  }
}

// Runs the interactive browser sign-in flow and saves the resulting token
// to PENDING_TOKEN_PATH (see note above on why it's "pending").
// forcePicker=true makes Google always show the account chooser, even if
// the browser is already signed in somewhere — used when the user
// explicitly asks to add/switch accounts rather than just signing in for
// the first time.
function runInteractiveSignIn(oAuth2Client, forcePicker) {
  return new Promise((resolve, reject) => {
    const authUrl = oAuth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: SCOPES,
      prompt: forcePicker ? 'select_account consent' : undefined,
    });

    let timedOut = false;
    let timeoutHandle = null;

    const server = http.createServer(async (req, res) => {
      if (!req.url || !req.url.startsWith('/oauth2callback')) {
        return;
      }

      clearTimeout(timeoutHandle);
      if (timedOut) {
        return;
      }

      const qs = new url.URL(req.url, 'http://localhost:3000').searchParams;
      const code = qs.get('code');
      const error = qs.get('error');

      if (error) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`Login failed: ${error}`);
        server.close();
        const err = makeError('BGS104', error);
        logError(err, 'auth.js:runInteractiveSignIn:oauthError');
        reject(err);
        return;
      }

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`
        <html>
        <head>
        <meta charset="UTF-8">
        <style>
          body { font-family: Segoe UI, sans-serif; background:#0e0e11; color:#f4f4f8;
                 display:flex; align-items:center; justify-content:center; height:100vh; margin:0; }
          .box { text-align:center; }
          .check { font-size:48px; color:#22c55e; }
        </style></head>
        <body>
          <div class="box">
            <div class="check">&#10003;</div>
            <h2>Signed in to BingoShare</h2>
            <p>You can close this tab — switching back automatically...</p>
          </div>
          <script>
            setTimeout(() => { window.close(); }, 1200);
          </script>
        </body>
        </html>
      `);
      server.close();

      try {
        const { tokens } = await oAuth2Client.getToken(code);
        oAuth2Client.setCredentials(tokens);
        fs.writeFileSync(PENDING_TOKEN_PATH, JSON.stringify(tokens, null, 2));
        resolve(oAuth2Client);
      } catch (e) {
        const err = makeError('BGS105', e.message);
        logError(err, 'auth.js:runInteractiveSignIn:getToken');
        reject(err);
      }
    });

    server.on('error', (e) => {
      const err = makeError('BGS108', e.message);
      logError(err, 'auth.js:runInteractiveSignIn:serverError');
      reject(err);
    });

    const SIGNIN_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes

    server.listen(3000, () => {
      openInBrowser(authUrl);

      timeoutHandle = setTimeout(() => {
        timedOut = true;
        server.close();
        const err = makeError('BGS103');
        logError(err, 'auth.js:runInteractiveSignIn:timeout');
        reject(err);
      }, SIGNIN_TIMEOUT_MS);
    });
  });
}

// Returns an authorized OAuth2 client for the given account email, or the
// currently active account if no email is given, or runs an interactive
// sign-in if neither has a usable token yet.
async function authorize(forceEmail) {
  migrateLegacyIfNeeded();

  const oAuth2Client = getOAuthClient();
  const { getSettings } = require('./settings');
  const email = forceEmail || getSettings().activeAccount || null;

  const tryLoad = (tokenPath) => {
    if (!fs.existsSync(tokenPath)) return false;
    try {
      const token = JSON.parse(fs.readFileSync(tokenPath, 'utf8'));
      oAuth2Client.setCredentials(token);
      return true;
    } catch (e) {
      const err = makeError('BGS106', e.message);
      logError(err, 'auth.js:authorize:readToken');
      try { fs.unlinkSync(tokenPath); } catch (_) {}
      return false;
    }
  };

  if (email && tryLoad(tokenPathFor(email))) return oAuth2Client;
  if (!email && tryLoad(PENDING_TOKEN_PATH)) return oAuth2Client;

  // No usable token for the requested/active account — fall back to an
  // interactive sign-in (same zero-friction first-run experience as
  // before: whatever Google account is already signed into the browser).
  return runInteractiveSignIn(oAuth2Client, false);
}

// Explicitly starts a new sign-in, always showing Google's account picker
// so the user can add a second/third account rather than just reusing
// whatever's already signed into their browser. Returns an authorized
// client with the new (still-pending) credentials — the caller must do a
// drive.about.get() with it and pass the resulting email to
// account.js's setAccount() to finalize it into its own account slot.
async function startSignIn() {
  const oAuth2Client = getOAuthClient();
  return runInteractiveSignIn(oAuth2Client, true);
}

// Moves the pending token (from the most recent sign-in) into its final
// per-account file now that we know which email it belongs to. Called by
// account.js's setAccount().
function finalizeAccountToken(email) {
  if (!email) return;
  const dest = tokenPathFor(email);
  if (fs.existsSync(PENDING_TOKEN_PATH)) {
    try {
      fs.renameSync(PENDING_TOKEN_PATH, dest);
    } catch (e) {
      logError(makeError('BGS106', e.message), 'auth.js:finalizeAccountToken');
    }
  }
  // If there was no pending token (e.g. setAccount called for an account
  // that already has a valid token from a previous session), there's
  // nothing to move — the existing token file is left as-is.
}

module.exports = {
  authorize,
  startSignIn,
  finalizeAccountToken,
  sanitizeEmail,
  tokenPathFor,
  ACCOUNTS_DIR,
};

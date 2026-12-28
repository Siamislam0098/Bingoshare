const fs = require('fs');
const path = require('path');
const { DATA_DIR, getSettings, saveSettings } = require('./settings');
const { finalizeAccountToken, sanitizeEmail, tokenPathFor, ACCOUNTS_DIR } = require('./auth');
const { makeError } = require('./errors');
const { logError } = require('./errorLog');

if (!fs.existsSync(ACCOUNTS_DIR)) {
  fs.mkdirSync(ACCOUNTS_DIR, { recursive: true });
}

const LEGACY_ACCOUNT_PATH = path.join(DATA_DIR, 'account.json');

function profilePathFor(email) {
  return path.join(ACCOUNTS_DIR, `${sanitizeEmail(email)}.profile.json`);
}

// One-time migration: adopt the old single-account profile file (if any)
// as this account's profile, keyed by its own email, so upgrading doesn't
// look like being signed out.
function migrateLegacyProfileIfNeeded(email) {
  if (!email) return;
  if (fs.existsSync(profilePathFor(email))) return;
  if (!fs.existsSync(LEGACY_ACCOUNT_PATH)) return;
  try {
    const data = JSON.parse(fs.readFileSync(LEGACY_ACCOUNT_PATH, 'utf8'));
    if (data.email === email) {
      fs.renameSync(LEGACY_ACCOUNT_PATH, profilePathFor(email));
    }
  } catch (_) {
    // ignore — worst case the profile just gets re-fetched on next upload
  }
}

function listAccounts() {
  if (!fs.existsSync(ACCOUNTS_DIR)) return [];
  const active = getSettings().activeAccount || null;

  return fs
    .readdirSync(ACCOUNTS_DIR)
    .filter((f) => f.endsWith('.profile.json'))
    .map((f) => {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(ACCOUNTS_DIR, f), 'utf8'));
        return {
          email: data.email || null,
          name: data.name || null,
          photoLink: data.photoLink || null,
          active: !!active && data.email === active,
        };
      } catch (e) {
        logError(makeError('BGS401', e.message), 'account.js:listAccounts');
        return null;
      }
    })
    .filter(Boolean);
}

function getAccount() {
  const active = getSettings().activeAccount || null;
  if (!active) {
    return { signedIn: false, email: null, name: null, photoLink: null };
  }

  migrateLegacyProfileIfNeeded(active);

  const profilePath = profilePathFor(active);
  const hasToken = fs.existsSync(tokenPathFor(active));

  if (!fs.existsSync(profilePath)) {
    // Signed in (token exists) but profile hasn't been fetched yet.
    return { signedIn: hasToken, email: active, name: null, photoLink: null };
  }

  try {
    const data = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
    return {
      signedIn: hasToken,
      email: data.email || active,
      name: data.name || null,
      photoLink: data.photoLink || null,
    };
  } catch (e) {
    logError(makeError('BGS401', e.message), 'account.js:getAccount');
    return { signedIn: hasToken, email: active, name: null, photoLink: null };
  }
}

// Called right after a successful drive.about.get for whichever account
// was just authorized. Finalizes the pending OAuth token into this
// account's own file, writes its profile, and makes it the active
// account. This is how a brand-new sign-in — or any upload using an
// already-known account — ends up correctly filed.
function setAccount({ email, name, photoLink }) {
  if (!email) return;
  finalizeAccountToken(email);
  try {
    fs.writeFileSync(profilePathFor(email), JSON.stringify({ email, name, photoLink }, null, 2));
  } catch (e) {
    logError(makeError('BGS401', e.message), 'account.js:setAccount');
  }
  saveSettings({ activeAccount: email });
}

function switchAccount(email) {
  if (!email) return getAccount();
  saveSettings({ activeAccount: email });
  return getAccount();
}

// Fully removes one account's token + profile (not just switching away
// from it). If it was the active account, another remaining account (if
// any) becomes active automatically.
function removeAccount(email) {
  if (!email) return getAccount();

  try {
    const tPath = tokenPathFor(email);
    if (fs.existsSync(tPath)) fs.unlinkSync(tPath);
  } catch (e) {
    logError(makeError('BGS406', e.message), 'account.js:removeAccount:token');
  }

  try {
    const pPath = profilePathFor(email);
    if (fs.existsSync(pPath)) fs.unlinkSync(pPath);
  } catch (e) {
    logError(makeError('BGS406', e.message), 'account.js:removeAccount:profile');
  }

  const settings = getSettings();
  if (settings.activeAccount === email) {
    const remaining = listAccounts();
    saveSettings({ activeAccount: remaining.length ? remaining[0].email : null });
  }

  return getAccount();
}

// Signs out of whichever account is currently active — this is what the
// dashboard's existing "Sign out" button calls. Removing a specific
// non-active account (from a future UI) should call removeAccount()
// directly instead.
function signOut() {
  const active = getSettings().activeAccount;
  if (active) removeAccount(active);
}

module.exports = { getAccount, setAccount, signOut, listAccounts, switchAccount, removeAccount };

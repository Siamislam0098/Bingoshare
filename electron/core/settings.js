const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(process.env.LOCALAPPDATA || __dirname, 'BingoShare');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');

const DEFAULTS = {
  defaultExpiry: '1h',
  autostart: true,
  // Email of the Google account currently in use. null = signed out /
  // no account selected yet. Added for multi-account support — existing
  // single-account installs get migrated into this automatically by
  // auth.js/account.js the first time they run after updating.
  activeAccount: null,
};

function getSettings() {
  if (!fs.existsSync(SETTINGS_PATH)) {
    return { ...DEFAULTS };
  }
  try {
    const saved = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
    return { ...DEFAULTS, ...saved };
  } catch (_) {
    return { ...DEFAULTS };
  }
}

function saveSettings(partial) {
  const current = getSettings();
  const merged = { ...current, ...partial };
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(merged, null, 2));
  return merged;
}

module.exports = { getSettings, saveSettings, DATA_DIR };

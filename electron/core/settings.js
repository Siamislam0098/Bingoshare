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
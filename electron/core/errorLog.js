// Appends every BingoShare error to a single log file so a user can send it
// to the developer when something goes wrong.
//
// Log location: %LOCALAPPDATA%\BingoShare\error.log

const fs = require("fs");
const path = require("path");
const os = require("os");

const DATA_DIR = path.join(
  process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"),
  "BingoShare"
);
const LOG_PATH = path.join(DATA_DIR, "error.log");

function ensureDataDir() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (_) {
    // ignore — if this fails, the log write below will also fail and be caught
  }
}

/**
 * Log an error to %LOCALAPPDATA%\BingoShare\error.log
 * @param {Error} err - an error created by errors.js's makeError(), or any Error
 * @param {string} [context] - where this happened, e.g. "upload.js:uploadFile"
 */
function logError(err, context) {
  ensureDataDir();
  const timestamp = new Date().toISOString();
  const code = err.code || "BGS000";
  const message = err.message || String(err);
  const stack = err.stack || "";
  const line = `[${timestamp}] ${code} ${context ? `(${context}) ` : ""}- ${message}\n${stack}\n\n`;

  try {
    fs.appendFileSync(LOG_PATH, line, "utf8");
  } catch (_) {
    // Logging must never crash the app. If this fails there's nothing more
    // we can safely do here.
  }
}

module.exports = { logError, LOG_PATH, DATA_DIR };

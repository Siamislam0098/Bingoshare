// Central error code registry for BingoShare.
// Every thrown/logged error in the app should carry one of these codes.
//
// userFacing: true  -> show a toast/notification to the person using the app
// userFacing: false -> log only (background/cleanup errors the user doesn't need
//                       to see in real time, but that should be in the log file
//                       if they ever report a bug)

const ERRORS = {
  // ---- 1xx: Authentication ----
  BGS101: { message: "Missing app credentials file.", userFacing: true },
  BGS102: { message: "App credentials file is corrupted.", userFacing: true },
  BGS103: { message: "Sign-in timed out. Please try again.", userFacing: true },
  BGS104: { message: "Google sign-in was cancelled.", userFacing: true },
  BGS105: { message: "Couldn't complete sign-in. Please try again.", userFacing: true },
  BGS106: { message: "Saved sign-in data is corrupted. Please sign in again.", userFacing: true },
  BGS107: { message: "Your Google access was revoked. Please sign in again.", userFacing: true },
  BGS108: { message: "Couldn't start the sign-in process. Try restarting BingoShare.", userFacing: true },

  // ---- 2xx: Upload / Share ----
  BGS201: { message: "The file no longer exists.", userFacing: true },
  BGS202: { message: "Couldn't read the file. It may be open in another program.", userFacing: true },
  BGS203: { message: "Couldn't reach Google Drive. Check your internet connection.", userFacing: true },
  BGS204: { message: "Your Google Drive storage is full.", userFacing: true },
  BGS205: { message: "Couldn't create a shareable link for this file.", userFacing: true },
  BGS206: { message: "Couldn't save the share to your history.", userFacing: true },
  BGS207: { message: "Link created, but couldn't be copied to clipboard.", userFacing: true },

  // ---- 3xx: Cleanup / Expiry ----
  BGS301: { message: "Share history file is missing or corrupted.", userFacing: false },
  BGS302: { message: "Couldn't reach Google Drive during scheduled cleanup.", userFacing: false },
  BGS303: { message: "A shared file was already removed from Drive manually.", userFacing: false },
  BGS304: { message: "Sign-in expired during scheduled cleanup.", userFacing: false },
  BGS305: { message: "Scheduled cleanup task failed to run.", userFacing: false },

  // ---- 4xx: Dashboard / Electron app ----
  BGS401: { message: "Settings or account data is corrupted.", userFacing: true },
  BGS402: { message: "Internal communication error.", userFacing: false },
  BGS403: { message: "Couldn't determine which file to share.", userFacing: true },
  BGS404: { message: "Tray icon failed to load.", userFacing: false },
  BGS405: { message: "Couldn't refresh account info.", userFacing: false },
  BGS406: { message: "Couldn't fully sign out. Some local data may remain.", userFacing: true },

  // ---- 5xx: Installer / System ----
  BGS501: { message: "Couldn't set up the right-click menu.", userFacing: true },
  BGS502: { message: "Couldn't schedule the automatic cleanup task.", userFacing: true },
  BGS503: { message: "Required runtime files are missing or corrupted.", userFacing: true },
};

/**
 * Build a standard Error object carrying a BingoShare error code.
 * @param {string} code - one of the BGS### keys above
 * @param {string} [detail] - extra context (e.g. the underlying error message)
 */
function makeError(code, detail) {
  const entry = ERRORS[code] || { message: "Unknown error.", userFacing: true };
  const err = new Error(detail ? `${entry.message} (${detail})` : entry.message);
  err.code = code;
  err.userFacing = entry.userFacing;
  err.shortMessage = entry.message;
  return err;
}

function lookup(code) {
  return ERRORS[code] || null;
}

module.exports = { ERRORS, makeError, lookup };

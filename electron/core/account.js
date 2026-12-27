const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');

const ACCOUNT_PATH = path.join(DATA_DIR, 'account.json');
const TOKEN_PATH = path.join(DATA_DIR, 'token.json');

function getAccount() {
  const signedIn = fs.existsSync(TOKEN_PATH);
  if (!signedIn) {
    return { signedIn: false, email: null, name: null, photoLink: null };
  }
  if (!fs.existsSync(ACCOUNT_PATH)) {
    return { signedIn: true, email: null, name: null, photoLink: null };
  }
  try {
    const data = JSON.parse(fs.readFileSync(ACCOUNT_PATH, 'utf8'));
    return {
      signedIn: true,
      email: data.email || null,
      name: data.name || null,
      photoLink: data.photoLink || null,
    };
  } catch (_) {
    return { signedIn: true, email: null, name: null, photoLink: null };
  }
}

function setAccount({ email, name, photoLink }) {
  fs.writeFileSync(ACCOUNT_PATH, JSON.stringify({ email, name, photoLink }, null, 2));
}

function signOut() {
  if (fs.existsSync(TOKEN_PATH)) fs.unlinkSync(TOKEN_PATH);
  if (fs.existsSync(ACCOUNT_PATH)) fs.unlinkSync(ACCOUNT_PATH);
}

module.exports = { getAccount, setAccount, signOut };
const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');
const http = require('http');
const url = require('url');
const { exec } = require('child_process');

const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

const DATA_DIR = path.join(process.env.LOCALAPPDATA || __dirname, 'BingoShare');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const TOKEN_PATH = path.join(DATA_DIR, 'token.json');
const CREDENTIALS_PATH = path.join(__dirname, '..', 'credentials', 'client_secret.json');

function getOAuthClient() {
  const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf8'));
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

async function authorize() {
  const oAuth2Client = getOAuthClient();

  if (fs.existsSync(TOKEN_PATH)) {
    const token = JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8'));
    oAuth2Client.setCredentials(token);
    return oAuth2Client;
  }

  return new Promise((resolve, reject) => {
    const authUrl = oAuth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: SCOPES,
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
        reject(new Error(`OAuth error: ${error}`));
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
        fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));
        resolve(oAuth2Client);
      } catch (err) {
        reject(err);
      }
    });

    server.on('error', reject);

    const SIGNIN_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes

    server.listen(3000, () => {
      openInBrowser(authUrl);

      timeoutHandle = setTimeout(() => {
        timedOut = true;
        server.close();
        reject(new Error('Sign-in timed out. Please try again.'));
      }, SIGNIN_TIMEOUT_MS);
    });
  });
}

module.exports = { authorize };
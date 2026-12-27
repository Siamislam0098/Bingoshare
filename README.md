<div align="center">
  <img src="electron/assets/tray.png" width="64" height="64" alt="BingoShare logo" />
  <h1>BingoShare</h1>
</div>

BingoShare is a Windows utility that lets you share any file directly from File Explorer. Right-click a file, choose how long the link should stay active, and a shareable Google Drive link is generated and copied to your clipboard automatically.

## Features

- **Right-click sharing** — Share any file without opening a browser or the Google Drive web interface.
- **Configurable link expiry** — Choose 5 minutes, 10 minutes, 30 minutes, 1 hour, 1 day, 7 days, or no expiry.
- **Your own Google Drive** — Files are uploaded to your own Google account. BingoShare never stores or has access to your files on any third-party server.
- **Automatic cleanup** — Expired links are automatically revoked and the underlying files removed from Drive on a recurring schedule, with no action required from you.
- **Background dashboard** — A tray application tracks every link you've created, shows time remaining, and lets you manage or revoke links at any time.
- **Autostart** — Runs quietly in the background and starts with Windows (configurable).

## How It Works

Google Drive does not support native expiry on publicly shared links. BingoShare works around this by tracking expiry times locally and revoking access through the Google Drive API once a link's time is up. This happens automatically through a scheduled background task — no manual intervention is needed.

## Installation

1. Download the latest installer from the [Releases](../../releases) page.
2. Run `BingoShare-Setup.exe` and follow the installation prompts.
3. On first use, you'll be prompted to sign in with your Google account and grant BingoShare permission to manage files it creates in your Drive.

### A note on the Google sign-in warning

Because BingoShare is an independently developed tool and has not gone through Google's formal app verification process, you will see an "unverified app" warning during sign-in. This is expected. Click **Advanced** → **Go to BingoShare (unsafe)** to proceed. BingoShare only requests access to files it creates itself (the `drive.file` scope) and cannot see or modify any other files in your Drive.

## Usage

1. Right-click any file in File Explorer.
2. Select **Share with BingoShare** and choose an expiry duration.
3. The file uploads to your Google Drive, and a shareable link is copied to your clipboard automatically.
4. Open the BingoShare dashboard from the system tray to view, extend, or revoke any active share.

## Requirements

- Windows 10 or later
- A Google account

## Privacy

See [PRIVACY.md](./PRIVACY.md) for details on what data BingoShare accesses and how it is used.

## License

See [LICENSE](./LICENSE) for license details.

## Disclaimer

BingoShare is an independent, community project and is not affiliated with, endorsed by, or sponsored by Google LLC.
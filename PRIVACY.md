# Privacy Policy

**Last updated:** December 2026

This policy describes how BingoShare ("the application") accesses, uses, and stores data.

## Overview

BingoShare is a Windows utility that uploads files you choose to share to your own Google Drive account and manages the expiry of the resulting share links. BingoShare does not operate any server infrastructure of its own, and it does not collect, transmit, or store your files or personal data on any system other than your own computer and your own Google Drive account.

## Data BingoShare Accesses

### Google Account Data

When you sign in, BingoShare requests the following through Google's OAuth 2.0 authorization flow:

- **`drive.file` scope** — Allows BingoShare to create, view, and manage only the files it uploads on your behalf. BingoShare cannot access, view, or modify any other files in your Google Drive.
- **Basic profile information** (name, email address, and profile photo) — Used only to display your signed-in account within the BingoShare dashboard. This information is not transmitted anywhere outside your own computer.

### Local Data

BingoShare stores the following data locally on your computer, under `%LOCALAPPDATA%\BingoShare`:

- OAuth authentication tokens, used to maintain your signed-in session
- A record of files you've shared, including their expiry time and Google Drive file identifiers
- Application settings (such as default expiry duration and autostart preference)

This data never leaves your computer except for the direct communication required with Google's servers to upload files, manage sharing permissions, and retrieve account details.

## Data BingoShare Does Not Collect

BingoShare does not collect analytics, usage statistics, crash reports, or any other telemetry. The developer of BingoShare has no access to your files, your Google account, or any data processed by the application.

## Third-Party Services

BingoShare interacts solely with Google Drive via the official Google Drive API. Your use of Google Drive through BingoShare is additionally subject to [Google's Privacy Policy](https://policies.google.com/privacy) and [Terms of Service](https://policies.google.com/terms).

## Data Removal

You can revoke BingoShare's access to your Google account at any time from your [Google Account permissions page](https://myaccount.google.com/permissions). Uninstalling BingoShare removes all locally stored data, including authentication tokens, share history, and settings.

## Changes to This Policy

This policy may be updated periodically. Changes will be reflected in this document and in the application's GitHub repository.

## Contact

For questions regarding this privacy policy, please open an issue on the [GitHub repository](https://github.com/Siamislam0098/Bingoshare).

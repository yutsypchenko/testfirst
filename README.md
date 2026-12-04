# testfirst

A simple real-time group chat built with HTML, CSS, JavaScript modules and Firebase Realtime Database.

## Setup

1. Copy `firebase-config.example.json` to `firebase-config.json`.
2. Add your Firebase project's web app configuration to `firebase-config.json`.
3. Configure Firebase Realtime Database rules before using the chat.
4. Serve the project from a local web server (ES modules do not work reliably from `file://`).

The real `firebase-config.json` file is intentionally ignored by Git and must not be committed. The example file contains placeholders only.

**Security note:** Firebase web app configuration (including `apiKey`) is client-side configuration, not a server-side secret. Protect database data with Firebase Authentication and correctly configured Realtime Database Security Rules. A public chat that permits unauthenticated writes can be abused.

// config/firebase.js
const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

/**
 * Inisialisasi Firebase Admin.
 * Urutan sumber kredensial:
 * 1) ENV GOOGLE_APPLICATION_CREDENTIALS (path ke file JSON)
 * 2) Fallback file lokal:
 *    - ./config/firebase-service-account.json
 *    - ./config/firebase-service-account.json.json  (nama file kamu sekarang)
 */
if (!admin.apps.length) {
  let credential;

  // 1) dari ENV path (kalau ada)
  const envPath = process.env.GOOGLE_APPLICATION_CREDENTIALS
    ? path.resolve(process.env.GOOGLE_APPLICATION_CREDENTIALS)
    : null;

  let pickedPath = null;

  if (envPath && fs.existsSync(envPath)) {
    pickedPath = envPath;
  } else {
    // 2) fallback cari file lokal
    const p1 = path.join(__dirname, 'firebase-service-account.json');
    const p2 = path.join(__dirname, 'firebase-service-account.json.json'); // <- sesuai file kamu
    if (fs.existsSync(p1)) pickedPath = p1;
    else if (fs.existsSync(p2)) pickedPath = p2;
  }

  if (!pickedPath) {
    throw new Error(
      'Service account tidak ditemukan. Set GOOGLE_APPLICATION_CREDENTIALS atau letakkan file di config/.'
    );
  }

  const jsonStr = fs.readFileSync(pickedPath, 'utf8');
  credential = admin.credential.cert(JSON.parse(jsonStr));
  admin.initializeApp({ credential });
}

module.exports = admin;

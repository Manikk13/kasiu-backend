// app.js
'use strict';
require('dotenv').config();

const express = require('express');
const cors = require('cors');

const app = express();

// Parsers: JSON, urlencoded, dan fallback text
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' })); // <— penting untuk x-www-form-urlencoded
app.use(express.text({ type: ['text/*', 'application/octet-stream'], limit: '1mb' })); // fallback

// Log body utk rute transaksi
app.use((req, _res, next) => {
  if (req.path.startsWith('/transaksi')) {
    console.log('[HTTP]', req.method, req.path, 'ctype=', req.headers['content-type'] || '-', 'body=', typeof req.body, JSON.stringify(req.body));
  }
  next();
});

// ===== Routes =====
app.use('/inventory', require('./routes/inventoryRoutes'));
app.use('/transaksi', require('./routes/transaksiRoutes'));
app.use('/dashboard', require('./routes/dashboardRoutes')); // jika belum ada, buat routes/dashboardRoutes.js
app.use('/debug', require('./routes/debugRoutes'));         // ada echo di bawah

// Health
app.get('/ping', (_req, res) => res.json({ ok: true }));

module.exports = app;

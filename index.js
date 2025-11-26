// index.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');

const app = express();

// Middlewares
app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Health
app.get('/health', (_req, res) => res.json({ ok: true }));

// Routes
app.use('/api/auth',       require('./routes/authRoutes'));

// ✅ FIX: inventoryRoutes sudah mendefinisikan path '/inventory'
// jadi mount di '/api' saja → hasil akhir: GET /api/inventory
app.use('/api',            require('./routes/inventoryRoutes'));

app.use('/api/transaksi',  require('./routes/transaksiRoutes'));
app.use('/api/dashboard',  require('./routes/dashboardRoutes'));
app.use('/api/laporan',    require('./routes/laporanRoutes'));
app.use('/api/debug',      require('./routes/debugRoutes'));

// 404 fallback (opsional, biar jelas kalau path salah)
app.use((req, res, _next) => {
  res.status(404).json({ error: `Not Found: ${req.method} ${req.originalUrl}` });
});

// Error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`KASIU API running on :${PORT}`));

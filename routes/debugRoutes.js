// routes/debugRoutes.js
const express = require('express');
const router = express.Router();
const db = require('../config/db');
const pool = db.pool || db;

router.get('/db-info', async (_req, res) => {
  try {
    const r = await pool.query(`
      SELECT current_database() AS db, current_user AS usr;
    `);
    res.json(r.rows[0]);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/inventory-raw', async (_req, res) => {
  try {
    const r = await pool.query(`
      SELECT id_barang, nama_barang, kategori, kategori_inventori, satuan, stok, harga_beli, harga_jual, deskripsi
      FROM public.barang
      ORDER BY id_barang DESC
      LIMIT 10
    `);
    const c = await pool.query(`SELECT COUNT(*)::int AS n FROM public.barang;`);
    res.json({ count: c.rows[0].n, sample: r.rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;

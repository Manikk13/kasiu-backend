// controllers/dashboardController.js
const db = require('../config/db');
const q = (t,p=[]) => (db.pool||db).query(t,p);

// GET /api/dashboard/kpi?dari=YYYY-MM-DD&sampai=YYYY-MM-DD
exports.kpi = async (req,res) => {
  try {
    const { dari, sampai } = req.query;
    const { rows } = await q(
      `SELECT * FROM v_dashboard_kpi
       ${dari && sampai ? 'WHERE tanggal BETWEEN $1 AND $2' : ''}`,
      dari && sampai ? [dari, sampai] : []
    );
    res.json(rows[0] || {});
  } catch (e) { res.status(500).json({ error: e.message }); }
};

// GET /api/dashboard/inventory
exports.inventoryRingkas = async (_req,res) => {
  try {
    const { rows } = await q(`
      SELECT kategori_inventori, SUM(jumlah_stok) AS total_item
      FROM v_inventory_normalized
      GROUP BY kategori_inventori
      ORDER BY kategori_inventori
    `);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
};

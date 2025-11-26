// controllers/laporanController.js
const db = require('../config/db');
const q = (t,p=[]) => (db.pool||db).query(t,p);

// GET /api/laporan/neraca?per=YYYY-MM-DD
exports.neraca = async (req,res) => {
  try {
    const { per } = req.query;
    const { rows } = await q(
      `SELECT * FROM v_neraca_sak_emkm
       ${per ? 'WHERE tanggal <= $1' : ''} ORDER BY kode`,
      per ? [per] : []
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
};

// GET /api/laporan/labarugi?dari=YYYY-MM-DD&sampai=YYYY-MM-DD
exports.labaRugi = async (req,res) => {
  try {
    const { dari, sampai } = req.query;
    const { rows } = await q(
      `SELECT * FROM v_laba_rugi_sak_emkm
       ${dari && sampai ? 'WHERE tanggal BETWEEN $1 AND $2' : ''}
       ORDER BY urut`,
      dari && sampai ? [dari, sampai] : []
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
};

// GET /api/laporan/calk?dari=...&sampai=...
exports.calkMinimal = async (req,res) => {
  try {
    const { dari, sampai } = req.query;
    const { rows: lr } = await q(
      `SELECT * FROM v_laba_rugi_total
       ${dari && sampai ? 'WHERE tanggal BETWEEN $1 AND $2' : ''}`,
      dari && sampai ? [dari, sampai] : []
    );
    const { rows: nr } = await q(`SELECT * FROM v_neraca_total ORDER BY pos`);
    res.json({
      periode: { dari, sampai },
      ringkasan: {
        pendapatan_bersih: lr[0]?.total_pendapatan ?? 0,
        biaya: lr[0]?.total_biaya ?? 0,
        laba_rugi: lr[0]?.laba_rugi ?? 0,
      },
      neraca: nr,
      catatan: [
        'Laporan disusun sesuai SAK EMKM berdasarkan jurnal yang dicatat.',
        'Angka neraca merupakan saldo hingga tanggal laporan (cut-off).'
      ]
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
};

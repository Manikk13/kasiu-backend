const pool = require('../config/db');

exports.setKategoriUsaha = async (req, res) => {
  try {
    const { perusahaan_id, kategori } = req.body; // kategori: 'MANUFAKTUR'|'DAGANG'|'JASA'
    if (!perusahaan_id || !kategori) {
      return res.status(400).json({ message: 'perusahaan_id & kategori wajib diisi' });
    }

    // simpan kategori
    await pool.query(
      'UPDATE perusahaan SET kategori_usaha = $1 WHERE id_perusahaan = $2',
      [kategori.toUpperCase(), perusahaan_id]
    );

    // apply template COA
    await pool.query('SELECT fn_apply_coa_template($1,$2)', [perusahaan_id, kategori.toUpperCase()]);

    return res.json({ ok: true, perusahaan_id, kategori: kategori.toUpperCase() });
  } catch (e) {
    console.error('perusahaan.setKategoriUsaha error:', e);
    return res.status(500).json({ message: 'Gagal set kategori usaha', detail: e.message });
  }
};

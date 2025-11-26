// controllers/pelunasanController.js
const pool = require('../config/db');

/* Helpers */
async function getAkunIdByKode(client, kode) {
  const r = await client.query(
    'SELECT id_akun FROM akun WHERE kode = $1 LIMIT 1',
    [kode]
  );
  if (!r.rowCount) throw new Error(`Akun dengan kode ${kode} tidak ditemukan`);
  return r.rows[0].id_akun;
}

async function resolveUserId(client, maybeId) {
  if (maybeId == null) return null;
  try {
    const r = await client.query(
      `SELECT 1 FROM users WHERE (id = $1) OR (user_id = $1) LIMIT 1`,
      [maybeId]
    );
    if (r.rowCount) return maybeId;
  } catch {}
  try {
    const r1 = await client.query(`SELECT id FROM users ORDER BY id LIMIT 1`);
    if (r1.rowCount) return r1.rows[0].id ?? null;
  } catch {}
  try {
    const r2 = await client.query(`SELECT user_id FROM users ORDER BY user_id LIMIT 1`);
    if (r2.rowCount) return r2.rows[0].user_id ?? null;
  } catch {}
  return null; // biarkan NULL jika tak ada user
}

/* ---------------- Pelunasan Piutang ----------------
   Jurnal: D Kas/Bank  K Piutang Usaha (1104)
*/
exports.pelunasanPiutang = async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      tanggal,
      metode_bayar = 'CASH',
      total,
      keterangan = 'Pelunasan piutang',
      user_id = null,
    } = req.body || {};

    if (!total || Number(total) <= 0) {
      return res.status(400).json({ error: 'total_wajib_>0' });
    }

    await client.query('BEGIN');

    const nomor = `TRX-${Date.now()}`;
    const uid = await resolveUserId(client, user_id);

    const insJ = await client.query(
      `INSERT INTO jurnal (nomor, tanggal, jenis_jurnal_id, user_id, waktu_posting, deskripsi)
       VALUES ($1, COALESCE($2::date,current_date), 1, $3, NOW(), $4)
       RETURNING id_jurnal`,
      [nomor, tanggal || null, uid, keterangan]
    );
    const idJurnal = insJ.rows[0].id_jurnal;

    const kasKode = (metode_bayar || '').toUpperCase() === 'TRANSFER' ? '1102' : '1101';
    const kasId      = await getAkunIdByKode(client, kasKode);
    const piutangId  = await getAkunIdByKode(client, '1104'); // ⬅️ Piutang Usaha di COA kamu

    await client.query(
      `INSERT INTO jurnaldetail (id_jurnal, akun_id, debit, kredit, keterangan)
       VALUES
       ($1, $2, $3, 0,  'Terima piutang'),
       ($1, $4, 0,  $3, 'Kurangi piutang')`,
      [idJurnal, kasId, total, piutangId]
    );

    await client.query('COMMIT');
    return res.status(201).json({ message: 'Pelunasan piutang berhasil', id_jurnal: idJurnal });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('pelunasanPiutang error:', e);
    return res.status(500).json({ error: 'Gagal pelunasan piutang', detail: e.message });
  } finally {
    client.release();
  }
};

/* ---------------- Pelunasan Utang ----------------
   Jurnal: D Utang Usaha (2101)  K Kas/Bank
*/
exports.pelunasanUtang = async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      tanggal,
      metode_bayar = 'CASH',
      total,
      keterangan = 'Pelunasan utang',
      user_id = null,
    } = req.body || {};

    if (!total || Number(total) <= 0) {
      return res.status(400).json({ error: 'total_wajib_>0' });
    }

    await client.query('BEGIN');

    const nomor = `TRX-${Date.now()}`;
    const uid = await resolveUserId(client, user_id);

    const insJ = await client.query(
      `INSERT INTO jurnal (nomor, tanggal, jenis_jurnal_id, user_id, waktu_posting, deskripsi)
       VALUES ($1, COALESCE($2::date,current_date), 1, $3, NOW(), $4)
       RETURNING id_jurnal`,
      [nomor, tanggal || null, uid, keterangan]
    );
    const idJurnal = insJ.rows[0].id_jurnal;

    const kasKode = (metode_bayar || '').toUpperCase() === 'TRANSFER' ? '1102' : '1101';
    const kasId   = await getAkunIdByKode(client, kasKode);
    const utangId = await getAkunIdByKode(client, '2101');

    await client.query(
      `INSERT INTO jurnaldetail (id_jurnal, akun_id, debit, kredit, keterangan)
       VALUES
       ($1, $2, $3, 0,  'Kurangi utang'),
       ($1, $4, 0,  $3, 'Bayar utang')`,
      [idJurnal, utangId, total, kasId]
    );

    await client.query('COMMIT');
    return res.status(201).json({ message: 'Pelunasan utang berhasil', id_jurnal: idJurnal });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('pelunasanUtang error:', e);
    return res.status(500).json({ error: 'Gagal pelunasan utang', detail: e.message });
  } finally {
    client.release();
  }
};

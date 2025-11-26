// controllers/transaksiController.js
const db = require('../config/db');
const pool = db.pool || db;
const q = (t, p=[]) => pool.query(t, p);

exports.createMasuk  = (req, res) => createTransaksi(req, res, 'MASUK');
exports.createKeluar = (req, res) => createTransaksi(req, res, 'KELUAR');

// GET /api/transaksi?dari=YYYY-MM-DD&sampai=YYYY-MM-DD&kategori=...
exports.list = async (req, res) => {
  try {
    const { dari, sampai, kategori } = req.query;
    const cond = [], p = [];
    if (dari)     { p.push(dari);     cond.push(`t.tanggal >= $${p.length}`); }
    if (sampai)   { p.push(sampai);   cond.push(`t.tanggal <= $${p.length}`); }
    if (kategori) { p.push(kategori); cond.push(`t.kategori = $${p.length}`); }
    const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
    const { rows } = await q(`
      SELECT t.id_transaksi, t.tanggal, t.jenis, t.kategori, t.metode, t.keterangan, t.total
      FROM transaksi t
      ${where}
      ORDER BY t.tanggal DESC, t.id_transaksi DESC
    `, p);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
};

async function createTransaksi(req, res, jenis) {
  const client = await pool.connect();
  try {
    const { tanggal, kategori, metode, keterangan, items = [] } = req.body;
    if (!tanggal || !kategori || !metode) return res.status(400).json({ error: 'tanggal/kategori/metode wajib' });
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'items tidak boleh kosong' });

    await client.query('BEGIN');

    // header
    const h = await client.query(`
      INSERT INTO transaksi (tanggal, jenis, kategori, metode, keterangan, total)
      VALUES ($1,$2,$3,$4,$5,0) RETURNING id_transaksi
    `,[tanggal, jenis, kategori, metode, keterangan || null]);
    const id_transaksi = h.rows[0].id_transaksi;

    let total = 0;
    for (const it of items) {
      if (!it.id_barang || !it.qty || !it.harga_satuan) throw new Error('item.id_barang/qty/harga_satuan wajib');

      const { rows: br } = await client.query(`
        SELECT id_barang, nama_barang, kategori_inventori, stok,
               harga_beli, harga_jual, akun_persediaan_id, akun_pendapatan_id, akun_hpp_id
        FROM barang WHERE id_barang=$1
      `,[it.id_barang]);
      if (!br[0]) throw new Error('Barang tidak ditemukan');
      const b = br[0];

      let arah_stok = 0;
      if (kategori === 'PEMBELIAN_BAHAN' && jenis === 'KELUAR' && b.kategori_inventori === 'BAHAN') arah_stok = +1;
      if (kategori === 'PENJUALAN'       && jenis === 'MASUK'  && b.kategori_inventori === 'PRODUK') arah_stok = -1;

      if (arah_stok === -1 && Number(b.stok) < Number(it.qty)) {
        throw new Error(`Stok ${b.nama_barang} tidak cukup`);
      }

      await client.query(`
        INSERT INTO transaksibarang (id_transaksi,id_barang,qty,harga_satuan,arah_stok)
        VALUES ($1,$2,$3,$4,$5)
      `,[id_transaksi, it.id_barang, Number(it.qty), Number(it.harga_satuan), arah_stok]);

      if (arah_stok !== 0) {
        await client.query(`
          UPDATE barang SET stok = stok + ($1 * $2), updated_at = NOW()
          WHERE id_barang=$3
        `,[arah_stok, Number(it.qty), it.id_barang]);
      }

      total += Number(it.qty) * Number(it.harga_satuan);
    }

    await client.query(`UPDATE transaksi SET total=$1 WHERE id_transaksi=$2`, [total, id_transaksi]);

    // jurnal
    const j = await client.query(`
      INSERT INTO jurnal(id_transaksi,tanggal,keterangan)
      VALUES ($1,$2,$3) RETURNING id_jurnal
    `,[id_transaksi, tanggal, keterangan || kategori]);
    const id_jurnal = j.rows[0].id_jurnal;

    const akunKas  = await getAkunId(client, 'KAS');
    const akunBank = await getAkunId(client, 'BANK');
    const kasOrBank = (metode === 'KAS') ? akunKas : akunBank;

    if (kategori === 'PENJUALAN' && jenis === 'MASUK') {
      const pendapatan = await getAkunPendapatanDariItems(client, items) || await getAkunId(client, 'PENDAPATAN_PENJUALAN');
      await jd(client, id_jurnal, kasOrBank, total, 0);
      await jd(client, id_jurnal, pendapatan, 0, total);

      // HPP (sederhana)
      const { hppTotal, akunPersediaan, akunHPP } = await hitungHPP(client, items);
      if (hppTotal > 0 && akunPersediaan && akunHPP) {
        await jd(client, id_jurnal, akunHPP, hppTotal, 0);
        await jd(client, id_jurnal, akunPersediaan, 0, hppTotal);
      }
    }
    else if (kategori === 'PEMBELIAN_BAHAN' && jenis === 'KELUAR') {
      const persediaanBahan = await getAkunId(client, 'PERSEDIAAN_BAHAN');
      await jd(client, id_jurnal, persediaanBahan, total, 0);
      await jd(client, id_jurnal, kasOrBank, 0, total);
    }
    else if (kategori === 'MODAL' && jenis === 'MASUK') {
      const modal = await getAkunId(client, 'MODAL_DISETOR');
      await jd(client, id_jurnal, kasOrBank, total, 0);
      await jd(client, id_jurnal, modal, 0, total);
    }
    else if (kategori === 'BIAYA' && jenis === 'KELUAR') {
      const beban = await getAkunId(client, 'BEBAN_OPERASIONAL');
      await jd(client, id_jurnal, beban, total, 0);
      await jd(client, id_jurnal, kasOrBank, 0, total);
    }
    // Tambah kategori lain jika perlu

    await client.query('COMMIT');
    res.json({ ok: true, id_transaksi });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: e.message });
  } finally {
    client.release();
  }
}

async function jd(client, id_jurnal, id_akun, debit, kredit) {
  await client.query(
    `INSERT INTO jurnaldetail (id_jurnal,id_akun,debit,kredit) VALUES ($1,$2,$3,$4)`,
    [id_jurnal, id_akun, Number(debit)||0, Number(kredit)||0]
  );
}
async function getAkunId(client, kode) {
  const { rows } = await client.query('SELECT id_akun FROM akun WHERE kode=$1 LIMIT 1', [kode]);
  if (!rows[0]) throw new Error(`Akun ${kode} tidak ditemukan`);
  return rows[0].id_akun;
}
async function getAkunPendapatanDariItems(client, items) {
  for (const it of items) {
    const r = await client.query('SELECT akun_pendapatan_id FROM barang WHERE id_barang=$1', [it.id_barang]);
    if (r.rows[0]?.akun_pendapatan_id) return r.rows[0].akun_pendapatan_id;
  }
  return null;
}
async function hitungHPP(client, items) {
  let hppTotal=0, akunPersediaan=null, akunHPP=null;
  for (const it of items) {
    const { rows } = await client.query(`
      SELECT kategori_inventori, akun_hpp_id, akun_persediaan_id, harga_beli, harga_jual
      FROM barang WHERE id_barang=$1
    `,[it.id_barang]);
    const b = rows[0];
    if (b.kategori_inventori === 'PRODUK') {
      akunPersediaan = b.akun_persediaan_id;
      akunHPP = b.akun_hpp_id;
      const biayaPerUnit = b.harga_beli ?? (Number(it.harga_satuan) * 0.6); // fallback sederhana
      hppTotal += Number(it.qty) * Number(biayaPerUnit);
    }
  }
  return { hppTotal, akunPersediaan, akunHPP };
}

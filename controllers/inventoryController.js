// controllers/inventoryController.js
const db = require('../config/db');
const pool = db.pool || db;

/* ---------- Helpers ---------- */
const normKatInv = (k) => {
  const v = String(k || '').trim().toLowerCase();
  if (v === 'bahan_baku' || v.includes('bahan')) return 'BAHAN_BAKU';
  if (v === 'produk_jadi' || v.includes('produk')) return 'PRODUK_JADI';
  return 'BAHAN_BAKU';
};

/* =========================================================
 * GET /api/inventory?jenis=bahan|produk
 * NOTE: treat harga_satuan = 0 as "missing" (NULL) and fallback
 * ========================================================= */
exports.listInventory = async (req, res) => {
  try {
    const jenis = String(req.query.jenis || '').trim().toLowerCase();
    const filterJenis =
      jenis.includes('bahan')
        ? `AND kat='BAHAN_BAKU'`
        : jenis.includes('produk')
          ? `AND kat='PRODUK_JADI'`
          : ``;

    const sql = `
      WITH src AS (
        SELECT
          b.id_barang,
          COALESCE(b.nama_barang,'')                     AS nama_barang,
          CASE
            WHEN COALESCE(UPPER(TRIM(b.kategori_inventori)),'') <> '' THEN UPPER(TRIM(b.kategori_inventori))
            WHEN LOWER(COALESCE(b.kategori,'')) LIKE '%bahan%' THEN 'BAHAN_BAKU'
            ELSE 'PRODUK_JADI'
          END                                            AS kat,
          COALESCE(b.satuan,'')                          AS satuan,
          COALESCE(b.jumlah_stok, b.stok, 0)::int        AS jml,
          -- Treat harga_satuan = 0 as NULL so fallback works
          COALESCE(
            CASE
              WHEN (
                (COALESCE(UPPER(TRIM(b.kategori_inventori)),'') = 'BAHAN_BAKU')
                OR (LOWER(COALESCE(b.kategori,'')) LIKE '%bahan%')
              )
              THEN COALESCE(NULLIF(b.harga_satuan,0), b.harga_beli)
              ELSE COALESCE(NULLIF(b.harga_satuan,0), b.harga_jual)
            END,
            0
          )::float8                                      AS harga,
          COALESCE(b.deskripsi,'')                       AS deskripsi,
          COALESCE(b.is_active, TRUE)                    AS is_active
        FROM public.barang b
      )
      SELECT
        id_barang,
        nama_barang,
        kat AS kategori_inventori,
        satuan,
        jml AS jumlah_stok,
        harga AS harga_satuan,
        deskripsi
      FROM src
      WHERE is_active = TRUE
      ${filterJenis}
      ORDER BY nama_barang ASC;
    `;

    const { rows } = await pool.query(sql);
    return res.json({ ok: true, meta: { source: 'table_only', count: rows.length }, data: rows });
  } catch (e) {
    console.error('listInventory fatal:', e);
    return res.status(500).json({ ok: false, error: 'INVENTORY_FETCH_FAILED' });
  }
};

/* =========================================================
 * POST /api/inventory
 * - akun_persediaan_id wajib
 * - kalau PRODUK_JADI → akun_hpp_id wajib
 * - stok & jumlah_stok disinkronkan
 * NOTE: do not write harga_satuan = 0; prefer null if 0
 * ========================================================= */
exports.addInventory = async (req, res) => {
  try {
    let {
      nama_barang,
      kategori,               // 'bahan' | 'produk' (opsional kalau kirim kategori_inventori)
      kategori_inventori,     // 'BAHAN_BAKU' | 'PRODUK_JADI'
      stok, jumlah_stok,
      satuan,
      harga_beli,
      harga_jual,
      harga_satuan,
      deskripsi,
      akun_persediaan_id,     // WAJIB
      akun_pendapatan_id,     // opsional
      akun_hpp_id,            // WAJIB jika produk
      is_active
    } = req.body;

    const katInv = normKatInv(kategori_inventori || kategori);
    if (!akun_persediaan_id) {
      return res.status(400).json({ ok: false, error: 'akun_persediaan_id wajib diisi' });
    }
    if (katInv === 'PRODUK_JADI' && !akun_hpp_id) {
      return res.status(400).json({ ok: false, error: 'akun_hpp_id wajib untuk PRODUK_JADI' });
    }

    const jml = Number(jumlah_stok ?? stok ?? 0);
    let hSatuan = Number(
      harga_satuan ?? 
      (katInv === 'BAHAN_BAKU' ? (harga_beli ?? 0) : (harga_jual ?? 0))
    );
    // if zero or NaN, set null so DB/view fallback works
    const hSatuanParam = (Number.isFinite(hSatuan) && hSatuan > 0) ? hSatuan : null;

    const sql = `
      INSERT INTO public.barang
      (nama_barang, kategori, stok, jumlah_stok, satuan,
       harga_beli, harga_jual, harga_satuan,
       akun_persediaan_id, akun_pendapatan_id, akun_hpp_id,
       kategori_inventori, deskripsi, is_active)
      VALUES
      ($1,$2,$3,$3,$4,
       $5,$6,$7,
       $8,$9,$10,
       $11,$12, COALESCE($13, true))
      RETURNING id_barang, nama_barang, kategori_inventori, satuan, jumlah_stok, harga_satuan, deskripsi
    `;
    const params = [
      nama_barang || '',
      katInv === 'BAHAN_BAKU' ? 'bahan' : 'produk',
      jml,
      satuan || '',
      (harga_beli !== undefined) ? Number(harga_beli) : null,
      (harga_jual !== undefined) ? Number(harga_jual) : null,
      hSatuanParam,
      akun_persediaan_id,
      akun_pendapatan_id ?? null,
      akun_hpp_id ?? null,
      katInv,
      deskripsi || '',
      is_active,
    ];

    const { rows } = await pool.query(sql, params);
    return res.status(201).json(rows[0]);
  } catch (e) {
    console.error('addInventory fatal:', e);
    return res.status(500).json({ ok: false, error: e.detail || e.message || 'INVENTORY_CREATE_FAILED' });
  }
};

/* =========================================================
 * PUT /api/inventory/:id
 * - sinkron stok & jumlah_stok
 * - validasi akun_hpp_id jika produk
 * ========================================================= */
exports.updateInventory = async (req, res) => {
  try {
    const { id } = req.params;

    const curQ = await pool.query(`SELECT * FROM public.barang WHERE id_barang=$1`, [id]);
    if (!curQ.rows.length) return res.status(404).json({ ok: false, error: 'Barang tidak ditemukan' });
    const cur = curQ.rows[0];

    let {
      nama_barang,
      kategori, kategori_inventori,
      stok, jumlah_stok,
      satuan,
      harga_beli,
      harga_jual,
      harga_satuan,
      deskripsi,
      akun_persediaan_id,
      akun_pendapatan_id,
      akun_hpp_id,
      is_active,
    } = req.body;

    const katFinal = normKatInv(kategori_inventori || kategori || cur.kategori_inventori || cur.kategori);
    const jml = (jumlah_stok !== undefined) ? Number(jumlah_stok)
              : (stok !== undefined) ? Number(stok)
              : Number(cur.jumlah_stok ?? cur.stok ?? 0);

    const hppFinal = (akun_hpp_id !== undefined) ? akun_hpp_id : cur.akun_hpp_id;
    if (katFinal === 'PRODUK_JADI' && (hppFinal === null || hppFinal === undefined)) {
      return res.status(400).json({ ok: false, error: 'akun_hpp_id wajib untuk PRODUK_JADI' });
    }

    let hSatuan = (harga_satuan !== undefined)
      ? Number(harga_satuan)
      : Number(katFinal === 'BAHAN_BAKU'
          ? (harga_beli ?? cur.harga_beli ?? cur.harga_satuan ?? 0)
          : (harga_jual ?? cur.harga_jual ?? cur.harga_satuan ?? 0));

    const hSatuanParam = (Number.isFinite(hSatuan) && hSatuan > 0) ? hSatuan : null;

    const kategoriLegacy = (katFinal === 'BAHAN_BAKU') ? 'bahan' : 'produk';

    const sql = `
      UPDATE public.barang SET
        nama_barang        = COALESCE($1, nama_barang),
        kategori           = COALESCE($2, kategori),
        stok               = $3,
        jumlah_stok        = $3,
        satuan             = COALESCE($4, satuan),
        harga_beli         = COALESCE($5, harga_beli),
        harga_jual         = COALESCE($6, harga_jual),
        akun_persediaan_id = COALESCE($7, akun_persediaan_id),
        akun_pendapatan_id = COALESCE($8, akun_pendapatan_id),
        akun_hpp_id        = COALESCE($9, akun_hpp_id),
        kategori_inventori = COALESCE($10, kategori_inventori),
        deskripsi          = COALESCE($11, deskripsi),
        harga_satuan       = $12,
        is_active          = COALESCE($13, is_active)
      WHERE id_barang = $14
      RETURNING id_barang, nama_barang, kategori_inventori, satuan, jumlah_stok, harga_satuan, deskripsi
    `;
    const params = [
      nama_barang ?? null,
      kategoriLegacy ?? null,
      jml,
      satuan ?? null,
      (harga_beli !== undefined) ? Number(harga_beli) : null,
      (harga_jual !== undefined) ? Number(harga_jual) : null,
      (akun_persediaan_id !== undefined) ? akun_persediaan_id : null,
      (akun_pendapatan_id !== undefined) ? akun_pendapatan_id : null,
      (hppFinal !== undefined) ? hppFinal : null,
      katFinal ?? null,
      deskripsi ?? null,
      hSatuanParam,
      (typeof is_active === 'boolean') ? is_active : null,
      id,
    ];

    const { rows } = await pool.query(sql, params);
    return res.json(rows[0]);
  } catch (e) {
    console.error('updateInventory fatal:', e);
    return res.status(500).json({ ok: false, error: e.detail || e.message || 'INVENTORY_UPDATE_FAILED' });
  }
};

/* =========================================================
 * DELETE /api/inventory/:id
 * - hard delete; kalau kena FK → soft delete (is_active=false)
 * ========================================================= */
exports.deleteInventory = async (req, res) => {
  try {
    const { id } = req.params;

    try {
      const del = await pool.query(
        `DELETE FROM public.barang WHERE id_barang=$1 RETURNING id_barang`,
        [id]
      );
      if (!del.rows.length) return res.status(404).json({ ok: false, error: 'Barang tidak ditemukan' });
      return res.json({ ok: true, message: 'Barang berhasil dihapus' });
    } catch (e) {
      if (e.code === '23503') {
        const soft = await pool.query(
          `UPDATE public.barang SET is_active=false WHERE id_barang=$1 RETURNING id_barang`,
          [id]
        );
        if (!soft.rows.length) return res.status(404).json({ ok: false, error: 'Barang tidak ditemukan' });
        return res.json({ ok: true, message: 'Barang ditandai non-aktif (soft delete)' });
      }
      throw e;
    }
  } catch (e) {
    console.error('deleteInventory fatal:', e);
    return res.status(500).json({ ok: false, error: e.detail || e.message || 'INVENTORY_DELETE_FAILED' });
  }
};

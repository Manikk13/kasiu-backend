// controllers/authController.js
const pool = require('../config/db');
const admin = require('../config/firebase');

function extractIdToken(req) {
  const authz = req.headers.authorization || '';
  if (authz.startsWith('Bearer ')) return authz.slice(7);
  if (req.body && req.body.idToken) return req.body.idToken;
  return null;
}

async function decodeIdTokenOrThrow(idToken) {
  if (!idToken) throw new Error('Token tidak ditemukan');
  const decoded = await admin.auth().verifyIdToken(idToken, true);
  const email = decoded.email || '';
  const nameFromToken = decoded.name || (email ? email.split('@')[0] : 'User');
  if (!email) throw new Error('Token tidak berisi email yang valid');
  return { email, nameFromToken, decoded };
}

exports.me = async (req, res) => {
  try {
    const idToken = extractIdToken(req);
    const { email } = await decodeIdTokenOrThrow(idToken);

    const q = `
      SELECT u.id_users AS id,
             u.nama_users AS name,
             u.email,
             u.is_active,
             u.created_at
        FROM users u
       WHERE u.email = $1
       LIMIT 1;
    `;
    const { rows } = await pool.query(q, [email]);
    if (!rows.length) return res.status(404).json({ message: 'User belum terdaftar' });

    return res.json({ data: rows[0] });
  } catch (e) {
    const msg = e?.message || 'Gagal mengambil profil';
    const code = msg.includes('Token') ? 401 : 500;
    return res.status(code).json({ message: msg });
  }
};

exports.register = async (req, res) => {
  const client = await pool.connect();
  try {
    const idToken = extractIdToken(req);
    const { email, nameFromToken } = await decodeIdTokenOrThrow(idToken);

    // pakai full_name dari body jika ada, kalau kosong fallback ke nameFromToken
    const bodyName = (req.body?.full_name || '').trim();
    const finalName = bodyName || nameFromToken;

    const { role_id, perusahaan } = req.body || {};
    const roleId = typeof role_id === 'string' ? parseInt(role_id, 10) : role_id;

    await client.query('BEGIN');

    const sel = await client.query(
      `SELECT id_users FROM users WHERE email = $1 LIMIT 1`,
      [email]
    );
    if (sel.rows.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'Email sudah terdaftar' });
    }

    const insUser = await client.query(
      `INSERT INTO users (nama_users, email, password, is_active, created_at)
       VALUES ($1, $2, NULL, true, NOW())
       RETURNING id_users AS id, nama_users AS name, email, is_active, created_at`,
      [finalName, email]
    );
    const user = insUser.rows[0];

    if (Number.isFinite(roleId)) {
      await client.query(
        `INSERT INTO userrole (user_id, role_id) VALUES ($1, $2)`,
        [user.id, roleId]
      );
    }

    if (roleId === 1 && perusahaan) {
      const { nama, alamat, jenis_usaha } = perusahaan;
      await client.query(
        `INSERT INTO perusahaan (nama, alamat, jenis_usaha, user_id)
         VALUES ($1, $2, $3, $4)`,
        [nama || null, alamat || null, jenis_usaha || null, user.id]
      );
    }

    await client.query('COMMIT');
    return res.status(201).json({ message: 'Registrasi berhasil', data: user });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('auth.register', e);
    const msg = e?.message || 'Gagal melakukan registrasi';
    const code = msg.includes('Token') ? 401 : 500;
    return res.status(code).json({ message: msg });
  } finally {
    client.release();
  }
};

exports.login = async (req, res) => {
  try {
    const idToken = extractIdToken(req);
    const { email } = await decodeIdTokenOrThrow(idToken);

    const q = `
      SELECT u.id_users AS id,
             u.nama_users AS name,
             u.email,
             u.is_active,
             u.created_at
        FROM users u
       WHERE u.email = $1
       LIMIT 1;
    `;
    const { rows } = await pool.query(q, [email]);
    if (!rows.length) {
      return res.status(404).json({ message: 'User belum terdaftar' });
    }

    return res.json({
      message: 'Login berhasil',
      data: rows[0],
    });
  } catch (e) {
    console.error('auth.login', e);
    const msg = e?.message || 'Token tidak valid';
    const code = msg.includes('Token') ? 401 : 500;
    return res.status(code).json({ message: msg });
  }
};

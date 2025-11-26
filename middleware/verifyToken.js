const admin = require('../config/firebase');
const pool = require('../config/db');
require('dotenv').config();

const verifyToken = async (req, res, next) => {
  try {
    if (process.env.DISABLE_AUTH === 'true') {
      req.user = { id: 0, name: 'Dev User', email: 'dev@example.com', is_active: true };
      return next();
    }

    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Token tidak ditemukan' });
    }
    const idToken = authHeader.slice(7);

    const decoded = await admin.auth().verifyIdToken(idToken, true); // true = cek token revoke
    const email = decoded.email || '';
    const name = decoded.name || (email ? email.split('@')[0] : 'User');

    if (!email) {
      return res.status(401).json({ message: 'Token tidak berisi email yang valid' });
    }

    const sel = await pool.query(
      `SELECT id_users, nama_users, email, is_active 
         FROM users 
        WHERE email = $1 
        LIMIT 1`,
      [email]
    );

    let userRow;
    if (sel.rows.length === 0) {
      const ins = await pool.query(
        `INSERT INTO users (nama_users, email, is_active, created_at)
         VALUES ($1, $2, true, NOW())
         RETURNING id_users, nama_users, email, is_active`,
        [name, email]
      );
      userRow = ins.rows[0];
    } else {
      userRow = sel.rows[0];

      if (name && name !== userRow.nama_users) {
        const upd = await pool.query(
          `UPDATE users 
              SET nama_users = $1 
            WHERE id_users = $2
        RETURNING id_users, nama_users, email, is_active`,
          [name, userRow.id_users]
        );
        userRow = upd.rows[0];
      }
    }

     req.user = {
      id: userRow.id_users,
      name: userRow.nama_users,
      email: userRow.email,
      is_active: userRow.is_active,
    };

    return next();
  } catch (error) {
    console.error('Verifikasi token gagal:', error);
    return res.status(401).json({ message: 'Token tidak valid' });
  }
};

module.exports = verifyToken;
// config/db.js
'use strict';

const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || undefined,
  host: process.env.PGHOST || process.env.DB_HOST || 'localhost',
  port: Number(process.env.PGPORT || process.env.DB_PORT || 5432),
  database: process.env.PGDATABASE || process.env.DB_NAME || 'kasiu',
  user: process.env.PGUSER || process.env.DB_USER || 'postgres',
  password: process.env.PGPASSWORD || process.env.DB_PASS || 'postgres',
  ssl: /(true|1|require)/i.test(String(process.env.PGSSL || 'false'))
    ? { rejectUnauthorized: false }
    : false,
});

pool.on('connect', () => console.log('[DB] connected'));

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
};

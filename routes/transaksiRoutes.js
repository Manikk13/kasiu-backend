// routes/transaksiRoutes.js
const r = require('express').Router();
const c = require('../controllers/transaksiController');
// const { verifyToken } = require('../middleware/verifyToken');

r.post('/masuk',  /*verifyToken,*/ c.createMasuk);   // penjualan, modal, deposito cair
r.post('/keluar', /*verifyToken,*/ c.createKeluar);  // pembelian bahan, biaya, gaji, aset tetap
r.get('/', /*verifyToken,*/ c.list);                 // query transaksi (untuk dashboard/laporan)

module.exports = r;

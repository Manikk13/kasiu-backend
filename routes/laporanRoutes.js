// routes/laporanRoutes.js
const r = require('express').Router();
const c = require('../controllers/laporanController');
// const { verifyToken } = require('../middleware/verifyToken');

r.get('/neraca',      /*verifyToken,*/ c.neraca);      // ?per=YYYY-MM-DD
r.get('/labarugi',    /*verifyToken,*/ c.labaRugi);    // ?dari=...&sampai=...
r.get('/calk',        /*verifyToken,*/ c.calkMinimal); // generate narasi singkat

module.exports = r;

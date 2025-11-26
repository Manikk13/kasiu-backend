// routes/pelunasanRoutes.js
const express = require('express');
const router = express.Router();
const {
  pelunasanPiutang,
  pelunasanUtang,
} = require('../controllers/pelunasanController');

router.post('/piutang', pelunasanPiutang);
router.post('/utang',   pelunasanUtang);

module.exports = router;

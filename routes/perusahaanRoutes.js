const router = require('express').Router();
const c = require('../controllers/perusahaanController');

router.post('/kategori-usaha', c.setKategoriUsaha);

module.exports = router;

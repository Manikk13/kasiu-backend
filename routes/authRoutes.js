const express = require('express');
const router = express.Router();
const c = require('../controllers/authController');

router.get('/me', c.me);

router.post('/register', c.register);

router.post('/login', c.login);

module.exports = router;

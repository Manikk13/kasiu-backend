// routes/dashboardRoutes.js
const r = require('express').Router();
const c = require('../controllers/dashboardController');
// const { verifyToken } = require('../middleware/verifyToken');

r.get('/kpi',        /*verifyToken,*/ c.kpi);
r.get('/inventory',  /*verifyToken,*/ c.inventoryRingkas);

module.exports = r;

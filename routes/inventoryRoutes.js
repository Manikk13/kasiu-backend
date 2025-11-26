// routes/inventoryRoutes.js
const express = require('express');
const router = express.Router();
const inv = require('../controllers/inventoryController');

// Mount di index.js dengan: app.use('/api', require('./routes/inventoryRoutes'));

router.get('/inventory', inv.listInventory);
router.post('/inventory', inv.addInventory);
router.put('/inventory/:id', inv.updateInventory);
router.delete('/inventory/:id', inv.deleteInventory);

module.exports = router;

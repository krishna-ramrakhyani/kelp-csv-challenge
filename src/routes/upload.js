const express = require('express');
const { processCSVAndUpload } = require('../services/csvService');
const router = express.Router();

/**
 * POST /api/upload
 * Triggers the CSV processing and database upload.
 */
router.post('/', async (req, res) => {
  try {
    processCSVAndUpload().catch(console.error);

    res.status(202).json({ 
      message: 'CSV processing started. Check server console for report when complete.' 
    });

  } catch (error) {
    res.status(500).json({ message: 'Failed to start CSV processing', error: error.message });
  }
});

module.exports = router;
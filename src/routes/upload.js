const express = require('express');
const multer = require('multer');
const path = require('path');
const { processCsvFile } = require('../services/csvService');

const router = express.Router();
const upload = multer({ dest: path.join(process.cwd(), 'tmp') });

/**
 * POST /upload
 * multipart form upload: field name 'file'
 * Will save to tmp via multer and then process file.
 */
router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded, use field name `file`' });
    }
    const savedPath = req.file.path;
    const processedCount = await processCsvFile(savedPath);
    return res.json({ message: 'Upload processed', rowsInserted: processedCount });
  } catch (err) {
    console.error('Upload processing failed', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});

/**
 * POST /upload/from-config
 * Processes the CSV file located at configured CSV_INPUT_FOLDER/CSV_INPUT_FILE
 */
router.post('/upload/from-config', async (req, res) => {
  try {
    const folder = process.env.CSV_INPUT_FOLDER || './data';
    const filename = process.env.CSV_INPUT_FILE || 'users.csv';
    const filePath = path.resolve(process.cwd(), folder, filename);
    const processedCount = await processCsvFile(filePath);
    return res.json({ message: 'Configured file processed', rowsInserted: processedCount });
  } catch (err) {
    console.error('processing error', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});

module.exports = router;

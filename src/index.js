require('dotenv').config();
const express = require('express');
const uploadRoute = require('./routes/upload');
const { pool } = require('./config/db');

const app = express();
app.use(express.json());

app.use('/api', uploadRoute);

const port = parseInt(process.env.PORT || '3000', 10);

async function startServer() {
  try {
    // test DB connection
    await pool.query('SELECT 1');
    app.listen(port, () => {
      console.log(`Server listening on port ${port}`);
      console.log('Endpoints: POST /api/upload (multipart form "file")');
      console.log('           POST /api/upload/from-config (process configured CSV file)');
    });
  } catch (err) {
    console.error('Failed to start server - DB connection error', err);
    process.exit(1);
  }
}

startServer();
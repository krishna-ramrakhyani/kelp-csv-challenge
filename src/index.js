require('dotenv').config();
const express = require('express');
const uploadRoutes = require('./routes/upload');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.use('/api/upload', uploadRoutes);

app.get('/', (req, res) => {
  res.send('CSV Upload Service is running. POST to /api/upload to start.');
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
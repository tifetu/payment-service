const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const helmet = require('helmet');
const axios = require('axios');
require('dotenv').config();

const app = express();

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

// MySQL Connection Pool
let pool;
const initDB = async () => {
  try {
    pool = await mysql.createPool({
      host: process.env.MYSQL_HOST || 'localhost',
      user: process.env.MYSQL_USER || 'root',
      password: process.env.MYSQL_PASSWORD || 'password',
      database: process.env.MYSQL_DATABASE || 'cafe_payments',
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0
    });

    const connection = await pool.getConnection();
    
    // Create payment table if not exists
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS payments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        orderId VARCHAR(255) NOT NULL,
        amount DECIMAL(10, 2) NOT NULL,
        status ENUM('pending', 'completed', 'failed') DEFAULT 'pending',
        paymentMethod VARCHAR(50),
        createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);
    
    connection.release();
    console.log('MySQL connected successfully');
  } catch (error) {
    console.error('MySQL connection error:', error);
    setTimeout(initDB, 5000);
  }
};

// Routes
app.get('/health', (req, res) => {
  res.json({ status: 'Payment Service is running' });
});

app.get('/payments', async (req, res) => {
  try {
    const connection = await pool.getConnection();
    const [payments] = await connection.execute('SELECT * FROM payments');
    connection.release();
    res.json(payments);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/payments/:id', async (req, res) => {
  try {
    const connection = await pool.getConnection();
    const [payments] = await connection.execute('SELECT * FROM payments WHERE id = ?', [req.params.id]);
    connection.release();
    
    if (payments.length === 0) return res.status(404).json({ error: 'Payment not found' });
    res.json(payments[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/payments', async (req, res) => {
  try {
    const { orderId, amount, paymentMethod } = req.body;
    
    // Verify order exists
    try {
      await axios.get(`${process.env.ORDER_SERVICE_URL}/orders/${orderId}`);
    } catch (error) {
      return res.status(400).json({ error: 'Order not found' });
    }

    const connection = await pool.getConnection();
    const [result] = await connection.execute(
      'INSERT INTO payments (orderId, amount, paymentMethod) VALUES (?, ?, ?)',
      [orderId, amount, paymentMethod]
    );
    connection.release();

    res.status(201).json({ id: result.insertId, orderId, amount, status: 'pending', paymentMethod });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.put('/payments/:id', async (req, res) => {
  try {
    const { status } = req.body;
    const connection = await pool.getConnection();
    
    await connection.execute(
      'UPDATE payments SET status = ? WHERE id = ?',
      [status, req.params.id]
    );
    
    const [payments] = await connection.execute('SELECT * FROM payments WHERE id = ?', [req.params.id]);
    connection.release();
    
    res.json(payments[0]);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Start server
const PORT = process.env.PORT || 3004;
initDB();
app.listen(PORT, () => console.log(`Payment Service running on port ${PORT}`));

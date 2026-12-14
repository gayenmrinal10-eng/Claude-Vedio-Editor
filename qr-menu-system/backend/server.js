const express = require('express');
const cors = require('cors');
const Database = require('better-sqlite3');
const QRCode = require('qrcode');
const { v4: uuidv4 } = require('uuid');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3001;

// Middleware
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use(express.static(path.join(__dirname, '../frontend')));

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Setup multer for image uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${uuidv4()}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});
const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|gif|webp/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    if (extname && mimetype) {
      cb(null, true);
    } else {
      cb(new Error('Only images are allowed'));
    }
  }
});

// Initialize database
const db = new Database(path.join(__dirname, 'menu.db'));

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS restaurants (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    qr_code TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS menu_items (
    id TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    price REAL NOT NULL,
    image_url TEXT,
    category TEXT DEFAULT 'main',
    is_available INTEGER DEFAULT 1,
    sort_order INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL,
    table_number TEXT,
    items TEXT NOT NULL,
    total_amount REAL NOT NULL,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
  );
`);

// Get or create default restaurant
let restaurant = db.prepare('SELECT * FROM restaurants LIMIT 1').get();
if (!restaurant) {
  const restaurantId = uuidv4();
  db.prepare('INSERT INTO restaurants (id, name) VALUES (?, ?)').run(restaurantId, 'My Restaurant');
  restaurant = { id: restaurantId, name: 'My Restaurant' };
}

// API Routes

// Get restaurant info
app.get('/api/restaurant', (req, res) => {
  res.json(restaurant);
});

// Update restaurant name
app.put('/api/restaurant', (req, res) => {
  const { name } = req.body;
  db.prepare('UPDATE restaurants SET name = ? WHERE id = ?').run(name, restaurant.id);
  restaurant.name = name;
  res.json(restaurant);
});

// Get QR code
app.get('/api/qr-code', (req, res) => {
  const baseUrl = req.query.baseUrl || `${req.protocol}://${req.get('host')}`;
  const menuUrl = `${baseUrl}/menu.html?r=${restaurant.id}`;

  QRCode.toDataURL(menuUrl, { width: 500, margin: 2 }, (err, dataUrl) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to generate QR code' });
    }
    res.json({
      qrCode: dataUrl,
      url: menuUrl,
      restaurantId: restaurant.id
    });
  });
});

// Get all menu items
app.get('/api/menu', (req, res) => {
  const items = db.prepare('SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY sort_order, created_at').all(restaurant.id);
  res.json(items);
});

// Get menu by category
app.get('/api/menu/category/:category', (req, res) => {
  const items = db.prepare('SELECT * FROM menu_items WHERE restaurant_id = ? AND category = ? ORDER BY sort_order, created_at').all(restaurant.id, req.params.category);
  res.json(items);
});

// Add new menu item
app.post('/api/menu', upload.single('image'), (req, res) => {
  try {
    const { name, description, price, category, is_available } = req.body;
    const id = uuidv4();
    const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;

    const stmt = db.prepare(`
      INSERT INTO menu_items (id, restaurant_id, name, description, price, image_url, category, is_available)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(id, restaurant.id, name, description || '', parseFloat(price), imageUrl, category || 'main', is_available ? 1 : 0);

    res.json({
      id,
      name,
      description,
      price: parseFloat(price),
      image_url: imageUrl,
      category,
      is_available: is_available ? 1 : 0
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update menu item
app.put('/api/menu/:id', upload.single('image'), (req, res) => {
  try {
    const { name, description, price, category, is_available } = req.body;
    const existingItem = db.prepare('SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?').get(req.params.id, restaurant.id);

    if (!existingItem) {
      return res.status(404).json({ error: 'Item not found' });
    }

    const imageUrl = req.file ? `/uploads/${req.file.filename}` : existingItem.image_url;

    db.prepare(`
      UPDATE menu_items
      SET name = ?, description = ?, price = ?, image_url = ?, category = ?, is_available = ?
      WHERE id = ? AND restaurant_id = ?
    `).run(name, description || '', parseFloat(price), imageUrl, category || 'main', is_available ? 1 : 0, req.params.id, restaurant.id);

    res.json({
      id: req.params.id,
      name,
      description,
      price: parseFloat(price),
      image_url: imageUrl,
      category,
      is_available: is_available ? 1 : 0
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Delete menu item
app.delete('/api/menu/:id', (req, res) => {
  const item = db.prepare('SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?').get(req.params.id, restaurant.id);

  if (!item) {
    return res.status(404).json({ error: 'Item not found' });
  }

  // Delete image file if exists
  if (item.image_url) {
    const imagePath = path.join(__dirname, item.image_url);
    if (fs.existsSync(imagePath)) {
      fs.unlinkSync(imagePath);
    }
  }

  db.prepare('DELETE FROM menu_items WHERE id = ? AND restaurant_id = ?').run(req.params.id, restaurant.id);
  res.json({ success: true });
});

// Create order
app.post('/api/orders', (req, res) => {
  try {
    const { tableNumber, items } = req.body;
    const id = uuidv4();
    const totalAmount = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    const stmt = db.prepare(`
      INSERT INTO orders (id, restaurant_id, table_number, items, total_amount)
      VALUES (?, ?, ?, ?, ?)
    `);

    stmt.run(id, restaurant.id, tableNumber || 'N/A', JSON.stringify(items), totalAmount);

    res.json({ id, tableNumber, items, totalAmount, status: 'pending' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get all orders
app.get('/api/orders', (req, res) => {
  const orders = db.prepare(`
    SELECT * FROM orders
    WHERE restaurant_id = ?
    ORDER BY created_at DESC
  `).all(restaurant.id);

  res.json(orders);
});

// Update order status
app.put('/api/orders/:id', (req, res) => {
  const { status } = req.body;
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND restaurant_id = ?').get(req.params.id, restaurant.id);

  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  db.prepare('UPDATE orders SET status = ? WHERE id = ? AND restaurant_id = ?').run(status, req.params.id, restaurant.id);
  res.json({ id: req.params.id, status });
});

// Get available categories
app.get('/api/categories', (req, res) => {
  const categories = db.prepare(`
    SELECT DISTINCT category FROM menu_items
    WHERE restaurant_id = ?
    ORDER BY category
  `).all(restaurant.id).map(c => c.category);

  res.json(categories);
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Admin panel: http://localhost:${PORT}/admin.html`);
  console.log(`Customer menu: http://localhost:${PORT}/menu.html`);
});
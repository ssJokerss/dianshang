require('dotenv').config();
const express = require('express');
const path = require('path');
const db = require('./db');
const douyin = require('./douyin');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function mask(s) {
  if (!s) return '';
  return s.length > 6 ? s.slice(0, 3) + '***' + s.slice(-3) : '***';
}

const num = (v, d = 0) => (v === undefined || v === null ? d : v);

// 健康检查（供云平台探活）
app.get('/api/health', (req, res) => res.json({ ok: true, time: Date.now() }));

// 配置状态
app.get('/api/config', (req, res) => {
  res.json({
    configured: douyin.CONFIGURED,
    appKeyMasked: douyin.CONFIGURED ? mask(process.env.DOUYIN_APP_KEY) : '',
    gateway: process.env.DOUYIN_GATEWAY || 'https://openapi-fxg.jinritemai.com/gateway',
  });
});

// 概览统计
app.get('/api/stats', (req, res) => {
  const products = num(db.get('SELECT COUNT(*) c FROM products').c);
  const orders = num(db.get('SELECT COUNT(*) c FROM orders').c);
  const revenue = num(db.get("SELECT COALESCE(SUM(pay_amount),0) s FROM orders WHERE status<>'已取消'").s);
  const byStatus = db.all('SELECT status, COUNT(*) c FROM orders GROUP BY status');
  const lastSync = db.all('SELECT * FROM sync_log ORDER BY at DESC LIMIT 5');
  res.json({ products, orders, revenue, byStatus, lastSync });
});

// 商品列表
app.get('/api/products', (req, res) => {
  const search = (req.query.search || '').toString();
  const page = parseInt(req.query.page || '1', 10);
  const size = 20;
  const off = (page - 1) * size;
  let where = '', params = [];
  if (search) {
    where = 'WHERE name LIKE ? OR product_id LIKE ?';
    params = [`%${search}%`, `%${search}%`];
  }
  const total = num(db.get(`SELECT COUNT(*) c FROM products ${where}`, params).c);
  const items = db.all(
    `SELECT * FROM products ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
    [...params, size, off]
  );
  res.json({ total, page, size, items });
});

// 订单列表
app.get('/api/orders', (req, res) => {
  const status = (req.query.status || '').toString();
  const page = parseInt(req.query.page || '1', 10);
  const size = 20;
  const off = (page - 1) * size;
  let where = '', params = [];
  if (status) {
    where = 'WHERE status=?';
    params = [status];
  }
  const total = num(db.get(`SELECT COUNT(*) c FROM orders ${where}`, params).c);
  const items = db.all(
    `SELECT * FROM orders ${where} ORDER BY order_time DESC LIMIT ? OFFSET ?`,
    [...params, size, off]
  );
  res.json({ total, page, size, items });
});

// 同步商品
app.post('/api/sync/products', async (req, res) => {
  try {
    res.json(await douyin.syncProducts());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 同步订单
app.post('/api/sync/orders', async (req, res) => {
  try {
    res.json(await douyin.syncOrders());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 同步全部
app.post('/api/sync/all', async (req, res) => {
  try {
    const products = await douyin.syncProducts();
    const orders = await douyin.syncOrders();
    res.json({ products, orders });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 手动导入商品（粘贴 JSON 数组）
app.post('/api/import/products', (req, res) => {
  const items = req.body.items || [];
  if (!Array.isArray(items)) return res.status(400).json({ error: 'items 必须是数组' });
  const sql = `INSERT OR REPLACE INTO products
     (product_id, name, price, stock, img, status, source, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'manual', datetime('now'))`;
  const params = items.map((it) => [
    String(it.product_id),
    it.name,
    +it.price || 0,
    +it.stock || 0,
    it.img || '',
    it.status || 'on_sale',
  ]);
  db.runMany(sql, params);
  res.json({ imported: params.length });
});

db.init()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`🚀 服务已启动: http://localhost:${PORT}`);
      if (!douyin.CONFIGURED) {
        console.log('⚠️  未检测到抖音凭据，将使用演示数据。配置 .env 中的 DOUYIN_APP_KEY/SECRET 后可对接真实小店。');
      }
    });
  })
  .catch((e) => {
    console.error('数据库初始化失败:', e);
    process.exit(1);
  });

const crypto = require('crypto');
const https = require('https');
const db = require('./db');

const APP_KEY = process.env.DOUYIN_APP_KEY || '';
const APP_SECRET = process.env.DOUYIN_APP_SECRET || '';
const GATEWAY = process.env.DOUYIN_GATEWAY || 'https://openapi-fxg.jinritemai.com/gateway';

// 是否已配置真实凭据
const CONFIGURED = !!(APP_KEY && APP_SECRET);

/**
 * 抖音开放平台签名（MD5 方式）
 * 规则：app_secret + 按 key 升序拼接的 key+value + app_secret，再 MD5 并转大写
 */
function md5Sign(params, secret) {
  const keys = Object.keys(params).sort();
  let base = secret;
  for (const k of keys) base += k + params[k];
  base += secret;
  return crypto.createHash('md5').update(base, 'utf8').digest('hex').toUpperCase();
}

/**
 * 调用抖店开放平台网关
 */
function call(method, paramJson = {}) {
  return new Promise((resolve, reject) => {
    if (!CONFIGURED) return reject(new Error('DOUYIN_NOT_CONFIGURED'));

    const params = {
      method,
      app_key: APP_KEY,
      timestamp: Math.floor(Date.now() / 1000).toString(),
      v: '2',
      sign_method: 'md5',
      param_json: JSON.stringify(paramJson),
    };
    params.sign = md5Sign(params, APP_SECRET);

    const body = Object.keys(params)
      .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(params[k]))
      .join('&');

    const u = new URL(GATEWAY);
    const req = https.request(
      {
        hostname: u.hostname,
        path: u.pathname + (u.search || ''),
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            const json = JSON.parse(data);
            if (json.err_no && json.err_no !== 0) {
              return reject(new Error(`[${json.err_no}] ${json.message || 'douyin api error'}`));
            }
            resolve(json);
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    req.write(body);
  });
}

function logSync(type, count, status, message) {
  db.run('INSERT INTO sync_log (type, count, status, message) VALUES (?, ?, ?, ?)', [
    type,
    count,
    status,
    message || '',
  ]);
}

// ---------- 演示数据（未配置凭据时使用，保证系统可直接跑通） ----------
function mockProducts() {
  const names = ['纯棉短袖T恤', '无线蓝牙耳机', '316保温杯', '轻量运动鞋', '玻尿酸面膜', '客制化机械键盘', '20000mAh充电宝', '防滑瑜伽垫'];
  return names.map((n, i) => ({
    product_id: 'demo_' + (1000 + i),
    name: n,
    price: +(19.9 + i * 15).toFixed(2),
    stock: Math.floor(Math.random() * 500),
    img: '',
    status: 'on_sale',
  }));
}

function mockOrders(products) {
  const base = products.length ? products : mockProducts();
  const statuses = ['已支付', '待发货', '已完成', '已取消'];
  return Array.from({ length: 30 }).map((_, i) => {
    const p = base[i % base.length];
    const qty = 1 + (i % 3);
    return {
      order_id: 'D' + Date.now() + i,
      product_id: p.product_id,
      product_name: p.name,
      quantity: qty,
      pay_amount: +(p.price * qty).toFixed(2),
      buyer: '用户' + (1000 + i),
      status: statuses[i % statuses.length],
      order_time: new Date(Date.now() - i * 3600 * 1000).toISOString(),
    };
  });
}

// ---------- 同步商品 ----------
async function syncProducts() {
  let items = [];
  let mock = false;

  if (CONFIGURED) {
    try {
      // 抖店商品列表接口（具体字段以开放平台最新文档为准）
      const r = await call('product.listV2Query', { page: 1, size: 100, status: '' });
      const list = (r.data && (r.data.product_list || r.data.list || [])) || [];
      items = list.map((it) => ({
        product_id: String(it.product_id),
        name: it.name,
        price: it.price,
        stock: it.stock_num,
        img: it.pic || '',
        status: it.status || 'on_sale',
      }));
    } catch (e) {
      if (e.message !== 'DOUYIN_NOT_CONFIGURED') throw e;
    }
  }

  if (!items.length) {
    items = mockProducts();
    mock = true;
  }

  const sql = `INSERT OR REPLACE INTO products
     (product_id, name, price, stock, img, status, source, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'douyin', datetime('now'))`;
  const params = items.map((it) => [
    String(it.product_id),
    it.name,
    +it.price || 0,
    +it.stock || 0,
    it.img || '',
    it.status || 'on_sale',
  ]);
  db.runMany(sql, params);
  const count = params.length;
  logSync('products', count, mock ? 'mock' : 'ok', mock ? '演示数据（未配置抖音凭据）' : '');
  return { count, mock, configured: CONFIGURED };
}

// ---------- 同步订单 ----------
async function syncOrders() {
  let items = [];
  let mock = false;

  if (CONFIGURED) {
    try {
      const end = new Date();
      const start = new Date(Date.now() - 30 * 24 * 3600 * 1000);
      const r = await call('order.searchList', {
        page: 1,
        size: 100,
        order_status: '',
        start_time: start.getTime(),
        end_time: end.getTime(),
      });
      const list = (r.data && (r.data.order_list || r.data.list || [])) || [];
      items = list.map((it) => ({
        order_id: String(it.order_id),
        product_id: String(it.product_id || ''),
        product_name: it.product_name || '',
        quantity: it.item_num || 1,
        pay_amount: it.pay_amount,
        buyer: it.buyer_name || '',
        status: it.order_status_name || '未知',
        order_time: it.create_time ? new Date(+it.create_time).toISOString() : new Date().toISOString(),
      }));
    } catch (e) {
      if (e.message !== 'DOUYIN_NOT_CONFIGURED') throw e;
    }
  }

  if (!items.length) {
    const ps = db.all('SELECT * FROM products');
    items = mockOrders(ps);
    mock = true;
  }

  const sql = `INSERT OR REPLACE INTO orders
     (order_id, product_id, product_name, quantity, pay_amount, buyer, status, order_time, source, raw)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'douyin', ?)`;
  const params = items.map((it) => [
    String(it.order_id),
    String(it.product_id || ''),
    it.product_name || '',
    +it.quantity || 1,
    +it.pay_amount || 0,
    it.buyer || '',
    it.status || '未知',
    it.order_time || new Date().toISOString(),
    JSON.stringify(it),
  ]);
  db.runMany(sql, params);
  const count = params.length;
  logSync('orders', count, mock ? 'mock' : 'ok', mock ? '演示数据' : '');
  return { count, mock, configured: CONFIGURED };
}

module.exports = { call, syncProducts, syncOrders, CONFIGURED };

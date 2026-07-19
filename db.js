// 使用 sql.js（SQLite 编译为 WASM，纯 JS，随包分发，无需原生编译/联网下载二进制）
// 并在本地文件上做持久化，对外暴露与 SQLite 相似的辅助 API。
const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, 'shop.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id  TEXT UNIQUE,
  name        TEXT,
  price       REAL,
  stock       INTEGER DEFAULT 0,
  img         TEXT,
  status      TEXT,
  source      TEXT DEFAULT 'douyin',
  created_at  TEXT DEFAULT (datetime('now')),
  updated_at  TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS orders (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id     TEXT UNIQUE,
  product_id   TEXT,
  product_name TEXT,
  quantity     INTEGER,
  pay_amount   REAL,
  buyer        TEXT,
  status       TEXT,
  order_time   TEXT,
  source       TEXT DEFAULT 'douyin',
  raw          TEXT,
  created_at   TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sync_log (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  type     TEXT,
  count    INTEGER,
  status   TEXT,
  message  TEXT,
  at       TEXT DEFAULT (datetime('now'))
);
`;

let db = null;

async function init() {
  const SQL = await initSqlJs();
  const buf = fs.existsSync(dbPath) ? fs.readFileSync(dbPath) : undefined;
  db = new SQL.Database(buf);
  db.run(SCHEMA);
  save();
}

function save() {
  const data = db.export();
  fs.writeFileSync(dbPath, Buffer.from(data));
}

function all(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

function get(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  let row;
  if (stmt.step()) row = stmt.getAsObject();
  stmt.free();
  return row;
}

function run(sql, params = []) {
  db.run(sql, params);
  save();
}

// 批量插入：同一条预编译语句复用，整体作为一个事务，仅落盘一次
function runMany(sql, list) {
  const stmt = db.prepare(sql);
  db.run('BEGIN');
  try {
    for (const p of list) stmt.run(p);
    db.run('COMMIT');
  } catch (e) {
    db.run('ROLLBACK');
    throw e;
  }
  stmt.free();
  save();
}

function transaction(fn) {
  db.run('BEGIN');
  try {
    fn();
    db.run('COMMIT');
  } catch (e) {
    db.run('ROLLBACK');
    throw e;
  }
  save();
}

module.exports = { init, all, get, run, runMany, transaction, save };

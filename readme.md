# 抖音小店数据整合平台

一个基于 **Node.js + Express + SQLite** 的全栈项目，用于对接**抖音小店（抖店）开放平台**，
把商品与订单数据拉取并落库，再通过可视化看板进行查看、筛选与统计，最后可一键发布到线上供他人访问。

> 未配置抖音凭据时，系统会自动使用「演示数据」，保证你**无需任何账号即可先把整套流程跑通**。

## 功能

- 📦 商品管理：从抖音小店拉取商品，支持本地搜索、分页
- 📑 订单管理：同步订单，按状态筛选、分页查看
- 📊 数据概览：商品数 / 订单数 / 成交额 / 状态分布 / 同步日志
- 🔄 数据同步：一键同步商品、订单或全部，写入 `sync_log`
- 📥 手动导入：支持粘贴 JSON 数组批量导入商品
- 🚀 云端就绪：`render.yaml` / `Procfile` 已就绪，可一键部署

## 目录结构

```
dianshang/
├── server.js          # Express 服务与 API
├── db.js              # SQLite 初始化与建表
├── douyin.js          # 抖音开放平台客户端（签名 + 同步 + 演示兜底）
├── public/            # 前端看板（原生 HTML/CSS/JS，无需构建）
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── data/              # SQLite 数据库文件（自动生成，已 gitignore）
├── package.json
├── .env.example
├── render.yaml        # Render 一键部署配置
└── Procfile
```

## 本地运行

要求 Node.js ≥ 18。

```bash
# 1. 安装依赖
npm install

# 2.（可选）复制环境变量模板
cp .env.example .env

# 3. 启动
npm start
# 开发模式（文件变更自动重启）：npm run dev
```

打开 http://localhost:3000 即可访问看板。此时为演示模式，点「数据同步 → 同步全部」会生成演示数据。

## 对接真实抖音小店

1. 前往 [抖店开放平台](https://op.jinritemai.com) 注册并创建应用，获取 `App Key` 与 `App Secret`。
2. 在 `.env` 中填写：

   ```ini
   DOUYIN_APP_KEY=你的app_key
   DOUYIN_APP_SECRET=你的app_secret
   ```

3. 重启服务，顶部状态会变为「已对接抖音」，点击同步即可拉取真实数据。

> 接口说明：`douyin.js` 已实现开放平台的 **MD5 签名**与网关调用，默认使用
> `product.listV2Query`（商品）与 `order.searchList`（订单）。不同类目/版本字段可能略有差异，
> 请在 `douyin.js` 的 `syncProducts` / `syncOrders` 中按官方最新文档微调字段映射。

## 发布到线上环境

本项目已做好云端部署准备，推荐两种零成本方式：

### 方式一：Render（推荐，最简单）

1. 把本仓库推送到 GitHub。
2. 打开 https://render.com ，New → Blueprint，选择该仓库，自动识别 `render.yaml`。
3. 在 Environment 中填入 `DOUYIN_APP_KEY` / `DOUYIN_APP_SECRET`（如需真实数据）。
4. 部署完成后获得 `https://xxx.onrender.com` 公网地址，任何人可访问。

或点击一键部署：在 Render 中导入本仓库即可，免费套餐足够演示使用。

### 方式二：Railway / Fly.io / 任意 Node PaaS

- Build：`npm install`
- Start：`npm start`
- 监听端口读取环境变量 `PORT`

### 关于数据库持久化

默认使用本地 SQLite 文件（`data/shop.db`）。
- **Render 免费版**磁盘为临时盘，每次部署会重置数据，适合演示。
- 生产环境建议：① 升级 Render 挂载持久盘；② 或改用托管数据库（PostgreSQL），
  把 `db.js` 替换为 `pg` 驱动，业务代码无需改动。

## API 一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/config` | 对接状态 |
| GET | `/api/stats` | 概览统计 |
| GET | `/api/products?search=&page=` | 商品列表 |
| GET | `/api/orders?status=&page=` | 订单列表 |
| POST | `/api/sync/products` | 同步商品 |
| POST | `/api/sync/orders` | 同步订单 |
| POST | `/api/sync/all` | 同步全部 |
| POST | `/api/import/products` | 手动导入商品 |

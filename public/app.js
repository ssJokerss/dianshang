const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

// 选项卡切换
$$('.tab').forEach((t) => {
  t.addEventListener('click', () => {
    $$('.tab').forEach((x) => x.classList.remove('active'));
    $$('.panel').forEach((x) => x.classList.remove('active'));
    t.classList.add('active');
    $('#' + t.dataset.tab).classList.add('active');
  });
});

async function api(url, opts) {
  const r = await fetch(url, opts);
  return r.json();
}

// 连接状态
async function loadConfig() {
  const c = await api('/api/config');
  const el = $('#connState');
  if (c.configured) {
    el.textContent = '已对接抖音: ' + c.appKeyMasked;
    el.className = 'conn ok';
  } else {
    el.textContent = '演示模式（未配置抖音凭据）';
    el.className = 'conn warn';
  }
  $('#configInfo').innerHTML = `
    <div>对接状态：<b>${c.configured ? '已对接真实抖音小店' : '未对接（当前为演示数据）'}</b></div>
    <div>App Key：${c.appKeyMasked || '—'}</div>
    <div>网关：${c.gateway}</div>
    <div style="margin-top:8px;color:#8a93a0">在服务器 .env 中配置 DOUYIN_APP_KEY / DOUYIN_APP_SECRET 后即可对接你的真实小店。</div>`;
}

// 概览
async function loadStats() {
  const s = await api('/api/stats');
  $('#statProducts').textContent = s.products;
  $('#statOrders').textContent = s.orders;
  $('#statRevenue').textContent = (+s.revenue).toFixed(2);
  $('#statusChart').innerHTML = s.byStatus.length
    ? s.byStatus.map((x) => `<span class="pill">${x.status || '未知'} · ${x.c}</span>`).join('')
    : '<span class="pill">暂无订单</span>';
  $('#syncTable tbody').innerHTML = s.lastSync.length
    ? s.lastSync
        .map(
          (x) =>
            `<tr><td>${x.type}</td><td>${x.count}</td><td>${x.status}</td><td>${x.message || '-'}</td><td>${x.at}</td></tr>`
        )
        .join('')
    : '<tr><td colspan="5" style="color:#8a93a0">暂无同步记录，去「数据同步」拉取一次吧</td></tr>';
}

// 商品
let productPage = 1;
async function loadProducts() {
  const q = $('#productSearch').value;
  const s = await api('/api/products?page=' + productPage + '&search=' + encodeURIComponent(q));
  $('#productTable tbody').innerHTML = s.items.length
    ? s.items
        .map(
          (p) =>
            `<tr><td>${p.product_id}</td><td>${p.name}</td><td>¥${p.price}</td><td>${p.stock}</td><td>${p.status}</td><td>${p.source}</td></tr>`
        )
        .join('')
    : '<tr><td colspan="6" style="color:#8a93a0">暂无商品，请先同步</td></tr>';
  $('#productPager').innerHTML = `<span>共 ${s.total} 条</span>
    <button ${productPage <= 1 ? 'disabled' : ''} onclick="productPage--;loadProducts()">上一页</button>
    <button ${productPage * s.size >= s.total ? 'disabled' : ''} onclick="productPage++;loadProducts()">下一页</button>`;
}

// 订单
let orderPage = 1;
async function loadOrders() {
  const st = $('#orderStatus').value;
  const s = await api('/api/orders?page=' + orderPage + '&status=' + encodeURIComponent(st));
  $('#orderTable tbody').innerHTML = s.items.length
    ? s.items
        .map(
          (o) =>
            `<tr><td>${o.order_id}</td><td>${o.product_name}</td><td>${o.quantity}</td><td>¥${o.pay_amount}</td><td>${o.buyer}</td><td>${o.status}</td><td>${o.order_time}</td></tr>`
        )
        .join('')
    : '<tr><td colspan="7" style="color:#8a93a0">暂无订单，请先同步</td></tr>';
  $('#orderPager').innerHTML = `<span>共 ${s.total} 条</span>
    <button ${orderPage <= 1 ? 'disabled' : ''} onclick="orderPage--;loadOrders()">上一页</button>
    <button ${orderPage * s.size >= s.total ? 'disabled' : ''} onclick="orderPage++;loadOrders()">下一页</button>`;
}

async function refreshStatusOptions() {
  const s = await api('/api/stats');
  const sel = $('#orderStatus');
  const cur = sel.value;
  sel.innerHTML =
    '<option value="">全部状态</option>' +
    s.byStatus.map((x) => `<option value="${x.status}">${x.status} (${x.c})</option>`).join('');
  sel.value = cur;
}

// 同步操作
async function doSync(type) {
  const btn = type === 'all' ? $('#syncAll') : type === 'products' ? $('#syncProducts') : $('#syncOrders');
  btn.disabled = true;
  $('#syncResult').textContent = '同步中…';
  try {
    let res;
    if (type === 'products') res = await api('/api/sync/products', { method: 'POST' });
    else if (type === 'orders') res = await api('/api/sync/orders', { method: 'POST' });
    else res = await api('/api/sync/all', { method: 'POST' });
    $('#syncResult').textContent = JSON.stringify(res, null, 2);
    await loadStats();
    await loadProducts();
    await loadOrders();
    await refreshStatusOptions();
    await loadConfig();
  } catch (e) {
    $('#syncResult').textContent = '同步失败: ' + e.message;
  } finally {
    btn.disabled = false;
  }
}

// 事件绑定
$('#productSearchBtn').onclick = () => { productPage = 1; loadProducts(); };
$('#productSearch').onkeydown = (e) => { if (e.key === 'Enter') { productPage = 1; loadProducts(); } };
$('#orderFilterBtn').onclick = () => { orderPage = 1; loadOrders(); };
$('#syncProducts').onclick = () => doSync('products');
$('#syncOrders').onclick = () => doSync('orders');
$('#syncAll').onclick = () => doSync('all');
$('#importBtn').onclick = async () => {
  try {
    const items = JSON.parse($('#importJson').value);
    const res = await api('/api/import/products', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) });
    $('#importResult').textContent = '导入成功: ' + JSON.stringify(res);
    await loadStats(); await loadProducts(); await refreshStatusOptions();
  } catch (e) {
    $('#importResult').textContent = '导入失败: ' + e.message;
  }
};

// 初始化
(async () => {
  await loadConfig();
  await loadStats();
  await loadProducts();
  await loadOrders();
  await refreshStatusOptions();
})();

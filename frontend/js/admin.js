(function () {
  const TOKEN_KEY = 'bohay_admin_token';
  const CASHIER_CART_KEY = 'bohay_cashier_cart_v1';
  const CASH_METHOD = 'Bayar di kasir (tunai)';
  const QRIS_METHOD = 'QRIS';
  const BANK_METHOD = 'Transfer bank';
  const MAX_QRIS_BYTES = 2 * 1024 * 1024;
  const STATUS_ORDER = ['received', 'cooking', 'ready', 'completed', 'cancelled'];

  let token = localStorage.getItem(TOKEN_KEY) || '';
  let admin = null;
  let currentTab = 'dashboard';
  let ordersList = [];
  let currentOrderDetail = null;
  let cashierMenu = [];
  let cashierToppings = [];
  let cashierCart = loadJSON(CASHIER_CART_KEY, []);
  let cashierSubmitting = false;
  let currentCashierProduct = null;
  let orderSearchTimer = null;
  let paymentMethods = [CASH_METHOD];
  let paymentSettings = {
    bank_name: '',
    bank_account_number: '',
    bank_account_name: '',
    qris_image: null,
  };
  let pendingQrisImage;

  const elements = {
    loginView: document.getElementById('loginView'),
    adminView: document.getElementById('adminView'),
    loginForm: document.getElementById('loginForm'),
    loginError: document.getElementById('loginError'),
    loginUsername: document.getElementById('loginUsername'),
    loginPassword: document.getElementById('loginPassword'),
    loginSubmit: document.getElementById('loginSubmit'),
    adminName: document.getElementById('adminName'),
    adminUsername: document.getElementById('adminUsername'),
    pageTitle: document.getElementById('pageTitle'),
    logoutBtn: document.getElementById('logoutBtn'),
    navButtons: [...document.querySelectorAll('.admin-nav-btn')],
    statGrid: document.getElementById('statGrid'),
    statusBreakdown: document.getElementById('statusBreakdown'),
    topMenus: document.getElementById('topMenus'),
    dashboardRecent: document.getElementById('dashboardRecent'),
    refreshDashboard: document.getElementById('refreshDashboard'),
    ordersTable: document.getElementById('ordersTable'),
    orderSearch: document.getElementById('orderSearch'),
    orderStatusFilter: document.getElementById('orderStatusFilter'),
    refreshOrders: document.getElementById('refreshOrders'),
    cashierMenuGrid: document.getElementById('cashierMenuGrid'),
    cashierCart: document.getElementById('cashierCart'),
    cashierSummary: document.getElementById('cashierSummary'),
    clearCashierCart: document.getElementById('clearCashierCart'),
    cashierForm: document.getElementById('cashierForm'),
    cashierName: document.getElementById('cashierName'),
    cashierPhone: document.getElementById('cashierPhone'),
    cashierPickupTime: document.getElementById('cashierPickupTime'),
    cashierTableNumber: document.getElementById('cashierTableNumber'),
    cashierPaymentMethod: document.getElementById('cashierPaymentMethod'),
    cashReceivedField: document.getElementById('cashReceivedField'),
    cashierCashReceived: document.getElementById('cashierCashReceived'),
    cashierChange: document.getElementById('cashierChange'),
    cashierSubmit: document.getElementById('cashierSubmit'),
    cashierNotice: document.getElementById('cashierNotice'),
    adminMenuList: document.getElementById('adminMenuList'),
    refreshMenu: document.getElementById('refreshMenu'),
    paymentForm: document.getElementById('paymentForm'),
    paymentBankAccount: document.getElementById('paymentBankAccount'),
    paymentBankName: document.getElementById('paymentBankName'),
    paymentBankAccountName: document.getElementById('paymentBankAccountName'),
    paymentQrisFile: document.getElementById('paymentQrisFile'),
    paymentQrisPreview: document.getElementById('paymentQrisPreview'),
    paymentAvailability: document.getElementById('paymentAvailability'),
    paymentNotice: document.getElementById('paymentNotice'),
    paymentSave: document.getElementById('paymentSave'),
    paymentRemoveQris: document.getElementById('paymentRemoveQris'),
    refreshPaymentSettings: document.getElementById('refreshPaymentSettings'),
    adminModal: document.getElementById('adminModal'),
    adminModalTitle: document.getElementById('adminModalTitle'),
    adminModalBody: document.getElementById('adminModalBody'),
    closeAdminModal: document.getElementById('closeAdminModal'),
    adminMenuToggle: document.getElementById('adminMenuToggle'),
    adminSidebarBackdrop: document.getElementById('adminSidebarBackdrop'),
  };

  function closeAdminNav() {
    document.body.classList.remove('admin-nav-open');
    if (elements.adminMenuToggle) elements.adminMenuToggle.setAttribute('aria-expanded', 'false');
  }

  function toggleAdminNav() {
    const open = !document.body.classList.contains('admin-nav-open');
    document.body.classList.toggle('admin-nav-open', open);
    if (elements.adminMenuToggle) elements.adminMenuToggle.setAttribute('aria-expanded', String(open));
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) ?? fallback : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      // abaikan jika localStorage tidak tersedia
    }
  }

  function showLoginError(message) {
    elements.loginError.textContent = message;
    elements.loginError.classList.toggle('show', Boolean(message));
  }

  function showLoginView() {
    elements.loginView.classList.remove('hidden');
    elements.adminView.classList.add('hidden');
    closeAdminNav();
  }

  function showAdminView() {
    elements.loginView.classList.add('hidden');
    elements.adminView.classList.remove('hidden');
    elements.adminName.textContent = admin?.name || 'Admin';
    elements.adminUsername.textContent = admin?.username ? `@${admin.username}` : '';
  }

  function logout(message = '') {
    token = '';
    admin = null;
    localStorage.removeItem(TOKEN_KEY);
    showLoginView();
    showLoginError(message);
    elements.loginPassword.value = '';
  }

  async function api(path, options = {}) {
    try {
      return await SB.request(`/admin${path}`, { ...options, token });
    } catch (error) {
      if (error.status === 401 && token) {
        logout('Sesi login berakhir atau tidak valid. Silakan login kembali.');
      }
      throw error;
    }
  }

  function setModal(title, html) {
    elements.adminModalTitle.textContent = title;
    elements.adminModalBody.innerHTML = html;
    elements.adminModal.classList.add('open');
  }

  function closeModal() {
    elements.adminModal.classList.remove('open');
    elements.adminModalBody.innerHTML = '';
    currentOrderDetail = null;
    currentCashierProduct = null;
  }

  function showTab(tab) {
    currentTab = tab;
    closeAdminNav();
    const titles = {
      dashboard: 'Dashboard',
      orders: 'Kelola Pesanan',
      cashier: 'Kasir',
      payment: 'Pembayaran',
      menu: 'Ketersediaan Menu',
    };
    elements.pageTitle.textContent = titles[tab] || 'Admin';
    elements.navButtons.forEach((button) => {
      button.classList.toggle('active', button.dataset.tab === tab);
    });
    document.querySelectorAll('.admin-tab').forEach((section) => {
      section.classList.toggle('hidden', section.id !== `tab-${tab}`);
    });

    if (tab === 'dashboard') loadDashboard();
    if (tab === 'orders') loadOrders();
    if (tab === 'cashier') loadCashierData();
    if (tab === 'payment') loadPaymentSettings();
    if (tab === 'menu') loadAdminMenu();
  }

  async function handleLogin(event) {
    event.preventDefault();
    showLoginError('');
    const username = elements.loginUsername.value.trim();
    const password = elements.loginPassword.value;
    if (!username || !password) {
      showLoginError('Username dan password wajib diisi.');
      return;
    }
    elements.loginSubmit.disabled = true;
    elements.loginSubmit.textContent = 'Memeriksa...';
    try {
      const data = await SB.request('/admin/login', {
        method: 'POST',
        body: { username, password },
      });
      token = data.token;
      admin = data.admin;
      localStorage.setItem(TOKEN_KEY, token);
      elements.loginForm.reset();
      showAdminView();
      showTab('dashboard');
    } catch (error) {
      showLoginError(error.message);
    } finally {
      elements.loginSubmit.disabled = false;
      elements.loginSubmit.textContent = 'Masuk';
    }
  }

  function formatShortItems(order) {
    if (!order.items?.length) return '-';
    const totalQty = order.items.reduce((sum, item) => sum + Number(item.quantity), 0);
    const names = order.items
      .slice(0, 2)
      .map((item) => `${item.quantity}× ${item.menu_name}`)
      .join(', ');
    const suffix = order.items.length > 2 ? ` +${order.items.length - 2}` : '';
    return `${totalQty} item • ${SB.escapeHTML(names)}${suffix}`;
  }

  function orderTableRows(orders) {
    if (!orders.length) {
      return '<div class="empty" style="margin:14px">Belum ada pesanan yang sesuai.</div>';
    }
    return `<table class="admin-table">
      <thead>
        <tr>
          <th>Pesanan</th>
          <th>Pelanggan</th>
          <th>Pengambilan</th>
          <th>Item</th>
          <th>Total</th>
          <th>Status</th>
          <th>Aksi</th>
        </tr>
      </thead>
      <tbody>
        ${orders
          .map(
            (order) => `<tr>
              <td data-label="Pesanan">
                <div class="cell-main">
                  <span class="order-number-cell">${SB.escapeHTML(order.order_number)}</span>
                  <span class="order-sub">${SB.formatDateTime(order.created_at)}</span>
                  <span class="order-sub">${order.source === 'cashier' ? 'Kasir' : 'Online'}</span>
                </div>
              </td>
              <td data-label="Pelanggan">
                <div class="cell-main">
                  <strong>${SB.escapeHTML(order.customer_name)}</strong>
                  <span class="order-sub">${SB.escapeHTML(order.customer_phone)}</span>
                </div>
              </td>
              <td data-label="Pengambilan">
                <div class="cell-main">
                  <strong>Jam ${SB.escapeHTML(order.pickup_time)}</strong>
                  <span class="order-sub">Meja ${SB.escapeHTML(order.table_number)}</span>
                </div>
              </td>
              <td data-label="Item">
                <div class="cell-main" style="max-width:230px">${formatShortItems(order)}</div>
              </td>
              <td data-label="Total">
                <div class="cell-main">
                  <strong>${SB.rupiah(order.total)}</strong>
                  <span class="order-sub">${SB.paymentStatusChip(order.payment_status)}</span>
                </div>
              </td>
              <td data-label="Status">
                <div class="cell-main">${SB.statusChip(order.status)}</div>
              </td>
              <td data-label="Aksi">
                <div class="cell-main table-actions">
                  <button class="btn btn-dark btn-small" type="button" data-order-detail="${order.id}">Detail</button>
                </div>
              </td>
            </tr>`
          )
          .join('')}
      </tbody>
    </table>`;
  }

  async function loadDashboard() {
    try {
      const data = await api('/stats');
      const { summary } = data;
      elements.statGrid.innerHTML = `
        <div class="stat-card">
          <div class="stat-label">Total Pesanan</div>
          <div class="stat-value">${summary.total_orders}</div>
          <div class="stat-note">${summary.orders_today} pesanan hari ini</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Pesanan Aktif</div>
          <div class="stat-value">${summary.active_orders}</div>
          <div class="stat-note">Diterima, dimasak, atau siap diambil</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Pendapatan Lunas</div>
          <div class="stat-value">${SB.rupiah(summary.revenue_paid)}</div>
          <div class="stat-note">Total pesanan non-batal: ${SB.rupiah(summary.revenue_total)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Belum Dibayar</div>
          <div class="stat-value">${SB.rupiah(summary.revenue_unpaid)}</div>
          <div class="stat-note">Menunggu konfirmasi pembayaran</div>
        </div>`;

      elements.statusBreakdown.innerHTML = STATUS_ORDER.map(
        (status) => `<div class="breakdown-row">
          <span>${SB.statusChip(status)}</span>
          <strong>${data.status_counts[status] || 0}</strong>
        </div>`
      ).join('');

      if (!data.top_menus.length) {
        elements.topMenus.innerHTML = '<div class="empty">Belum ada penjualan.</div>';
      } else {
        elements.topMenus.innerHTML = data.top_menus
          .map(
            (menu) => `<div class="breakdown-row">
              <span><b>${SB.escapeHTML(menu.menu_name)}</b><br><small style="color:var(--muted)">${SB.rupiah(menu.revenue)}</small></span>
              <strong>${menu.quantity} porsi</strong>
            </div>`
          )
          .join('');
      }
      elements.dashboardRecent.innerHTML = orderTableRows(data.recent_orders);
    } catch (error) {
      if (error.status !== 401) SB.showToast(error.message, true);
    }
  }

  async function loadOrders() {
    try {
      const params = new URLSearchParams();
      const search = elements.orderSearch.value.trim();
      const status = elements.orderStatusFilter.value;
      if (search) params.set('search', search);
      if (status) params.set('status', status);
      const suffix = params.toString() ? `?${params.toString()}` : '';
      const data = await api(`/orders${suffix}`);
      ordersList = data.orders;
      elements.ordersTable.innerHTML = orderTableRows(ordersList);
    } catch (error) {
      if (error.status !== 401) SB.showToast(error.message, true);
    }
  }

  function buildOrderDetailHtml(order) {
    const items = (order.items || [])
      .map((item) => {
        const details = [];
        if (Number(item.spice_level) > 0) details.push(SB.spiceLabel(item.spice_level));
        if (item.toppings?.length) {
          details.push(item.toppings.map((topping) => SB.escapeHTML(topping.topping_name)).join(', '));
        }
        if (item.notes) details.push(`Catatan: ${SB.escapeHTML(item.notes)}`);
        return `<li>
          <div>
            <strong>${item.quantity}× ${SB.escapeHTML(item.menu_name)}</strong>
            ${details.length ? `<small>${details.join(' • ')}</small>` : ''}
            <small>Harga satuan: ${SB.rupiah(item.unit_price)}</small>
          </div>
          <span>${SB.rupiah(item.line_total)}</span>
        </li>`;
      })
      .join('');

    const statusButtons = STATUS_ORDER.map(
      (status) => `<button class="status-action-btn ${status === order.status ? 'active' : ''} ${status === 'cancelled' ? 'cancel' : ''}"
        type="button" data-status-action="${status}" ${status === order.status ? 'disabled' : ''}>
        ${SB.escapeHTML(SB.STATUS[status].label)}
      </button>`
    ).join('');

    const paymentButton =
      order.payment_status === 'paid'
        ? `<button class="btn btn-ghost btn-small" type="button" data-payment-action="unpaid">Tandai Belum Dibayar</button>`
        : `<button class="btn btn-red btn-small" type="button" data-payment-action="paid">Tandai Lunas</button>`;

    const cashSection =
      order.cash_received !== null && order.cash_received !== undefined
        ? `<div class="sum-row"><span>Uang tunai diterima</span><strong>${SB.rupiah(order.cash_received)}</strong></div>
           <div class="sum-row"><span>Kembalian</span><strong>${SB.rupiah(order.change_amount || 0)}</strong></div>`
        : '';

    return `
      <div class="detail-section">
        <h4 style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <span>${SB.escapeHTML(order.order_number)}</span>
          <span class="order-badges">
            ${SB.statusChip(order.status)}
            ${SB.paymentStatusChip(order.payment_status)}
          </span>
        </h4>
        ${SB.orderProgress(order.status)}
        <div class="detail-grid">
          <span>Pelanggan: <b>${SB.escapeHTML(order.customer_name)}</b></span>
          <span>WhatsApp: <b>${SB.escapeHTML(order.customer_phone)}</b></span>
          <span>Jam pengambilan: <b>${SB.escapeHTML(order.pickup_time)}</b></span>
          <span>Nomor meja: <b>${SB.escapeHTML(order.table_number)}</b></span>
          <span>Metode bayar: <b>${SB.escapeHTML(order.payment_method)}</b></span>
          <span>Waktu pesan: <b>${SB.formatDateTime(order.created_at)}</b></span>
          <span>Sumber: <b>${order.source === 'cashier' ? 'Kasir' : 'Online'}</b></span>
        </div>
      </div>

      <div class="detail-section">
        <h4>Item Pesanan</h4>
        <ul class="detail-items">${items}</ul>
        <div class="sum-row"><span>Subtotal</span><strong>${SB.rupiah(order.subtotal)}</strong></div>
        <div class="sum-row"><span>Biaya kemasan</span><strong>${SB.rupiah(order.packaging_fee)}</strong></div>
        <div class="sum-row"><span>Biaya layanan (2%)</span><strong>${SB.rupiah(order.service_fee)}</strong></div>
        <div class="sum-row total"><span>Total bayar</span><strong>${SB.rupiah(order.total)}</strong></div>
        ${cashSection}
      </div>

      <div class="detail-section">
        <h4>Ubah Status Pesanan</h4>
        <div class="detail-actions">${statusButtons}</div>
        <h4>Pembayaran</h4>
        <div class="detail-actions" style="margin-bottom:0">
          ${paymentButton}
          <button class="btn btn-dark btn-small" type="button" data-print-receipt="${order.id}">Cetak Struk</button>
        </div>
      </div>`;
  }

  function renderOrderDetail() {
    if (!currentOrderDetail) return;
    setModal(`Detail Pesanan ${currentOrderDetail.order_number}`, buildOrderDetailHtml(currentOrderDetail));
  }

  async function openOrderDetail(id) {
    try {
      const data = await api(`/orders/${id}`);
      currentOrderDetail = data.order;
      renderOrderDetail();
    } catch (error) {
      if (error.status !== 401) SB.showToast(error.message, true);
    }
  }

  async function updateOrderStatus(id, status) {
    try {
      const data = await api(`/orders/${id}/status`, {
        method: 'PATCH',
        body: { status },
      });
      currentOrderDetail = data.order;
      renderOrderDetail();
      SB.showToast(`Status pesanan diubah menjadi: ${SB.statusLabel(status)}.`);
      if (currentTab === 'orders') loadOrders();
      if (currentTab === 'dashboard') loadDashboard();
    } catch (error) {
      if (error.status !== 401) SB.showToast(error.message, true);
    }
  }

  async function updatePaymentStatus(id, paymentStatus) {
    try {
      const data = await api(`/orders/${id}/payment`, {
        method: 'PATCH',
        body: { payment_status: paymentStatus },
      });
      currentOrderDetail = data.order;
      renderOrderDetail();
      SB.showToast(`Status pembayaran: ${SB.PAYMENT_STATUS[paymentStatus]}.`);
      if (currentTab === 'orders') loadOrders();
      if (currentTab === 'dashboard') loadDashboard();
    } catch (error) {
      if (error.status !== 401) SB.showToast(error.message, true);
    }
  }

  function printReceipt(order) {
    const itemLines = (order.items || [])
      .map((item) => {
        const details = [];
        if (Number(item.spice_level) > 0) details.push(SB.spiceLabel(item.spice_level));
        if (item.toppings?.length) {
          details.push(item.toppings.map((topping) => topping.topping_name).join(', '));
        }
        if (item.notes) details.push(`Catatan: ${item.notes}`);
        return `<tr>
          <td>${item.quantity}× ${SB.escapeHTML(item.menu_name)}${details.length ? `<br><small>${SB.escapeHTML(details.join(' • '))}</small>` : ''}</td>
          <td style="text-align:right">${SB.rupiah(item.line_total)}</td>
        </tr>`;
      })
      .join('');

    const cashLines =
      order.cash_received !== null && order.cash_received !== undefined
        ? `<tr><td>Tunai diterima</td><td style="text-align:right">${SB.rupiah(order.cash_received)}</td></tr>
           <tr><td>Kembalian</td><td style="text-align:right">${SB.rupiah(order.change_amount || 0)}</td></tr>`
        : '';

    const html = `<!doctype html>
      <html lang="id"><head><meta charset="utf-8"><title>Struk ${SB.escapeHTML(order.order_number)}</title>
      <style>
        body{font-family:Arial,Helvetica,sans-serif;font-size:12px;width:300px;margin:0 auto;padding:16px;color:#111}
        h1{font-size:18px;text-align:center;margin:0 0 2px}
        .center{text-align:center}
        .muted{color:#555}
        hr{border:0;border-top:1px dashed #999;margin:10px 0}
        table{width:100%;border-collapse:collapse}
        td{padding:3px 0;vertical-align:top}
        small{color:#555}
        .total{font-weight:bold;font-size:14px}
        @media print{body{width:auto;padding:0}}
      </style></head><body>
        <h1>SEBLAK BOHAY</h1>
        <div class="center muted">Pedasnya Bikin Nagih!</div>
        <hr>
        <table>
          <tr><td>No. Pesanan</td><td style="text-align:right"><b>${SB.escapeHTML(order.order_number)}</b></td></tr>
          <tr><td>Waktu</td><td style="text-align:right">${SB.formatDateTime(order.created_at)}</td></tr>
          <tr><td>Pelanggan</td><td style="text-align:right">${SB.escapeHTML(order.customer_name)}</td></tr>
          <tr><td>WhatsApp</td><td style="text-align:right">${SB.escapeHTML(order.customer_phone)}</td></tr>
          <tr><td>Ambil</td><td style="text-align:right">${SB.escapeHTML(order.pickup_time)} / Meja ${SB.escapeHTML(order.table_number)}</td></tr>
          <tr><td>Pembayaran</td><td style="text-align:right">${SB.escapeHTML(order.payment_method)}</td></tr>
          <tr><td>Status bayar</td><td style="text-align:right">${SB.PAYMENT_STATUS[order.payment_status] || order.payment_status}</td></tr>
        </table>
        <hr>
        <table>${itemLines}</table>
        <hr>
        <table>
          <tr><td>Subtotal</td><td style="text-align:right">${SB.rupiah(order.subtotal)}</td></tr>
          <tr><td>Biaya kemasan</td><td style="text-align:right">${SB.rupiah(order.packaging_fee)}</td></tr>
          <tr><td>Biaya layanan (2%)</td><td style="text-align:right">${SB.rupiah(order.service_fee)}</td></tr>
          <tr class="total"><td>Total</td><td style="text-align:right">${SB.rupiah(order.total)}</td></tr>
          ${cashLines}
        </table>
        <hr>
        <div class="center muted">Terima kasih! Pesanan diambil di meja ${SB.escapeHTML(order.table_number)} pukul ${SB.escapeHTML(order.pickup_time)}.</div>
      </body></html>`;

    const printWindow = window.open('', '_blank', 'width=420,height=650');
    if (!printWindow) {
      SB.showToast('Popup diblokir browser. Izinkan popup untuk mencetak struk.', true);
      return;
    }
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => printWindow.print(), 300);
  }

  function readOrderForPrint(id) {
    if (currentOrderDetail && Number(currentOrderDetail.id) === Number(id)) {
      printReceipt(currentOrderDetail);
      return;
    }
    const inList = ordersList.find((order) => Number(order.id) === Number(id));
    if (inList) printReceipt(inList);
  }

  /* ================= Kasir ================= */

  function cashierFees() {
    const subtotal = cashierCart.reduce(
      (sum, item) =>
        sum +
        (item.basePrice + item.toppings.reduce((sub, topping) => sub + Number(topping.price), 0)) *
          item.quantity,
      0
    );
    const packaging = cashierCart.length ? 1000 : 0;
    const service = cashierCart.length ? Math.round(subtotal * 0.02) : 0;
    return { subtotal, packaging, service, total: subtotal + packaging + service };
  }

  function cashierItemTotal(item) {
    const toppingTotal = item.toppings.reduce((sum, topping) => sum + Number(topping.price), 0);
    return (item.basePrice + toppingTotal) * item.quantity;
  }

  function persistCashierCart() {
    saveJSON(CASHIER_CART_KEY, cashierCart);
  }

  function renderCashierMenu() {
    const available = cashierMenu.filter((item) => item.available);
    if (!available.length) {
      elements.cashierMenuGrid.innerHTML = '<div class="empty" style="grid-column:1/-1">Tidak ada menu tersedia.</div>';
      return;
    }
    elements.cashierMenuGrid.innerHTML = available
      .map(
        (item) => `<button class="cashier-menu-card" type="button" data-cashier-menu="${SB.escapeHTML(item.id)}">
          <img src="${SB.escapeHTML(item.image)}" alt="${SB.escapeHTML(item.name)}" loading="lazy">
          <span class="cashier-card-body">
            <strong>${SB.escapeHTML(item.name)}</strong>
            <small>${SB.escapeHTML(item.category)}</small>
            <span class="cashier-price">${SB.rupiah(item.price)}</span>
          </span>
        </button>`
      )
      .join('');
  }

  function renderCashierCart() {
    if (!cashierCart.length) {
      elements.cashierCart.innerHTML = '<div class="empty">Belum ada item. Pilih menu di sebelah kiri.</div>';
      elements.cashierSummary.innerHTML = '';
      updateCashierChange();
      return;
    }
    elements.cashierCart.innerHTML = cashierCart
      .map((item, index) => {
        const details = [];
        if (item.spice) details.push(SB.spiceLabel(item.spice));
        if (item.toppings.length) details.push(item.toppings.map((topping) => SB.escapeHTML(topping.name)).join(', '));
        if (item.notes) details.push(`Catatan: ${SB.escapeHTML(item.notes)}`);
        return `<div class="cashier-cart-item">
          <div>
            <h4>${SB.escapeHTML(item.name)}</h4>
            <small>${details.join(' • ') || 'Sesuai menu'}</small>
            <div class="qty-controls">
              <button type="button" aria-label="Kurangi" data-cashier-action="minus" data-index="${index}">−</button>
              <strong>${item.quantity}</strong>
              <button type="button" aria-label="Tambah" data-cashier-action="plus" data-index="${index}">+</button>
              <button class="remove" type="button" data-cashier-action="remove" data-index="${index}">Hapus</button>
            </div>
          </div>
          <strong>${SB.rupiah(cashierItemTotal(item))}</strong>
        </div>`;
      })
      .join('');

    const fees = cashierFees();
    elements.cashierSummary.innerHTML = `
      <div class="sum-row"><span>Subtotal</span><strong>${SB.rupiah(fees.subtotal)}</strong></div>
      <div class="sum-row"><span>Biaya kemasan</span><strong>${SB.rupiah(fees.packaging)}</strong></div>
      <div class="sum-row"><span>Biaya layanan (2%)</span><strong>${SB.rupiah(fees.service)}</strong></div>
      <div class="sum-row total"><span>Total</span><strong>${SB.rupiah(fees.total)}</strong></div>`;
    updateCashierChange();
  }

  function updateCashierChange() {
    const method = elements.cashierPaymentMethod.value;
    const isCash = method === CASH_METHOD;
    elements.cashReceivedField.classList.toggle('hidden', !isCash);
    if (!isCash) {
      elements.cashierCashReceived.value = '';
      elements.cashierChange.textContent = 'Rp0';
      return;
    }
    const total = cashierFees().total;
    const received = Number(elements.cashierCashReceived.value);
    if (!elements.cashierCashReceived.value || !Number.isFinite(received)) {
      elements.cashierChange.textContent = 'Rp0';
    } else if (received < total) {
      elements.cashierChange.textContent = `Kurang ${SB.rupiah(total - received)}`;
    } else {
      elements.cashierChange.textContent = SB.rupiah(received - total);
    }
  }

  async function loadCashierData() {
    try {
      const [data, paymentData] = await Promise.all([
        api('/menu'),
        api('/payment-settings'),
      ]);
      cashierMenu = data.menu || [];
      cashierToppings = (data.toppings || []).filter((topping) => topping.available);
      paymentMethods = paymentData.payment_methods?.length
        ? paymentData.payment_methods
        : [CASH_METHOD];
      const previousMethod = elements.cashierPaymentMethod.value;
      elements.cashierPaymentMethod.innerHTML = paymentMethods
        .map(
          (method) =>
            `<option value="${SB.escapeHTML(method)}">${SB.escapeHTML(method)}</option>`
        )
        .join('');
      if (paymentMethods.includes(previousMethod)) {
        elements.cashierPaymentMethod.value = previousMethod;
      }
      if (!elements.cashierPickupTime.value) {
        elements.cashierPickupTime.value = SB.nextPickupTime(15);
      }
      renderCashierMenu();
      renderCashierCart();
      updateCashierChange();
    } catch (error) {
      if (error.status !== 401) SB.showToast(error.message, true);
    }
  }

  function openCashierProductModal(menuId) {
    const product = cashierMenu.find((item) => item.id === menuId);
    if (!product || !product.available) {
      SB.showToast('Menu sedang tidak tersedia.', true);
      return;
    }
    currentCashierProduct = product;
    const isFood = product.category === 'Seblak';
    const spiceOptions = [0, 1, 2, 3, 4, 5]
      .map(
        (level) => `<label class="spice-option">
          <input type="radio" name="cashierSpice" value="${level}" ${level === 2 ? 'checked' : ''}>
          <span>${level === 0 ? 'Tidak pedas' : `Level ${level}`}</span>
        </label>`
      )
      .join('');
    const toppingOptions = cashierToppings
      .map(
        (topping) => `<label class="topping-option">
          <span><input type="checkbox" class="cashier-topping-check" value="${SB.escapeHTML(topping.id)}"> ${SB.escapeHTML(topping.name)}</span>
          <b>+${SB.rupiah(topping.price)}</b>
        </label>`
      )
      .join('');

    setModal(
      product.name,
      `<div class="modal-product">
        <img src="${SB.escapeHTML(product.image)}" alt="${SB.escapeHTML(product.name)}">
        <div>
          <div class="menu-tag">${SB.escapeHTML(product.category)}</div>
          <h3 style="margin:5px 0">${SB.escapeHTML(product.name)}</h3>
          <strong style="font-size:1.2rem;color:var(--red)">${SB.rupiah(product.price)}</strong>
          <p>${SB.escapeHTML(product.description)}</p>
        </div>
      </div>
      <form id="cashierProductForm" novalidate>
        ${
          isFood
            ? `<div class="field">
                <span class="field-label">Level pedas</span>
                <div class="spice-options">${spiceOptions}</div>
              </div>
              <div class="field">
                <span class="field-label">Topping tambahan (opsional)</span>
                <div class="topping-grid">${toppingOptions}</div>
              </div>`
            : `<p class="field-hint" style="margin-bottom:12px">Level pedas dan topping tidak berlaku untuk minuman.</p>
               <input type="hidden" name="cashierSpice" value="0">`
        }
        <div class="field">
          <label for="cashierQuantity">Jumlah porsi (1–20)</label>
          <input id="cashierQuantity" type="number" min="1" max="20" value="1" required inputmode="numeric">
        </div>
        <div class="field">
          <label for="cashierNotes">Catatan pesanan</label>
          <textarea id="cashierNotes" maxlength="180" placeholder="Contoh: kuah dipisah"></textarea>
        </div>
        <div class="summary">
          <div class="sum-row"><span>Harga dasar</span><strong>${SB.rupiah(product.price)}</strong></div>
          <div class="sum-row"><span>Topping tambahan</span><strong id="cashierToppingPrice">Rp0</strong></div>
          <div class="sum-row"><span>Jumlah</span><strong id="cashierModalQty">1 porsi</strong></div>
          <div class="sum-row total"><span>Estimasi total</span><strong id="cashierModalTotal">${SB.rupiah(product.price)}</strong></div>
        </div>
        <button class="btn btn-red wide" id="cashierAddBtn" type="submit">Tambah ke Pesanan • ${SB.rupiah(product.price)}</button>
      </form>`
    );

    const form = document.getElementById('cashierProductForm');
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      addToCashierCart(product);
    });
    form.addEventListener('change', updateCashierModalPrice);
    form.addEventListener('input', updateCashierModalPrice);
    updateCashierModalPrice();
  }

  function getCashierSelectedToppings() {
    return [...document.querySelectorAll('.cashier-topping-check:checked')]
      .map((checkbox) => cashierToppings.find((topping) => topping.id === checkbox.value))
      .filter(Boolean);
  }

  function updateCashierModalPrice() {
    const product = currentCashierProduct;
    if (!product) return;
    const quantity = Number(document.getElementById('cashierQuantity')?.value);
    const validQty = Number.isInteger(quantity) && quantity >= 1 ? quantity : 0;
    const selected = product.category === 'Seblak' ? getCashierSelectedToppings() : [];
    const toppingTotal = selected.reduce((sum, topping) => sum + Number(topping.price), 0);
    const total = (Number(product.price) + toppingTotal) * validQty;
    const toppingEl = document.getElementById('cashierToppingPrice');
    const qtyEl = document.getElementById('cashierModalQty');
    const totalEl = document.getElementById('cashierModalTotal');
    const button = document.getElementById('cashierAddBtn');
    if (toppingEl) toppingEl.textContent = SB.rupiah(toppingTotal);
    if (qtyEl) qtyEl.textContent = `${validQty || '-'} porsi`;
    if (totalEl) totalEl.textContent = SB.rupiah(total);
    if (button) button.textContent = `Tambah ke Pesanan • ${SB.rupiah(total)}`;
  }

  function addToCashierCart(product) {
    const quantity = Number(document.getElementById('cashierQuantity').value);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      SB.showToast('Jumlah porsi harus bilangan bulat 1 sampai 20.', true);
      return;
    }
    const spiceEl = document.querySelector('#cashierProductForm input[name="cashierSpice"]:checked');
    const spice = product.category === 'Seblak' && spiceEl ? Number(spiceEl.value) : 0;
    const selectedToppings = product.category === 'Seblak' ? getCashierSelectedToppings() : [];
    const notes = document.getElementById('cashierNotes').value.trim();
    const toppingIds = selectedToppings.map((topping) => topping.id).sort();
    const key = [product.id, spice, toppingIds.join(','), notes].join('|');
    const existing = cashierCart.find((item) => item.key === key);
    if (existing) {
      if (existing.quantity + quantity > 99) {
        SB.showToast('Jumlah maksimum item ini adalah 99 porsi.', true);
        return;
      }
      existing.quantity += quantity;
    } else {
      cashierCart.push({
        key,
        menuId: product.id,
        name: product.name,
        basePrice: Number(product.price),
        quantity,
        spice,
        toppings: selectedToppings.map((topping) => ({ ...topping })),
        notes,
      });
    }
    persistCashierCart();
    renderCashierCart();
    closeModal();
    SB.showToast(`${product.name} ditambahkan ke pesanan kasir.`);
  }

  async function submitCashierOrder(event) {
    event.preventDefault();
    if (cashierSubmitting) return;
    elements.cashierNotice.classList.remove('show', 'error');

    const showError = (message) => {
      elements.cashierNotice.textContent = message;
      elements.cashierNotice.classList.add('error', 'show');
      SB.showToast(message, true);
    };

    if (!cashierCart.length) {
      showError('Pesanan kasir masih kosong. Pilih menu terlebih dahulu.');
      return;
    }
    const name = elements.cashierName.value.trim();
    const phoneCheck = SB.validatePhone(elements.cashierPhone.value);
    const pickupTime = elements.cashierPickupTime.value.trim();
    const tableRaw = elements.cashierTableNumber.value.trim();
    const tableNumber = Number(tableRaw);
    const paymentMethod = elements.cashierPaymentMethod.value;
    const fees = cashierFees();

    if (name.length < 2) {
      showError('Nama pelanggan minimal 2 karakter.');
      return;
    }
    if (!phoneCheck.ok) {
      showError(phoneCheck.error);
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(pickupTime)) {
      showError('Jam pengambilan tidak valid.');
      return;
    }
    if (!/^[0-9]{1,3}$/.test(tableRaw) || tableNumber < 1 || tableNumber > 99) {
      showError('Nomor meja harus angka 1 sampai 99.');
      return;
    }

    let cashReceived = null;
    if (paymentMethod === CASH_METHOD) {
      const rawCash = elements.cashierCashReceived.value.trim();
      const cashNumber = Number(rawCash);
      if (!rawCash || !Number.isInteger(cashNumber) || cashNumber < fees.total) {
        showError('Uang tunai yang diterima harus bilangan bulat dan tidak kurang dari total.');
        return;
      }
      cashReceived = cashNumber;
    }

    const payload = {
      customer_name: name,
      customer_phone: phoneCheck.digits,
      pickup_time: pickupTime,
      table_number: String(tableNumber),
      payment_method: paymentMethod,
      payment_status: 'paid',
      cash_received: cashReceived,
      items: cashierCart.map((item) => ({
        menu_id: item.menuId,
        quantity: item.quantity,
        spice_level: item.spice,
        topping_ids: item.toppings.map((topping) => topping.id),
        notes: item.notes,
      })),
    };

    cashierSubmitting = true;
    elements.cashierSubmit.disabled = true;
    elements.cashierSubmit.textContent = 'Menyimpan...';
    try {
      const data = await api('/orders', { method: 'POST', body: payload });
      const order = data.order;
      cashierCart = [];
      persistCashierCart();
      renderCashierCart();
      elements.cashierForm.reset();
      elements.cashierPaymentMethod.value = paymentMethods.includes(CASH_METHOD)
        ? CASH_METHOD
        : paymentMethods[0] || CASH_METHOD;
      elements.cashierPickupTime.value = SB.nextPickupTime(15);
      elements.cashierCashReceived.value = '';
      updateCashierChange();
      elements.cashierNotice.textContent = `Pesanan ${order.order_number} berhasil disimpan.`;
      elements.cashierNotice.classList.remove('error');
      elements.cashierNotice.classList.add('show');
      SB.showToast(`Pesanan kasir ${order.order_number} berhasil dibuat.`);
      currentOrderDetail = order;
      setModal(
        `Struk ${order.order_number}`,
        `${buildOrderDetailHtml(order)}
         <div class="detail-actions">
           <button class="btn btn-red btn-small" type="button" data-print-receipt="${order.id}">Cetak Struk</button>
           <button class="btn btn-ghost btn-small" type="button" id="closeReceiptBtn">Tutup</button>
         </div>`
      );
      const closeBtn = document.getElementById('closeReceiptBtn');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
    } catch (error) {
      if (error.status !== 401) showError(error.message);
    } finally {
      cashierSubmitting = false;
      elements.cashierSubmit.disabled = false;
      elements.cashierSubmit.textContent = 'Simpan Pesanan & Cetak Struk';
    }
  }

  /* ================= Ketersediaan menu ================= */

  async function loadAdminMenu() {
    try {
      const data = await api('/menu');
      const menu = data.menu || [];
      if (!menu.length) {
        elements.adminMenuList.innerHTML = '<div class="empty">Belum ada menu.</div>';
        return;
      }
      elements.adminMenuList.innerHTML = menu
        .map(
          (item) => `<div class="menu-admin-row">
            <div class="menu-admin-info">
              <img src="${SB.escapeHTML(item.image)}" alt="${SB.escapeHTML(item.name)}">
              <div>
                <h4>${SB.escapeHTML(item.name)} <span class="menu-tag">${SB.escapeHTML(item.category)}</span></h4>
                <small>${SB.escapeHTML(item.description)}</small><br>
                <small><b>${SB.rupiah(item.price)}</b> • kode ${SB.escapeHTML(item.code)}</small>
              </div>
            </div>
            <label class="availability-toggle">
              <input type="checkbox" data-menu-toggle="${SB.escapeHTML(item.id)}" ${item.available ? 'checked' : ''}>
              <span>${item.available ? 'Tersedia' : 'Nonaktif'}</span>
            </label>
          </div>`
        )
        .join('');
    } catch (error) {
      if (error.status !== 401) SB.showToast(error.message, true);
    }
  }

  async function toggleMenuAvailability(checkbox) {
    const id = checkbox.dataset.menuToggle;
    const available = checkbox.checked;
    checkbox.disabled = true;
    try {
      await api(`/menu/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { available },
      });
      const label = checkbox.closest('.availability-toggle')?.querySelector('span');
      if (label) label.textContent = available ? 'Tersedia' : 'Nonaktif';
      SB.showToast(`Menu berhasil ${available ? 'diaktifkan' : 'dinonaktifkan'}.`);
    } catch (error) {
      checkbox.checked = !available;
      if (error.status !== 401) SB.showToast(error.message, true);
    } finally {
      checkbox.disabled = false;
    }
  }

  /* ================= Pengaturan pembayaran ================= */

  function showPaymentNotice(message, isError = false) {
    elements.paymentNotice.textContent = message || '';
    elements.paymentNotice.classList.toggle('error', Boolean(isError));
    elements.paymentNotice.classList.toggle('show', Boolean(message));
  }

  function renderPaymentPreview() {
    const image = pendingQrisImage !== undefined ? pendingQrisImage : paymentSettings.qris_image;
    if (!image) {
      const message =
        pendingQrisImage === null && paymentSettings.qris_image
          ? 'Gambar QRIS akan dihapus setelah pengaturan disimpan.'
          : 'Belum ada gambar QRIS yang diunggah.';
      elements.paymentQrisPreview.innerHTML = `<div class="empty">${message}</div>`;
      return;
    }
    const isNew = pendingQrisImage !== undefined && pendingQrisImage !== null;
    elements.paymentQrisPreview.innerHTML = `<div class="qris-preview-meta">
      <img src="${SB.escapeHTML(image)}" alt="Pratinjau gambar QRIS">
      <small>${isNew ? 'Pratinjau gambar baru (belum disimpan)' : 'Gambar QRIS tersimpan'}</small>
    </div>`;
  }

  function renderPaymentAvailability() {
    const bankAccount = elements.paymentBankAccount.value.trim();
    const qrisReady =
      pendingQrisImage !== undefined
        ? Boolean(pendingQrisImage)
        : Boolean(paymentSettings.qris_image);
    const items = [
      { label: 'Bayar di kasir (tunai)', ready: true },
      { label: 'QRIS', ready: qrisReady },
      { label: 'Transfer bank', ready: Boolean(bankAccount) },
    ];
    elements.paymentAvailability.innerHTML = items
      .map(
        (item) => `<span class="availability-pill ${item.ready ? 'is-ready' : ''}">
          ${item.ready ? '✓' : '✕'} ${item.label}: ${item.ready ? 'Tersedia' : 'Belum tersedia'}
        </span>`
      )
      .join('');
  }

  function applyPaymentSettings(data) {
    paymentSettings = data.settings || paymentSettings;
    paymentMethods = data.payment_methods?.length
      ? data.payment_methods
      : [CASH_METHOD];
    elements.paymentBankAccount.value = paymentSettings.bank_account_number || '';
    elements.paymentBankName.value = paymentSettings.bank_name || '';
    elements.paymentBankAccountName.value = paymentSettings.bank_account_name || '';
    pendingQrisImage = undefined;
    renderPaymentPreview();
    renderPaymentAvailability();
  }

  async function loadPaymentSettings() {
    try {
      const data = await api('/payment-settings');
      applyPaymentSettings(data);
      elements.paymentQrisFile.value = '';
      showPaymentNotice('');
    } catch (error) {
      if (error.status !== 401) SB.showToast(error.message, true);
    }
  }

  function handleQrisFileChange() {
    const file = elements.paymentQrisFile.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      SB.showToast('Gambar QRIS harus berformat PNG, JPG, atau WEBP.', true);
      elements.paymentQrisFile.value = '';
      return;
    }
    if (file.size > MAX_QRIS_BYTES) {
      SB.showToast('Ukuran gambar QRIS maksimal 2 MB.', true);
      elements.paymentQrisFile.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      pendingQrisImage = String(reader.result || '');
      elements.paymentQrisFile.value = '';
      renderPaymentPreview();
      renderPaymentAvailability();
      showPaymentNotice('Gambar QRIS dipilih. Klik Simpan Pengaturan untuk menyimpan.');
    };
    reader.onerror = () => {
      elements.paymentQrisFile.value = '';
      SB.showToast('Gagal membaca file gambar QRIS.', true);
    };
    reader.readAsDataURL(file);
  }

  function handleRemoveQris() {
    pendingQrisImage = null;
    elements.paymentQrisFile.value = '';
    renderPaymentPreview();
    renderPaymentAvailability();
    showPaymentNotice('Gambar QRIS akan dihapus setelah pengaturan disimpan.');
  }

  async function handlePaymentSubmit(event) {
    event.preventDefault();
    const payload = {
      bank_account_number: elements.paymentBankAccount.value.trim(),
      bank_name: elements.paymentBankName.value.trim(),
      bank_account_name: elements.paymentBankAccountName.value.trim(),
    };
    if (pendingQrisImage !== undefined) payload.qris_image = pendingQrisImage;

    elements.paymentSave.disabled = true;
    elements.paymentSave.textContent = 'Menyimpan...';
    try {
      const data = await api('/payment-settings', { method: 'PUT', body: payload });
      applyPaymentSettings(data);
      elements.paymentQrisFile.value = '';
      showPaymentNotice('Pengaturan pembayaran berhasil disimpan.');
      SB.showToast('Pengaturan pembayaran berhasil disimpan.');
    } catch (error) {
      if (error.status !== 401) {
        showPaymentNotice(error.message, true);
        SB.showToast(error.message, true);
      }
    } finally {
      elements.paymentSave.disabled = false;
      elements.paymentSave.textContent = 'Simpan Pengaturan';
    }
  }

  function bindEvents() {
    elements.loginForm.addEventListener('submit', handleLogin);
    elements.logoutBtn.addEventListener('click', () => logout());
    elements.adminMenuToggle?.addEventListener('click', toggleAdminNav);
    elements.adminSidebarBackdrop?.addEventListener('click', closeAdminNav);

    elements.navButtons.forEach((button) => {
      button.addEventListener('click', () => showTab(button.dataset.tab));
    });

    elements.refreshDashboard.addEventListener('click', loadDashboard);
    elements.refreshOrders.addEventListener('click', loadOrders);
    elements.refreshMenu.addEventListener('click', loadAdminMenu);
    elements.refreshPaymentSettings.addEventListener('click', loadPaymentSettings);
    elements.paymentForm.addEventListener('submit', handlePaymentSubmit);
    elements.paymentQrisFile.addEventListener('change', handleQrisFileChange);
    elements.paymentRemoveQris.addEventListener('click', handleRemoveQris);
    elements.paymentBankAccount.addEventListener('input', renderPaymentAvailability);

    elements.orderSearch.addEventListener('input', () => {
      clearTimeout(orderSearchTimer);
      orderSearchTimer = setTimeout(loadOrders, 350);
    });
    elements.orderStatusFilter.addEventListener('change', loadOrders);

    elements.dashboardRecent.addEventListener('click', (event) => {
      const button = event.target.closest('[data-order-detail]');
      if (button) openOrderDetail(button.dataset.orderDetail);
    });
    elements.ordersTable.addEventListener('click', (event) => {
      const button = event.target.closest('[data-order-detail]');
      if (button) openOrderDetail(button.dataset.orderDetail);
    });

    elements.adminModalBody.addEventListener('click', (event) => {
      const statusButton = event.target.closest('[data-status-action]');
      if (statusButton && currentOrderDetail) {
        updateOrderStatus(currentOrderDetail.id, statusButton.dataset.statusAction);
        return;
      }
      const paymentButton = event.target.closest('[data-payment-action]');
      if (paymentButton && currentOrderDetail) {
        updatePaymentStatus(currentOrderDetail.id, paymentButton.dataset.paymentAction);
        return;
      }
      const printButton = event.target.closest('[data-print-receipt]');
      if (printButton) readOrderForPrint(printButton.dataset.printReceipt);
    });

    elements.closeAdminModal.addEventListener('click', closeModal);
    elements.adminModal.addEventListener('click', (event) => {
      if (event.target === elements.adminModal) closeModal();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (elements.adminModal.classList.contains('open')) closeModal();
      closeAdminNav();
    });

    elements.cashierMenuGrid.addEventListener('click', (event) => {
      const button = event.target.closest('[data-cashier-menu]');
      if (button) openCashierProductModal(button.dataset.cashierMenu);
    });
    elements.cashierCart.addEventListener('click', (event) => {
      const button = event.target.closest('[data-cashier-action]');
      if (!button) return;
      const index = Number(button.dataset.index);
      const item = cashierCart[index];
      if (!item) return;
      if (button.dataset.cashierAction === 'plus') {
        if (item.quantity >= 99) {
          SB.showToast('Jumlah maksimum item ini adalah 99 porsi.', true);
          return;
        }
        item.quantity += 1;
      }
      if (button.dataset.cashierAction === 'minus') {
        item.quantity -= 1;
        if (item.quantity <= 0) cashierCart.splice(index, 1);
      }
      if (button.dataset.cashierAction === 'remove') cashierCart.splice(index, 1);
      persistCashierCart();
      renderCashierCart();
    });
    elements.clearCashierCart.addEventListener('click', () => {
      if (!cashierCart.length) return;
      cashierCart = [];
      persistCashierCart();
      renderCashierCart();
      SB.showToast('Pesanan kasir dikosongkan.');
    });
    elements.cashierPaymentMethod.addEventListener('change', updateCashierChange);
    elements.cashierCashReceived.addEventListener('input', updateCashierChange);
    elements.cashierForm.addEventListener('submit', submitCashierOrder);

    elements.adminMenuList.addEventListener('change', (event) => {
      const checkbox = event.target.closest('[data-menu-toggle]');
      if (checkbox) toggleMenuAvailability(checkbox);
    });
  }

  async function boot() {
    bindEvents();
    if (token) {
      try {
        const data = await SB.request('/admin/me', { token });
        admin = data.admin;
        showAdminView();
        showTab('dashboard');
        return;
      } catch (error) {
        token = '';
        localStorage.removeItem(TOKEN_KEY);
      }
    }
    showLoginView();
  }

  boot();
})();

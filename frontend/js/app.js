(function () {
  const STORAGE = {
    cart: 'bohay_cart_v3',
    favorites: 'bohay_favorites_v3',
    orders: 'bohay_orders_v3',
  };

  let menu = [];
  let toppings = [];
  let cart = loadJSON(STORAGE.cart, []);
  let favorites = loadJSON(STORAGE.favorites, []);
  let orderNumbers = loadJSON(STORAGE.orders, []);
  const ordersCache = new Map();
  let activeCategory = 'Semua';
  let paymentMethods = [];
  let paymentDetails = {
    bank_name: '',
    bank_account_number: '',
    bank_account_name: '',
    qris_image: null,
  };
  let currentProduct = null;
  let checkoutSubmitting = false;

  const elements = {
    menuGrid: document.getElementById('menuGrid'),
    filters: document.getElementById('filters'),
    cartCount: document.getElementById('cartCount'),
    cartList: document.getElementById('cartList'),
    cartSummary: document.getElementById('cartSummary'),
    checkoutForm: document.getElementById('checkoutForm'),
    checkoutNotice: document.getElementById('checkoutNotice'),
    checkoutSubmit: document.getElementById('checkoutSubmit'),
    customerName: document.getElementById('customerName'),
    customerPhone: document.getElementById('customerPhone'),
    pickupTime: document.getElementById('pickupTime'),
    tableNumber: document.getElementById('tableNumber'),
    paymentMethod: document.getElementById('paymentMethod'),
    paymentInfo: document.getElementById('paymentInfo'),
    trackForm: document.getElementById('trackForm'),
    trackNumber: document.getElementById('trackNumber'),
    trackResult: document.getElementById('trackResult'),
    recentOrders: document.getElementById('recentOrders'),
    historyList: document.getElementById('historyList'),
    favorites: document.getElementById('favorites'),
    totalOrders: document.getElementById('totalOrders'),
    totalSpent: document.getElementById('totalSpent'),
    productModal: document.getElementById('productModal'),
    modalTitle: document.getElementById('modalTitle'),
    modalBody: document.getElementById('modalBody'),
    closeProductModal: document.getElementById('closeProductModal'),
    navToggle: document.getElementById('navToggle'),
    navBackdrop: document.getElementById('navBackdrop'),
    mainNav: document.getElementById('mainNav'),
    mobilePin: document.getElementById('mobilePin'),
    mobileCartCount: document.getElementById('mobileCartCount'),
    mobileGoCheckout: document.getElementById('mobileGoCheckout'),
    mobileBackToCart: document.getElementById('mobileBackToCart'),
    keranjang: document.getElementById('keranjang'),
    mobileNavButtons: [...document.querySelectorAll('[data-mobile-view]')],
  };

  const MOBILE_QUERY = window.matchMedia('(max-width: 720px)');
  const VIEW_BY_ID = {
    menu: 'home',
    keranjang: 'cart',
    lacak: 'orders',
    akun: 'profile',
  };

  function isMobile() {
    return MOBILE_QUERY.matches;
  }

  function setMobileView(view) {
    if (!['home', 'cart', 'orders', 'profile'].includes(view)) return;
    document.body.dataset.view = view;
    elements.mobileNavButtons.forEach((button) => {
      button.classList.toggle('active', button.dataset.mobileView === view);
    });
    if (elements.keranjang) elements.keranjang.classList.remove('show-checkout');
    const viewHash = {
      home: '',
      cart: '#keranjang',
      orders: '#lacak',
      profile: '#akun',
    }[view];
    if (viewHash) {
      if (window.location.hash !== viewHash) {
        history.replaceState(null, '', viewHash);
      }
    } else if (window.location.hash) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  function closeNav() {
    document.body.classList.remove('nav-open');
    if (elements.navToggle) elements.navToggle.setAttribute('aria-expanded', 'false');
  }

  function toggleNav() {
    const open = !document.body.classList.contains('nav-open');
    document.body.classList.toggle('nav-open', open);
    if (elements.navToggle) elements.navToggle.setAttribute('aria-expanded', String(open));
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (error) {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      // localStorage bisa diblokir; aplikasi tetap berjalan tanpa persistensi.
    }
  }

  function persistCart() {
    saveJSON(STORAGE.cart, cart);
  }

  function persistFavorites() {
    saveJSON(STORAGE.favorites, favorites);
  }

  function persistOrderNumbers() {
    saveJSON(STORAGE.orders, orderNumbers);
  }

  function scrollToSection(id) {
    if (isMobile() && VIEW_BY_ID[id]) {
      setMobileView(VIEW_BY_ID[id]);
      if (id === 'keranjang') elements.keranjang?.classList.remove('show-checkout');
    }
    const target = document.getElementById(id);
    if (!target) return;
    if (isMobile()) {
      const top = target.getBoundingClientRect().top + window.scrollY - 68;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    } else {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function showNotice(message, isError = false) {
    elements.checkoutNotice.innerHTML = message;
    elements.checkoutNotice.classList.toggle('error', isError);
    elements.checkoutNotice.classList.add('show');
  }

  function hideNotice() {
    elements.checkoutNotice.classList.remove('show', 'error');
    elements.checkoutNotice.innerHTML = '';
  }

  function showEmptyMessage(container, message) {
    container.innerHTML = `<div class="empty">${message}</div>`;
  }

  function hydrateState() {
    const menuById = new Map(menu.map((item) => [item.id, item]));
    const toppingById = new Map(toppings.map((topping) => [topping.id, topping]));

    cart = cart
      .map((item) => {
        const currentMenu = menuById.get(item.menuId);
        if (!currentMenu || !currentMenu.available) return null;
        const currentToppings = (item.toppings || [])
          .map((topping) => toppingById.get(topping.id))
          .filter(Boolean)
          .map((topping) => ({ ...topping }));
        const quantity = Number(item.quantity);
        return {
          ...item,
          name: currentMenu.name,
          category: currentMenu.category,
          image: currentMenu.image,
          basePrice: currentMenu.price,
          quantity: Number.isInteger(quantity) ? Math.min(99, Math.max(1, quantity)) : 1,
          toppings: currentToppings,
        };
      })
      .filter(Boolean);

    favorites = favorites.filter((id) => menuById.has(id) && menuById.get(id).available);
    persistCart();
    persistFavorites();
  }

  function updatePaymentInfo() {
    if (!elements.paymentInfo) return;
    const method = elements.paymentMethod.value;
    let html = '';
    if (method === 'Transfer bank' && paymentDetails.bank_account_number) {
      const bankLine = paymentDetails.bank_name
        ? `<p>Bank: <strong>${SB.escapeHTML(paymentDetails.bank_name)}</strong></p>`
        : '';
      const ownerLine = paymentDetails.bank_account_name
        ? `<p>Atas nama: <strong>${SB.escapeHTML(paymentDetails.bank_account_name)}</strong></p>`
        : '';
      html = `<h5>Transfer Bank</h5>
        ${bankLine}
        <p>Nomor rekening: <strong>${SB.escapeHTML(paymentDetails.bank_account_number)}</strong></p>
        ${ownerLine}
        <p>Lakukan transfer sesuai total pesanan, lalu tunjukkan bukti transfer kepada kasir/admin.</p>`;
    } else if (method === 'QRIS' && paymentDetails.qris_image) {
      html = `<h5>Scan QRIS</h5>
        <img src="${SB.escapeHTML(paymentDetails.qris_image)}" alt="Gambar barcode QRIS Seblak Bohay">
        <p>Scan barcode QRIS di atas sesuai total pesanan, lalu tunjukkan bukti pembayaran kepada kasir/admin.</p>`;
    } else if (method === 'Bayar di kasir (tunai)') {
      html = `<p>Pembayaran dilakukan langsung di kasir saat mengambil pesanan.</p>`;
    }
    elements.paymentInfo.innerHTML = html;
    elements.paymentInfo.hidden = !html;
  }

  function populatePaymentMethods(methods, details) {
    if (Array.isArray(methods) && methods.length) paymentMethods = methods;
    if (details && typeof details === 'object') {
      paymentDetails = {
        bank_name: details.bank_name || '',
        bank_account_number: details.bank_account_number || '',
        bank_account_name: details.bank_account_name || '',
        qris_image: details.qris_image || null,
      };
    }
    const list = paymentMethods.length ? paymentMethods : ['Bayar di kasir (tunai)'];
    const previous = elements.paymentMethod.value;
    elements.paymentMethod.innerHTML = list
      .map((method) => `<option value="${SB.escapeHTML(method)}">${SB.escapeHTML(method)}</option>`)
      .join('');
    if (list.includes(previous)) elements.paymentMethod.value = previous;
    updatePaymentInfo();
  }

  async function loadMenu() {
    try {
      const data = await SB.request('/menu');
      menu = data.menu || [];
      toppings = data.toppings || [];
      populatePaymentMethods(data.payment_methods, data.payment_info);
      hydrateState();
      renderMenu();
      renderCart();
      renderDashboard();
      await loadLocalOrders();
    } catch (error) {
      showEmptyMessage(
        elements.menuGrid,
        `Gagal memuat menu: ${SB.escapeHTML(error.message)}`
      );
      SB.showToast(error.message, true);
    }
  }

  async function fetchOrder(number) {
    const data = await SB.request(`/orders/${encodeURIComponent(number)}`);
    ordersCache.set(data.order.order_number, data.order);
    return data.order;
  }

  async function loadLocalOrders() {
    const numbers = [...new Set(orderNumbers)].slice(0, 20);
    const missing = [];
    await Promise.all(
      numbers.map(async (number) => {
        if (ordersCache.has(number)) return;
        try {
          await fetchOrder(number);
        } catch (error) {
          if (error.status === 404) missing.push(number);
        }
      })
    );
    if (missing.length) {
      orderNumbers = orderNumbers.filter((number) => !missing.includes(number));
      persistOrderNumbers();
    }
    renderRecentOrders();
    renderDashboard();
  }

  function toggleFavorite(id) {
    const product = menu.find((item) => item.id === id);
    if (!product) return;
    if (favorites.includes(id)) {
      favorites = favorites.filter((favoriteId) => favoriteId !== id);
    } else {
      favorites = [id, ...favorites.filter((favoriteId) => favoriteId !== id)].slice(0, 5);
    }
    persistFavorites();
    renderMenu();
    renderDashboard();
    SB.showToast(
      favorites.includes(id)
        ? `${product.name} ditambahkan ke favorit.`
        : `${product.name} dihapus dari favorit.`
    );
  }

  function renderMenu() {
    const list = menu.filter(
      (item) => activeCategory === 'Semua' || item.category === activeCategory
    );
    if (!list.length) {
      showEmptyMessage(elements.menuGrid, 'Belum ada menu pada kategori ini.');
      return;
    }
    elements.menuGrid.innerHTML = list
      .map((item) => {
        const isFavorite = favorites.includes(item.id);
        return `<article class="menu-card">
          <img src="${SB.escapeHTML(item.image)}" alt="${SB.escapeHTML(item.name)}" loading="lazy">
          <button class="menu-fav ${isFavorite ? 'active' : ''}" type="button" data-toggle-favorite="${SB.escapeHTML(item.id)}" aria-label="${isFavorite ? 'Hapus dari favorit' : 'Tambah ke favorit'}" aria-pressed="${isFavorite}">${isFavorite ? '♥' : '♡'}</button>
          <div class="menu-content">
            <span class="menu-tag">${SB.escapeHTML(item.category)}</span>
            <h3>${SB.escapeHTML(item.name)}</h3>
            <p>${SB.escapeHTML(item.description)}</p>
            <div class="menu-bottom">
              <span class="price">${SB.rupiah(item.price)}</span>
              <button class="add-btn" type="button" data-open-product="${SB.escapeHTML(item.id)}" aria-label="Pilih ${SB.escapeHTML(item.name)}">Pilih</button>
            </div>
          </div>
        </article>`;
      })
      .join('');
  }

  function openProduct(id) {
    const product = menu.find((item) => item.id === id);
    if (!product) {
      SB.showToast('Menu tidak ditemukan.', true);
      return;
    }
    currentProduct = product;
    const isFood = product.category === 'Seblak';

    const spiceOptions = [0, 1, 2, 3, 4, 5]
      .map(
        (level) => `<label class="spice-option">
          <input type="radio" name="spice" value="${level}" ${level === 2 ? 'checked' : ''}>
          <span>${level === 0 ? 'Tidak pedas' : `Level ${level}`}</span>
        </label>`
      )
      .join('');

    const toppingOptions = toppings
      .map(
        (topping) => `<label class="topping-option">
          <span><input type="checkbox" class="topping-check" value="${SB.escapeHTML(topping.id)}"> ${SB.escapeHTML(topping.name)}</span>
          <b>+${SB.rupiah(topping.price)}</b>
        </label>`
      )
      .join('');

    elements.modalTitle.textContent = product.name;
    elements.modalBody.innerHTML = `
      <div class="modal-product">
        <img src="${SB.escapeHTML(product.image)}" alt="${SB.escapeHTML(product.name)}">
        <div>
          <div class="menu-tag">${SB.escapeHTML(product.category)}</div>
          <h3 style="margin:5px 0">${SB.escapeHTML(product.name)}</h3>
          <strong style="font-size:1.2rem;color:var(--red)">${SB.rupiah(product.price)}</strong>
          <p>${SB.escapeHTML(product.description)}</p>
        </div>
      </div>
      <form id="productForm" novalidate>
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
               <input type="hidden" name="spice" value="0">`
        }
        <div class="field qty-field">
          <label for="quantity">Jumlah porsi (1–20)</label>
          <input id="quantity" type="number" min="1" max="20" value="1" required inputmode="numeric">
        </div>
        <div class="field">
          <label for="notes">Catatan pesanan</label>
          <textarea id="notes" maxlength="180" placeholder="Contoh: kuah dipisah, jangan terlalu asin"></textarea>
        </div>
        <div class="summary">
          <div class="sum-row"><span>Harga dasar</span><strong>${SB.rupiah(product.price)}</strong></div>
          <div class="sum-row"><span>Topping tambahan</span><strong id="toppingPrice">Rp0</strong></div>
          <div class="sum-row"><span>Jumlah</span><strong id="modalQty">1 porsi</strong></div>
          <div class="sum-row total"><span>Estimasi total</span><strong id="modalTotal">${SB.rupiah(product.price)}</strong></div>
        </div>
        <div class="modal-submit-bar">
          <div class="mobile-qty-stepper" aria-label="Atur jumlah porsi">
            <button type="button" data-qty-step="-1" aria-label="Kurangi jumlah">−</button>
            <strong id="mobileQtyValue">1</strong>
            <button type="button" data-qty-step="1" aria-label="Tambah jumlah">+</button>
          </div>
          <button class="btn btn-red wide" id="addToCartBtn" data-price="${SB.rupiah(product.price)}" type="submit">Tambah ke Keranjang • ${SB.rupiah(product.price)}</button>
        </div>
      </form>`;

    const form = document.getElementById('productForm');
    form.addEventListener('submit', addToCart);
    form.addEventListener('change', updateModalPrice);
    form.addEventListener('input', updateModalPrice);
    form.querySelector('.mobile-qty-stepper')?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-qty-step]');
      if (!button) return;
      const quantityInput = document.getElementById('quantity');
      const next = Math.min(20, Math.max(1, (Number(quantityInput.value) || 1) + Number(button.dataset.qtyStep)));
      quantityInput.value = String(next);
      updateModalPrice();
    });
    updateModalPrice();
    elements.productModal.classList.add('open');
  }

  function getSelectedToppings() {
    return [...document.querySelectorAll('.topping-check:checked')].map((checkbox) =>
      toppings.find((topping) => topping.id === checkbox.value)
    ).filter(Boolean);
  }

  function updateModalPrice() {
    if (!currentProduct) return;
    const quantityRaw = document.getElementById('quantity')?.value;
    const quantity = Number(quantityRaw);
    const validQuantity = Number.isInteger(quantity) && quantity >= 1 ? quantity : 0;
    const selectedToppings = getSelectedToppings();
    const toppingTotal = selectedToppings.reduce((sum, topping) => sum + topping.price, 0);
    const total = (currentProduct.price + toppingTotal) * validQuantity;
    const toppingEl = document.getElementById('toppingPrice');
    const qtyEl = document.getElementById('modalQty');
    const totalEl = document.getElementById('modalTotal');
    const mobileQtyEl = document.getElementById('mobileQtyValue');
    const button = document.getElementById('addToCartBtn');
    if (toppingEl) toppingEl.textContent = SB.rupiah(toppingTotal);
    if (qtyEl) qtyEl.textContent = `${validQuantity || '-'} porsi`;
    if (totalEl) totalEl.textContent = SB.rupiah(total);
    if (mobileQtyEl) mobileQtyEl.textContent = String(validQuantity || 1);
    if (button) {
      button.textContent = `Tambah ke Keranjang • ${SB.rupiah(total)}`;
      button.dataset.price = SB.rupiah(total);
    }
  }

  function closeModal() {
    elements.productModal.classList.remove('open');
    currentProduct = null;
    elements.modalBody.innerHTML = '';
  }

  function addToCart(event) {
    event.preventDefault();
    if (!currentProduct) return;
    const quantityRaw = document.getElementById('quantity').value;
    const quantity = Number(quantityRaw);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      SB.showToast('Jumlah porsi harus bilangan bulat antara 1 sampai 20.', true);
      return;
    }

    const spiceInput = document.querySelector('#productForm input[name="spice"]:checked');
    const spice = currentProduct.category === 'Seblak' && spiceInput ? Number(spiceInput.value) : 0;
    const selectedToppings = currentProduct.category === 'Seblak' ? getSelectedToppings() : [];
    const notes = document.getElementById('notes').value.trim();
    const toppingIds = selectedToppings.map((topping) => topping.id).sort();
    const key = [currentProduct.id, spice, toppingIds.join(','), notes].join('|');

    const existing = cart.find((item) => item.key === key);
    if (existing) {
      if (existing.quantity + quantity > 99) {
        SB.showToast('Jumlah maksimum untuk item ini adalah 99 porsi.', true);
        return;
      }
      existing.quantity += quantity;
    } else {
      cart.push({
        key,
        menuId: currentProduct.id,
        name: currentProduct.name,
        category: currentProduct.category,
        image: currentProduct.image,
        basePrice: currentProduct.price,
        quantity,
        spice,
        toppings: selectedToppings.map((topping) => ({ ...topping })),
        notes,
      });
    }

    favorites = [currentProduct.id, ...favorites.filter((id) => id !== currentProduct.id)].slice(0, 5);
    persistCart();
    persistFavorites();
    renderCart();
    renderDashboard();
    const addedName = currentProduct.name;
    closeModal();
    SB.showToast(`${addedName} ditambahkan ke keranjang.`);
  }

  function itemTotal(item) {
    const toppingTotal = (item.toppings || []).reduce((sum, topping) => sum + Number(topping.price), 0);
    return (Number(item.basePrice) + toppingTotal) * Number(item.quantity);
  }

  function cartSubtotal() {
    return cart.reduce((sum, item) => sum + itemTotal(item), 0);
  }

  function cartFees() {
    const subtotal = cartSubtotal();
    const packaging = cart.length ? 1000 : 0;
    const service = cart.length ? Math.round(subtotal * 0.02) : 0;
    return { subtotal, packaging, service, total: subtotal + packaging + service };
  }

  function renderCart() {
    const totalQuantity = cart.reduce((sum, item) => sum + Number(item.quantity), 0);
    elements.cartCount.textContent = totalQuantity;
    if (elements.mobileCartCount) elements.mobileCartCount.textContent = String(totalQuantity);
    if (elements.mobileGoCheckout) {
      const fees = cartFees();
      elements.mobileGoCheckout.disabled = !cart.length;
      elements.mobileGoCheckout.textContent = cart.length
        ? `Buat pesanan • ${SB.rupiah(fees.total)}`
        : 'Buat pesanan';
    }
    if (!cart.length) {
      showEmptyMessage(
        elements.cartList,
        'Keranjang masih kosong.<br>Pilih menu favoritmu dari katalog, yuk!'
      );
      elements.cartSummary.innerHTML = '';
      return;
    }

    elements.cartList.innerHTML = cart
      .map((item, index) => {
        const details = [];
        if (item.category === 'Seblak') details.push(SB.spiceLabel(item.spice));
        if (item.toppings?.length) details.push(item.toppings.map((topping) => SB.escapeHTML(topping.name)).join(', '));
        if (item.notes) details.push(`Catatan: ${SB.escapeHTML(item.notes)}`);
        return `<div class="cart-item">
          <img src="${SB.escapeHTML(item.image)}" alt="${SB.escapeHTML(item.name)}">
          <div>
            <h4>${SB.escapeHTML(item.name)}</h4>
            <small>${details.join(' • ') || 'Sesuai menu'}</small>
            <div class="qty-controls">
              <button type="button" aria-label="Kurangi jumlah" data-cart-action="minus" data-index="${index}">−</button>
              <strong>${item.quantity}</strong>
              <button type="button" aria-label="Tambah jumlah" data-cart-action="plus" data-index="${index}">+</button>
              <button class="remove" type="button" data-cart-action="remove" data-index="${index}">Hapus</button>
            </div>
          </div>
          <strong>${SB.rupiah(itemTotal(item))}</strong>
        </div>`;
      })
      .join('');

    const fees = cartFees();
    elements.cartSummary.innerHTML = `
      <div class="sum-row"><span>Subtotal</span><strong>${SB.rupiah(fees.subtotal)}</strong></div>
      <div class="sum-row"><span>Biaya kemasan</span><strong>${SB.rupiah(fees.packaging)}</strong></div>
      <div class="sum-row"><span>Biaya layanan (2%)</span><strong>${SB.rupiah(fees.service)}</strong></div>
      <div class="sum-row total"><span>Total</span><strong>${SB.rupiah(fees.total)}</strong></div>`;
  }

  function changeCartQuantity(index, delta) {
    const item = cart[index];
    if (!item) return;
    item.quantity += delta;
    if (item.quantity <= 0) {
      cart.splice(index, 1);
    } else if (item.quantity > 99) {
      item.quantity = 99;
      SB.showToast('Jumlah maksimum untuk item ini adalah 99 porsi.', true);
    }
    persistCart();
    renderCart();
  }

  function removeCartItem(index) {
    if (!cart[index]) return;
    cart.splice(index, 1);
    persistCart();
    renderCart();
    SB.showToast('Item dihapus dari keranjang.');
  }

  function renderOrderCard(order) {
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
          </div>
          <span>${SB.rupiah(item.line_total)}</span>
        </li>`;
      })
      .join('');

    const phone = order.customer_phone_masked || order.customer_phone || '-';
    const cashRows =
      order.cash_received !== null && order.cash_received !== undefined
        ? `<div class="sum-row"><span>Uang diterima</span><strong>${SB.rupiah(order.cash_received)}</strong></div>
           <div class="sum-row"><span>Kembalian</span><strong>${SB.rupiah(order.change_amount || 0)}</strong></div>`
        : '';

    return `<div class="order-status">
      <h4>
        <span>${SB.escapeHTML(order.order_number)}</span>
        <span class="order-badges">
          ${SB.statusChip(order.status)}
          ${SB.paymentStatusChip(order.payment_status)}
        </span>
      </h4>
      ${SB.orderProgress(order.status)}
      <div class="order-meta">
        <span>Jam pengambilan: <b>${SB.escapeHTML(order.pickup_time)}</b></span>
        <span>Nomor meja: <b>${SB.escapeHTML(order.table_number)}</b></span>
        <span>Nama: <b>${SB.escapeHTML(order.customer_name)}</b></span>
        <span>WhatsApp: <b>${SB.escapeHTML(phone)}</b></span>
        <span>Pembayaran: <b>${SB.escapeHTML(order.payment_method)}</b></span>
        <span>Waktu pesan: <b>${SB.formatDateTime(order.created_at)}</b></span>
      </div>
      <ul class="order-items">${items}</ul>
      <div class="sum-row"><span>Subtotal</span><strong>${SB.rupiah(order.subtotal)}</strong></div>
      <div class="sum-row"><span>Biaya kemasan</span><strong>${SB.rupiah(order.packaging_fee)}</strong></div>
      <div class="sum-row"><span>Biaya layanan (2%)</span><strong>${SB.rupiah(order.service_fee)}</strong></div>
      <div class="sum-row total"><span>Total bayar</span><strong>${SB.rupiah(order.total)}</strong></div>
      ${cashRows}
    </div>`;
  }

  async function submitCheckout(event) {
    event.preventDefault();
    if (checkoutSubmitting) return;
    hideNotice();

    if (!cart.length) {
      showNotice('Keranjang masih kosong. Pilih menu sebelum checkout.', true);
      SB.showToast('Keranjang masih kosong.', true);
      scrollToSection('keranjang');
      return;
    }

    const name = elements.customerName.value.trim();
    const phoneCheck = SB.validatePhone(elements.customerPhone.value);
    const pickupTime = elements.pickupTime.value.trim();
    const tableRaw = elements.tableNumber.value.trim();
    const tableNumber = Number(tableRaw);
    const paymentMethod = elements.paymentMethod.value;

    if (name.length < 2 || name.length > 70) {
      showNotice('Nama pelanggan minimal 2 karakter dan maksimal 70 karakter.', true);
      SB.showToast('Periksa kembali nama pelanggan.', true);
      elements.customerName.focus();
      return;
    }
    if (!phoneCheck.ok) {
      showNotice(SB.escapeHTML(phoneCheck.error), true);
      SB.showToast(phoneCheck.error, true);
      elements.customerPhone.focus();
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(pickupTime)) {
      showNotice('Jam pengambilan wajib diisi dengan format yang valid.', true);
      SB.showToast('Jam pengambilan belum valid.', true);
      elements.pickupTime.focus();
      return;
    }
    if (!/^[0-9]{1,3}$/.test(tableRaw) || !Number.isInteger(tableNumber) || tableNumber < 1 || tableNumber > 99) {
      showNotice('Nomor meja wajib berupa angka 1 sampai 99.', true);
      SB.showToast('Nomor meja belum valid.', true);
      elements.tableNumber.focus();
      return;
    }
    if (!paymentMethod) {
      showNotice('Metode pembayaran wajib dipilih.', true);
      return;
    }

    const payload = {
      customer_name: name,
      customer_phone: phoneCheck.digits,
      pickup_time: pickupTime,
      table_number: String(tableNumber),
      payment_method: paymentMethod,
      items: cart.map((item) => ({
        menu_id: item.menuId,
        quantity: item.quantity,
        spice_level: item.spice,
        topping_ids: item.toppings.map((topping) => topping.id),
        notes: item.notes,
      })),
    };

    checkoutSubmitting = true;
    elements.checkoutSubmit.disabled = true;
    elements.checkoutSubmit.textContent = 'Memproses pesanan...';

    try {
      const data = await SB.request('/orders', { method: 'POST', body: payload });
      const order = data.order;
      ordersCache.set(order.order_number, order);
      orderNumbers = [
        order.order_number,
        ...orderNumbers.filter((number) => number !== order.order_number),
      ].slice(0, 20);
      persistOrderNumbers();

      cart = [];
      persistCart();
      renderCart();
      renderRecentOrders();
      renderDashboard();
      elements.keranjang?.classList.remove('show-checkout');
      setMobileView('orders');

      elements.checkoutForm.reset();
      populatePaymentMethods();
      elements.pickupTime.value = SB.nextPickupTime(30);
      elements.trackNumber.value = order.order_number;
      elements.trackResult.innerHTML = renderOrderCard(order);
      showNotice(`Pesanan berhasil dibuat! Nomor pesanan: <b>${SB.escapeHTML(order.order_number)}</b>. Simpan nomor ini untuk pelacakan.`);
      SB.showToast(`Pesanan berhasil dibuat: ${order.order_number}`);
      scrollToSection('lacak');
      loadLocalOrders();
    } catch (error) {
      showNotice(SB.escapeHTML(error.message), true);
      SB.showToast(error.message, true);
    } finally {
      checkoutSubmitting = false;
      elements.checkoutSubmit.disabled = false;
      elements.checkoutSubmit.textContent = 'Buat Pesanan';
    }
  }

  async function trackOrder(event) {
    event.preventDefault();
    const number = elements.trackNumber.value.trim().toUpperCase();
    if (!number) {
      elements.trackResult.innerHTML = '<div class="empty">Masukkan nomor pesanan terlebih dahulu.</div>';
      return;
    }
    elements.trackResult.innerHTML = '<div class="empty">Mencari pesanan...</div>';
    try {
      const order = await fetchOrder(number);
      elements.trackResult.innerHTML = renderOrderCard(order);
      renderRecentOrders();
      renderDashboard();
    } catch (error) {
      elements.trackResult.innerHTML =
        error.status === 404
          ? '<div class="empty">Nomor pesanan tidak ditemukan. Periksa kembali nomor pesananmu.</div>'
          : `<div class="empty">${SB.escapeHTML(error.message)}</div>`;
    }
  }

  async function showOrder(number) {
    elements.trackNumber.value = number;
    elements.trackResult.innerHTML = '<div class="empty">Memuat pesanan...</div>';
    scrollToSection('lacak');
    try {
      const order = ordersCache.get(number) || (await fetchOrder(number));
      elements.trackResult.innerHTML = renderOrderCard(order);
      renderRecentOrders();
      renderDashboard();
    } catch (error) {
      elements.trackResult.innerHTML = `<div class="empty">${SB.escapeHTML(error.message)}</div>`;
    }
  }

  function renderRecentOrders() {
    const numbers = [...new Set(orderNumbers)].slice(0, 4);
    const orders = numbers.map((number) => ordersCache.get(number)).filter(Boolean);
    if (!orders.length) {
      const message = numbers.length
        ? 'Memuat pesanan di perangkat ini...'
        : 'Belum ada pesanan. Pesanan yang dibuat di perangkat ini akan tampil di sini.';
      showEmptyMessage(elements.recentOrders, message);
      return;
    }
    elements.recentOrders.innerHTML = orders
      .map(
        (order) => `<div class="history-row">
          <strong>${SB.escapeHTML(order.order_number)}</strong>
          <small>${SB.formatDateTime(order.created_at)} • ${SB.rupiah(order.total)} • Meja ${SB.escapeHTML(order.table_number)}</small>
          <div class="history-row-actions">
            ${SB.statusChip(order.status)}
            <button class="remove" type="button" data-show-order="${SB.escapeHTML(order.order_number)}">Lihat detail</button>
          </div>
        </div>`
      )
      .join('');
  }

  function renderDashboard() {
    const numbers = [...new Set(orderNumbers)];
    const cachedOrders = numbers.map((number) => ordersCache.get(number)).filter(Boolean);
    elements.totalOrders.textContent = numbers.length;
    elements.totalSpent.textContent = SB.rupiah(
      cachedOrders.reduce((sum, order) => sum + Number(order.total), 0)
    );

    if (!cachedOrders.length) {
      showEmptyMessage(
        elements.historyList,
        numbers.length
          ? 'Memuat riwayat transaksi...'
          : 'Riwayat transaksi akan muncul setelah checkout.'
      );
    } else {
      elements.historyList.innerHTML = cachedOrders
        .slice(0, 20)
        .map((order) => {
          const itemCount = (order.items || []).reduce((sum, item) => sum + Number(item.quantity), 0);
          return `<div class="history-row">
            <strong>${SB.escapeHTML(order.order_number)}</strong>
            <small>${SB.formatDateTime(order.created_at)} • ${itemCount} item • Meja ${SB.escapeHTML(order.table_number)} • ${SB.escapeHTML(order.pickup_time)}</small>
            <div class="history-row-actions">
              ${SB.statusChip(order.status)}
              <b>${SB.rupiah(order.total)}</b>
            </div>
            <button class="remove" type="button" data-show-order="${SB.escapeHTML(order.order_number)}">Lacak pesanan</button>
          </div>`;
        })
        .join('');
    }

    const favoriteMenus = favorites
      .map((id) => menu.find((item) => item.id === id))
      .filter(Boolean);
    if (!favoriteMenus.length) {
      elements.favorites.innerHTML =
        '<span style="color:var(--muted);font-size:.9rem">Menu yang terakhir kamu pilih akan muncul di sini.</span>';
    } else {
      elements.favorites.innerHTML = favoriteMenus
        .map(
          (item) => `<button class="favorite" type="button" data-open-product="${SB.escapeHTML(item.id)}">${SB.escapeHTML(item.name)} · ${SB.rupiah(item.price)}</button>`
        )
        .join('');
    }
  }

  function bindEvents() {
    document.getElementById('cartPill').addEventListener('click', () => scrollToSection('keranjang'));

    elements.navToggle?.addEventListener('click', toggleNav);
    elements.navBackdrop?.addEventListener('click', closeNav);
    elements.mainNav?.addEventListener('click', (event) => {
      const link = event.target.closest('a[href^="#"]');
      if (!link) return;
      event.preventDefault();
      const hash = link.getAttribute('href') || '';
      const id = hash.slice(1);
      closeNav();
      if (!id) return;
      scrollToSection(id);
      if (window.location.hash !== hash) {
        history.replaceState(null, '', hash);
      }
    });
    elements.mobilePin?.addEventListener('click', () => {
      closeNav();
      scrollToSection('akun');
    });
    document.getElementById('brandHome')?.addEventListener('click', () => {
      closeNav();
      if (isMobile()) {
        setMobileView('home');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    elements.mobileNavButtons.forEach((button) => {
      button.addEventListener('click', () => {
        closeNav();
        const view = button.dataset.mobileView;
        if (view === 'home') {
          setMobileView('home');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
        setMobileView(view);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    document.querySelectorAll('[data-mobile-jump]').forEach((button) => {
      button.addEventListener('click', () => {
        const view = button.dataset.mobileJump;
        setMobileView(view);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    elements.mobileGoCheckout?.addEventListener('click', () => {
      if (!cart.length) {
        SB.showToast('Keranjang masih kosong.', true);
        return;
      }
      elements.keranjang?.classList.add('show-checkout');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    elements.mobileBackToCart?.addEventListener('click', () => {
      elements.keranjang?.classList.remove('show-checkout');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.querySelectorAll('[data-scroll]').forEach((button) => {
      button.addEventListener('click', () => scrollToSection(button.dataset.scroll));
    });

    document.querySelectorAll('.mobile-featured').forEach((button) => {
      button.addEventListener('click', () => openProduct(button.dataset.openProduct));
    });

    elements.filters.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-category]');
      if (!button) return;
      activeCategory = button.dataset.category;
      elements.filters.querySelectorAll('.filter').forEach((filter) => {
        filter.classList.toggle('active', filter === button);
      });
      renderMenu();
    });

    elements.menuGrid.addEventListener('click', (event) => {
      const favoriteButton = event.target.closest('[data-toggle-favorite]');
      if (favoriteButton) {
        toggleFavorite(favoriteButton.dataset.toggleFavorite);
        return;
      }
      const button = event.target.closest('[data-open-product]');
      if (!button) return;
      openProduct(button.dataset.openProduct);
    });

    elements.favorites.addEventListener('click', (event) => {
      const button = event.target.closest('[data-open-product]');
      if (!button) return;
      openProduct(button.dataset.openProduct);
    });

    elements.cartList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-cart-action]');
      if (!button) return;
      const index = Number(button.dataset.index);
      if (button.dataset.cartAction === 'plus') changeCartQuantity(index, 1);
      if (button.dataset.cartAction === 'minus') changeCartQuantity(index, -1);
      if (button.dataset.cartAction === 'remove') removeCartItem(index);
    });

    elements.checkoutForm.addEventListener('submit', submitCheckout);
    elements.paymentMethod.addEventListener('change', updatePaymentInfo);
    elements.trackForm.addEventListener('submit', trackOrder);

    elements.recentOrders.addEventListener('click', (event) => {
      const button = event.target.closest('[data-show-order]');
      if (!button) return;
      showOrder(button.dataset.showOrder);
    });

    elements.historyList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-show-order]');
      if (!button) return;
      showOrder(button.dataset.showOrder);
    });

    elements.closeProductModal.addEventListener('click', closeModal);
    elements.productModal.addEventListener('click', (event) => {
      if (event.target === elements.productModal) closeModal();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (elements.productModal.classList.contains('open')) closeModal();
        closeNav();
      }
    });
    window.addEventListener('resize', () => {
      if (!isMobile()) closeNav();
    });
  }

  async function init() {
    const initialView =
      { '#keranjang': 'cart', '#lacak': 'orders', '#akun': 'profile' }[window.location.hash] || 'home';
    setMobileView(initialView);
    bindEvents();
    if (!elements.pickupTime.value) elements.pickupTime.value = SB.nextPickupTime(30);
    renderCart();
    renderDashboard();
    renderRecentOrders();
    await loadMenu();
  }

  init();
})();

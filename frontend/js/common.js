const SB = {
  apiBase: '/api',

  rupiah(value) {
    const number = Number(value) || 0;
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(number);
  },

  escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[char]);
  },

  async request(path, options = {}) {
    const config = {
      method: options.method || 'GET',
      headers: { ...(options.headers || {}) },
    };

    if (options.token) {
      config.headers.Authorization = `Bearer ${options.token}`;
    }

    if (options.body !== undefined) {
      config.headers['Content-Type'] = 'application/json';
      config.body = JSON.stringify(options.body);
    }

    let response;
    try {
      response = await fetch(`${SB.apiBase}${path}`, config);
    } catch (error) {
      const networkError = new Error(
        'Tidak dapat terhubung ke server. Pastikan aplikasi berjalan dengan docker compose up -d.'
      );
      networkError.status = 0;
      throw networkError;
    }

    let data = null;
    const text = await response.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (error) {
        data = null;
      }
    }

    if (!response.ok) {
      const requestError = new Error(data?.error || `Permintaan gagal (HTTP ${response.status}).`);
      requestError.status = response.status;
      requestError.data = data;
      throw requestError;
    }
    return data;
  },

  showToast(message, isError = false) {
    const element = document.getElementById('toast');
    if (!element) return;
    element.textContent = message;
    element.classList.toggle('toast-error', Boolean(isError));
    element.classList.add('show');
    clearTimeout(SB._toastTimer);
    SB._toastTimer = setTimeout(() => element.classList.remove('show'), 2800);
  },

  STATUS: {
    received: { label: 'Pesanan diterima', short: 'Diterima' },
    cooking: { label: 'Sedang dimasak', short: 'Dimasak' },
    ready: { label: 'Siap diambil', short: 'Siap' },
    completed: { label: 'Selesai', short: 'Selesai' },
    cancelled: { label: 'Dibatalkan', short: 'Dibatalkan' },
  },

  STATUS_FLOW: ['received', 'cooking', 'ready', 'completed'],

  PAYMENT_STATUS: {
    unpaid: 'Belum dibayar',
    paid: 'Lunas',
  },

  statusLabel(status) {
    return SB.STATUS[status]?.label || status;
  },

  statusChip(status) {
    const label = SB.escapeHTML(SB.statusLabel(status));
    return `<span class="status-chip status-${SB.escapeHTML(status)}">${label}</span>`;
  },

  paymentStatusChip(paymentStatus) {
    const label = SB.PAYMENT_STATUS[paymentStatus] || paymentStatus;
    return `<span class="pay-chip pay-${SB.escapeHTML(paymentStatus)}">${SB.escapeHTML(label)}</span>`;
  },

  orderProgress(status) {
    if (status === 'cancelled') {
      return `<div class="order-progress cancelled"><div class="progress-cancelled">Pesanan dibatalkan</div></div>`;
    }
    const currentIndex = Math.max(0, SB.STATUS_FLOW.indexOf(status));
    return `<div class="order-progress">
      ${SB.STATUS_FLOW.map((step, index) => {
        const state = index < currentIndex ? 'done' : index === currentIndex ? 'current' : '';
        return `<div class="progress-step ${state}">
          <span class="progress-dot">${index < currentIndex ? '✓' : index + 1}</span>
          <span class="progress-label">${SB.STATUS[step].short}</span>
        </div>`;
      }).join('<span class="progress-line"></span>')}
    </div>`;
  },

  formatDateTime(iso) {
    if (!iso) return '-';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '-';
    return date.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  },

  formatTime(iso) {
    if (!iso) return '-';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '-';
    return date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  },

  validatePhone(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return { ok: false, error: 'Nomor WhatsApp wajib diisi.' };
    if (!/^\+?[0-9\s-]+$/.test(raw)) {
      return {
        ok: false,
        error: 'Nomor WhatsApp hanya boleh berisi angka, spasi, tanda hubung, dan awalan +.',
      };
    }
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 9 || digits.length > 15) {
      return { ok: false, error: 'Nomor WhatsApp harus 9–15 digit angka.' };
    }
    return { ok: true, digits };
  },

  nextPickupTime(minutesFromNow = 30) {
    const date = new Date(Date.now() + minutesFromNow * 60000);
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  },

  spiceLabel(level) {
    const value = Number(level);
    if (!value) return 'Tidak pedas';
    return `Level ${value}`;
  },
};

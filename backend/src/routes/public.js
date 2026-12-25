const express = require('express');
const { query, withTransaction } = require('../db');
const {
  createOrder,
  getOrderByNumber,
  sanitizePublicOrder,
} = require('../orderService');
const {
  getPaymentSettings,
  availablePaymentMethods,
  publicPaymentInfo,
} = require('../paymentSettings');
const { HttpError } = require('../errors');

const router = express.Router();

router.get('/menu', async (req, res, next) => {
  try {
    const [menuResult, toppingResult, settings] = await Promise.all([
      query(
        `SELECT id, code, name, category, price, image, description, available, sort_order
           FROM menu_items
          WHERE available = TRUE
          ORDER BY sort_order ASC, name ASC`
      ),
      query(
        `SELECT id, name, price, available
           FROM toppings
          WHERE available = TRUE
          ORDER BY sort_order ASC, name ASC`
      ),
      getPaymentSettings({ query }),
    ]);

    res.json({
      menu: menuResult.rows,
      toppings: toppingResult.rows,
      fees: { packaging: 1000, serviceRate: 0.02 },
      payment_methods: availablePaymentMethods(settings),
      payment_info: publicPaymentInfo(settings),
    });
  } catch (error) {
    next(error);
  }
});

router.post('/orders', async (req, res, next) => {
  try {
    const order = await withTransaction((client) =>
      createOrder(client, req.body, { source: 'online', paymentStatus: 'unpaid' })
    );
    res.status(201).json({ order: sanitizePublicOrder(order) });
  } catch (error) {
    next(error);
  }
});

router.get('/orders/:orderNumber', async (req, res, next) => {
  try {
    const order = await getOrderByNumber({ query }, req.params.orderNumber);
    if (!order) {
      throw new HttpError(404, 'Nomor pesanan tidak ditemukan.');
    }
    res.json({ order: sanitizePublicOrder(order) });
  } catch (error) {
    next(error);
  }
});

module.exports = router;

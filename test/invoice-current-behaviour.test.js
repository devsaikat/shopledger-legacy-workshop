const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');
const reports = require('../lib/reports');

test('CURRENT BEHAVIOUR: checkout uses HSN slab and discounts taxable value before GST', () => {
  const items = [
    { id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 100, qty: 2 },
  ];

  assert.deepEqual(pricing.computeTotals(items, 'WELCOME'), {
    subtotal: 200,
    discount: 10,
    taxable: 190,
    tax: 9.5,
    cgst: 4.75,
    sgst: 4.75,
    total: 199.5,
    lines: [{
      id: 1,
      name: 'Rice',
      hsn: '1006',
      gstPercent: 5,
      gross: 200,
      discount: 10,
      taxable: 190,
      tax: 9.5,
      net: 199.5,
    }],
  });
});

test('CURRENT BEHAVIOUR: invoice uses default GST when HSN is absent and zero discount when none is stored', () => {
  const order = {
    id: 1,
    items: [{ id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 100, qty: 2 }],
    coupon: 'WELCOME',
  };

  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.subtotal, 200);
  assert.equal(figures.discount, 0);
  assert.equal(figures.tax, 10);
  assert.equal(figures.cgst, 5);
  assert.equal(figures.sgst, 5);
  assert.equal(figures.total, 210);
  assert.equal(figures.rows[0].gstPercent, 5);
});

test('invoice total and GST breakdown match checkout for discounted HSN-rated lines', () => {
  const items = [
    { id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 100, qty: 2 },
  ];
  const billed = pricing.computeTotals(items, 'WELCOME');
  const invoiced = invoice.computeInvoiceFigures({
    items,
    coupon: 'WELCOME',
    discount: billed.discount,
    total: billed.total,
  });

  assert.equal(invoiced.total, billed.total);
  assert.equal(invoiced.tax, billed.tax);
  assert.equal(invoiced.cgst, billed.cgst);
  assert.equal(invoiced.sgst, billed.sgst);
});

test('CURRENT BEHAVIOUR: invoice does not infer a discount from coupon when stored discount is absent', () => {
  const figures = invoice.computeInvoiceFigures({
    items: [{ name: 'General item', price: 100, qty: 1 }],
    coupon: 'WELCOME',
  });

  assert.equal(figures.tax, 18);
  assert.equal(figures.discount, 0);
  assert.equal(figures.total, 118);
});

test('CURRENT BEHAVIOUR: reconciliation reports invoice versus stored ledger figures and skips cancelled orders', () => {
  const db = {
    orders: [
      {
        id: 7,
        date: '01/01/2022',
        customer: 'Test customer',
        coupon: 'WELCOME',
        discount: 10,
        subtotal: 200,
        discount: 10,
        tax: 9.5,
        total: 199.5,
        items: [{ name: 'Rice', hsn: '1006', price: 100, qty: 2 }],
      },
      {
        id: 8,
        status: 'cancelled',
        subtotal: 100,
        discount: 0,
        tax: 5,
        total: 105,
        items: [{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }],
      },
    ],
  };

  const result = reports.getGstReconciliation(db);

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual(result.rows[0], {
    orderId: 7,
    date: '01/01/2022',
    customer: 'Test customer',
    coupon: 'WELCOME',
    ledgerSubtotal: 200,
    ledgerDiscount: 10,
    ledgerTax: 9.5,
    ledgerTotal: 199.5,
    invoiceDiscount: 10,
    invoiceTax: 9.5,
    invoiceTotal: 199.5,
    delta: 0,
    matched: true,
  });
});

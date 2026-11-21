import request from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('Sales & Customers Full Lifecycle Integration Tests', () => {
  let token: string;
  let warehouseId: string;
  let variantId: string;
  let customerId: string;
  let quotationId: string;
  let salesOrderId: string;
  let shipmentId: string;
  let invoiceId: string;

  beforeAll(async () => {
    // 1. Onboard Factory Tenant
    const uniqueSuffix = Date.now();
    const onboardRes = await request(app)
      .post('/api/v1/auth/onboard')
      .send({
        tenantName: `Apex Dynamics ${uniqueSuffix}`,
        tenantCode: `AD${String(uniqueSuffix).slice(-4)}`,
        ownerEmail: `sales-head-${uniqueSuffix}@apexdynamics.com`,
        ownerPassword: 'Password123!',
        ownerFirstName: 'Marcus',
        ownerLastName: 'Seller',
        plan: 'pro'
      })
      .expect(201);
    token = onboardRes.body.data.tokens.accessToken;

    // 2. Create Fulfillment Warehouse
    const whRes = await request(app)
      .post('/api/v1/warehouses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Main Distribution Center',
        code: `WH-DC-${uniqueSuffix}`,
        capacitySqFt: 50000
      })
      .expect(201);
    warehouseId = whRes.body.data._id;

    // 3. Create Finished Good Product with Variant
    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Precision Industrial Gearbox',
        code: `GBX-${uniqueSuffix}`,
        type: 'finished_good',
        baseUom: 'piece',
        reorderPoint: 20,
        variants: [
          {
            sku: `SKU-GBX-${uniqueSuffix}`,
            name: 'Planetary Gearbox 10:1 Ratio',
            sellingPrice: 50.0
          }
        ]
      })
      .expect(201);
    variantId = prodRes.body.data.variants[0]._id;

    // 4. Seed initial inventory (100 units on-hand)
    await request(app)
      .post('/api/v1/inventory/movements')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'RECEIPT',
        variantId,
        warehouseId,
        quantity: 100,
        unitCost: 30.0,
        referenceType: 'MANUAL',
        referenceId: 'INITIAL-STOCK-SEED',
        notes: 'Initial inventory seeding for sales tests'
      })
      .expect(201);
  });

  describe('Customer Management', () => {
    it('creates a new customer with credit limit and wholesale tier', async () => {
      const res = await request(app)
        .post('/api/v1/sales/customers')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Titan Heavy Machinery LLC',
          code: 'CUST-TITAN-01',
          email: 'purchasing@titanmachinery.com',
          phone: '+1-555-0822',
          creditLimit: 2000, // $2,000 credit limit
          allowBackorder: false,
          priceTier: 'wholesale',
          paymentTerms: 'Net 30',
          contactPerson: {
            name: 'Elena Vance',
            email: 'evance@titanmachinery.com',
            role: 'Procurement Specialist'
          },
          billingAddress: {
            street: '100 Industrial Parkway',
            city: 'Detroit',
            state: 'MI',
            postalCode: '48201',
            country: 'USA'
          }
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.code).toBe('CUST-TITAN-01');
      expect(res.body.data.creditLimit).toBe(2000);
      expect(res.body.data.currentOutstandingBalance).toBe(0);
      customerId = res.body.data._id;
    });

    it('rejects duplicate customer code with 409 Conflict', async () => {
      const res = await request(app)
        .post('/api/v1/sales/customers')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Duplicate Titan',
          code: 'CUST-TITAN-01',
          email: 'other@titan.com'
        })
        .expect(409);

      expect(res.body.success).toBe(false);
    });

    it('lists customers with search and pagination', async () => {
      const res = await request(app)
        .get('/api/v1/sales/customers?search=Titan')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.customers.length).toBeGreaterThanOrEqual(1);
      expect(res.body.customers[0].name).toBe('Titan Heavy Machinery LLC');
    });

    it('updates customer contact details and notes', async () => {
      const res = await request(app)
        .patch(`/api/v1/sales/customers/${customerId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          paymentTerms: 'Net 45',
          notes: 'Top tier industrial client'
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.paymentTerms).toBe('Net 45');
    });
  });

  describe('Customer Price Lists', () => {
    it('sets customer-specific agreed unit price ($40 instead of $50)', async () => {
      const res = await request(app)
        .post(`/api/v1/sales/customers/${customerId}/price-list`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          productVariantId: variantId,
          unitPrice: 40.0,
          minOrderQty: 10,
          discountPercent: 0
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.unitPrice).toBe(40.0);
    });

    it('retrieves best price for customer', async () => {
      const res = await request(app)
        .get(`/api/v1/sales/price-lists/best-price/${variantId}?customerId=${customerId}&qty=15`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.unitPrice).toBe(40.0);
    });
  });

  describe('Quotations Workflow', () => {
    it('creates a draft quotation with discount and tax calculations', async () => {
      const validUntil = new Date();
      validUntil.setDate(validUntil.getDate() + 14);

      // 20 units @ $40.0 each = $800 subtotal
      // 10% discount = -$80 => discounted subtotal $720
      // 5% tax on $720 = +$36
      // grandTotal = $756.0
      const res = await request(app)
        .post('/api/v1/sales/quotations')
        .set('Authorization', `Bearer ${token}`)
        .send({
          customerId,
          validUntil: validUntil.toISOString(),
          items: [
            {
              productVariantId: variantId,
              quantity: 20,
              unitPrice: 40.0,
              discountPercent: 10,
              taxRate: 5,
              notes: 'Special project discount'
            }
          ],
          notes: 'Quotation valid for 14 days'
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.quotationNumber).toMatch(/^QT-\d{4}-\d{6}$/);
      expect(res.body.data.status).toBe('draft');
      expect(res.body.data.subtotal).toBe(800.0);
      expect(res.body.data.discountTotal).toBe(80.0);
      expect(res.body.data.taxTotal).toBe(36.0);
      expect(res.body.data.grandTotal).toBe(756.0);
      quotationId = res.body.data._id;
    });

    it('updates quotation status to accepted', async () => {
      const res = await request(app)
        .patch(`/api/v1/sales/quotations/${quotationId}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'accepted' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('accepted');
    });
  });

  describe('Sales Orders & Stock Reservation', () => {
    it('creates a sales order from the accepted quotation', async () => {
      const expectedShipment = new Date();
      expectedShipment.setDate(expectedShipment.getDate() + 5);

      const res = await request(app)
        .post('/api/v1/sales/sales-orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          customerId,
          warehouseId,
          quotationId,
          expectedShipmentDate: expectedShipment.toISOString(),
          items: [
            {
              productVariantId: variantId,
              orderedQty: 20,
              unitPrice: 40.0,
              discountPercent: 10,
              taxRate: 5
            }
          ],
          isBackorderAllowed: false
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.orderNumber).toMatch(/^SO-\d{4}-\d{6}$/);
      expect(res.body.data.status).toBe('draft');
      expect(res.body.data.grandTotal).toBe(756.0);
      salesOrderId = res.body.data._id;
    });

    it('confirms the sales order and atomically reserves stock in warehouse', async () => {
      const res = await request(app)
        .post(`/api/v1/sales/sales-orders/${salesOrderId}/confirm`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('confirmed');
      expect(res.body.data.items[0].reservedQty).toBe(20);

      // Verify StockBalance: availableQuantity drops to 80, reservedQuantity is 20, onHandQuantity stays 100
      const balRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balRes.body.data.onHandQuantity).toBe(100);
      expect(balRes.body.data.reservedQuantity).toBe(20);
      expect(balRes.body.data.availableQuantity).toBe(80);
    });

    it('rejects confirmation when requested quantity exceeds available stock and backorder is disabled', async () => {
      // Create order for 95 units (only 80 are available)
      const expDate = new Date();
      expDate.setDate(expDate.getDate() + 7);

      const excessOrderRes = await request(app)
        .post('/api/v1/sales/sales-orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          customerId,
          warehouseId,
          expectedShipmentDate: expDate.toISOString(),
          items: [{ productVariantId: variantId, orderedQty: 95, unitPrice: 10.0 }],
          isBackorderAllowed: false
        })
        .expect(201);

      const excessOrderId = excessOrderRes.body.data._id;

      const confirmRes = await request(app)
        .post(`/api/v1/sales/sales-orders/${excessOrderId}/confirm`)
        .set('Authorization', `Bearer ${token}`)
        .expect(400);

      expect(confirmRes.body.success).toBe(false);
      expect(confirmRes.body.error.message).toMatch(/Insufficient available stock/);
    });

    it('blocks order confirmation when customer credit limit is exceeded', async () => {
      // Customer has credit limit of $2,000.
      // Order of 60 units @ $40 = $2,400 (> $2,000 credit limit)
      const expDate = new Date();
      expDate.setDate(expDate.getDate() + 7);

      const bigOrderRes = await request(app)
        .post('/api/v1/sales/sales-orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          customerId,
          warehouseId,
          expectedShipmentDate: expDate.toISOString(),
          items: [{ productVariantId: variantId, orderedQty: 60, unitPrice: 40.0 }],
          isBackorderAllowed: false
        })
        .expect(201);

      const bigOrderId = bigOrderRes.body.data._id;

      const blockRes = await request(app)
        .post(`/api/v1/sales/sales-orders/${bigOrderId}/confirm`)
        .set('Authorization', `Bearer ${token}`)
        .expect(400);

      expect(blockRes.body.success).toBe(false);
      expect(blockRes.body.error.message).toMatch(/credit limit.*exceeded/i);
    });
  });

  describe('Shipments & Stock Ledger Fulfillment', () => {
    it('fulfills partial shipment (12 of 20 units), deducting stock and releasing reservations', async () => {
      const res = await request(app)
        .post(`/api/v1/sales/sales-orders/${salesOrderId}/shipments`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          carrier: 'FedEx Freight',
          trackingNumber: 'TRK-99001122',
          items: [
            {
              productVariantId: variantId,
              quantity: 12
            }
          ],
          notes: 'First delivery batch'
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.shipmentNumber).toMatch(/^SH-\d{4}-\d{6}$/);
      expect(res.body.data.stockMovementIds).toHaveLength(1);
      shipmentId = res.body.data._id;

      // Verify order status updated to partially_shipped
      const orderRes = await request(app)
        .get(`/api/v1/sales/sales-orders/${salesOrderId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(orderRes.body.data.status).toBe('partially_shipped');
      expect(orderRes.body.data.items[0].shippedQty).toBe(12);
      expect(orderRes.body.data.items[0].reservedQty).toBe(8); // 20 - 12 = 8 remaining reserved

      // Verify Stock Balance: onHand drops from 100 to 88, reserved drops from 20 to 8
      const balRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balRes.body.data.onHandQuantity).toBe(88);
      expect(balRes.body.data.reservedQuantity).toBe(8);
      expect(balRes.body.data.availableQuantity).toBe(80);
    });

    it('ships remaining 8 units and transitions order status to shipped', async () => {
      const res = await request(app)
        .post(`/api/v1/sales/sales-orders/${salesOrderId}/shipments`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          carrier: 'FedEx Freight',
          trackingNumber: 'TRK-99001123',
          items: [
            {
              productVariantId: variantId,
              quantity: 8
            }
          ]
        })
        .expect(201);

      expect(res.body.success).toBe(true);

      // Verify order status updated to shipped
      const orderRes = await request(app)
        .get(`/api/v1/sales/sales-orders/${salesOrderId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(orderRes.body.data.status).toBe('shipped');
      expect(orderRes.body.data.items[0].shippedQty).toBe(20);
      expect(orderRes.body.data.items[0].reservedQty).toBe(0);

      // Stock Balance: onHand drops to 80, reserved drops to 0
      const balRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balRes.body.data.onHandQuantity).toBe(80);
      expect(balRes.body.data.reservedQuantity).toBe(0);
      expect(balRes.body.data.availableQuantity).toBe(80);
    });
  });

  describe('Sales Invoicing, Payments & Balance Tracking', () => {
    it('creates sales invoice and updates customer outstanding balance', async () => {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      const res = await request(app)
        .post(`/api/v1/sales/sales-orders/${salesOrderId}/invoices`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          shipmentId,
          dueDate: dueDate.toISOString(),
          items: [
            {
              productVariantId: variantId,
              quantity: 20,
              unitPrice: 40.0,
              discountPercent: 10,
              taxRate: 5
            }
          ]
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.invoiceNumber).toMatch(/^SINV-\d{4}-\d{6}$/);
      expect(res.body.data.grandTotal).toBe(756.0);
      expect(res.body.data.status).toBe('unpaid');
      invoiceId = res.body.data._id;

      // Verify customer currentOutstandingBalance increased to $756.0
      const custRes = await request(app)
        .get(`/api/v1/sales/customers/${customerId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(custRes.body.data.currentOutstandingBalance).toBe(756.0);
    });

    it('records partial payment against invoice ($300 of $756)', async () => {
      const res = await request(app)
        .post(`/api/v1/sales/invoices/${invoiceId}/payments`)
        .set('Authorization', `Bearer ${token}`)
        .send({ amount: 300.0 })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.paidAmount).toBe(300.0);
      expect(res.body.data.status).toBe('partially_paid');

      // Customer outstanding balance decreases to 456.0
      const custRes = await request(app)
        .get(`/api/v1/sales/customers/${customerId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(custRes.body.data.currentOutstandingBalance).toBe(456.0);
    });

    it('records final payment ($456.0) and marks order as paid', async () => {
      const res = await request(app)
        .post(`/api/v1/sales/invoices/${invoiceId}/payments`)
        .set('Authorization', `Bearer ${token}`)
        .send({ amount: 456.0 })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.paidAmount).toBe(756.0);
      expect(res.body.data.status).toBe('paid');

      // Customer outstanding balance returns to 0
      const custRes = await request(app)
        .get(`/api/v1/sales/customers/${customerId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(custRes.body.data.currentOutstandingBalance).toBe(0);

      // Verify Sales Order status transitioned to 'paid'
      const orderRes = await request(app)
        .get(`/api/v1/sales/sales-orders/${salesOrderId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(orderRes.body.data.status).toBe('paid');
    });
  });

  describe('Sales Returns & Credit Notes', () => {
    it('processes sales return for 2 units, restocks warehouse, and issues credit note', async () => {
      const res = await request(app)
        .post(`/api/v1/sales/sales-orders/${salesOrderId}/returns`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          warehouseId,
          salesInvoiceId: invoiceId,
          items: [
            {
              productVariantId: variantId,
              returnedQty: 2,
              condition: 'good',
              restock: true,
              reason: 'Customer ordered excess units',
              unitRefundAmount: 37.8 // ($756 / 20 = $37.80 per unit effective cost)
            }
          ]
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.returnNumber).toMatch(/^RET-\d{4}-\d{6}$/);
      expect(res.body.data.creditNoteNumber).toMatch(/^CN-\d{4}-\d{6}$/);
      expect(res.body.data.creditAmount).toBe(75.6);
      expect(res.body.data.stockMovementIds).toHaveLength(1);

      // Verify warehouse stock increased from 80 back to 82 units
      const balRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balRes.body.data.onHandQuantity).toBe(82);

      // Customer outstanding balance receives credit of -75.60
      const custRes = await request(app)
        .get(`/api/v1/sales/customers/${customerId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(custRes.body.data.currentOutstandingBalance).toBe(-75.6);
    });
  });
});

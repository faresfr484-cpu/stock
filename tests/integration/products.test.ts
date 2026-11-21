import request from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('Products & Catalog Integration Tests', () => {
  let token1: string;
  let token2: string;
  let tenant1Id: string;
  let tenant2Id: string;

  beforeAll(async () => {
    // Setup Tenant 1
    const res1 = await request(app)
      .post('/api/v1/auth/onboard')
      .send({
        tenantName: 'Factory Alpha Products',
        tenantCode: 'factory-alpha-prod',
        ownerEmail: 'owner@alpha-prod.com',
        ownerPassword: 'Password123!',
        ownerFirstName: 'Alice',
        ownerLastName: 'Alpha',
        plan: 'pro'
      });
    token1 = res1.body.data.tokens.accessToken;
    tenant1Id = res1.body.data.tenant._id;

    // Setup Tenant 2
    const res2 = await request(app)
      .post('/api/v1/auth/onboard')
      .send({
        tenantName: 'Factory Beta Products',
        tenantCode: 'factory-beta-prod',
        ownerEmail: 'owner@beta-prod.com',
        ownerPassword: 'Password123!',
        ownerFirstName: 'Bob',
        ownerLastName: 'Beta',
        plan: 'basic'
      });
    token2 = res2.body.data.tokens.accessToken;
    tenant2Id = res2.body.data.tenant._id;
  });

  describe('Categories Hierarchy', () => {
    let rootCategoryId: string;
    let subCategoryId: string;

    it('creates a root category', async () => {
      const res = await request(app)
        .post('/api/v1/products/categories')
        .set('Authorization', `Bearer ${token1}`)
        .send({
          name: 'Raw Metals',
          slug: 'raw-metals',
          description: 'Metal raw materials for stamping'
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Raw Metals');
      expect(res.body.data.level).toBe(0);
      rootCategoryId = res.body.data._id;
    });

    it('creates a nested subcategory referencing parent category', async () => {
      const res = await request(app)
        .post('/api/v1/products/categories')
        .set('Authorization', `Bearer ${token1}`)
        .send({
          name: 'Steel Alloys',
          slug: 'steel-alloys',
          parentId: rootCategoryId
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Steel Alloys');
      expect(res.body.data.parentId).toBe(rootCategoryId);
      expect(res.body.data.level).toBe(1);
      subCategoryId = res.body.data._id;
    });

    it('lists categories with parent/child relationships', async () => {
      const res = await request(app)
        .get('/api/v1/products/categories')
        .set('Authorization', `Bearer ${token1}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const names = res.body.data.map((c: any) => c.name);
      expect(names).toContain('Raw Metals');
      expect(names).toContain('Steel Alloys');
    });
  });

  describe('Products and Variants CRUD', () => {
    let createdProductId: string;
    let variantId: string;

    it('creates a product with initial variants in a single call', async () => {
      const res = await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${token1}`)
        .send({
          name: 'Steel Sheet 2mm',
          code: 'STL-SHT-2MM',
          description: 'Standard galvanized steel sheet 2mm',
          type: 'raw_material',
          baseUom: 'piece',
          minStock: 20,
          reorderPoint: 50,
          variants: [
            {
              sku: 'STL-2MM-100X200',
              barcode: '8901234567890',
              name: 'Steel Sheet 2mm 100x200cm',
              sellingPrice: 45.0,
              additionalCost: 0
            }
          ]
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.product.code).toBe('STL-SHT-2MM');
      expect(res.body.data.variants).toHaveLength(1);
      expect(res.body.data.variants[0].sku).toBe('STL-2MM-100X200');

      createdProductId = res.body.data.product._id;
      variantId = res.body.data.variants[0]._id;
    });

    it('prevents creating variant with duplicate SKU', async () => {
      const res = await request(app)
        .post('/api/v1/products/variants')
        .set('Authorization', `Bearer ${token1}`)
        .send({
          productId: createdProductId,
          sku: 'STL-2MM-100X200', // Duplicate SKU
          name: 'Duplicate Steel Sheet'
        })
        .expect(409);

      expect(res.body.success).toBe(false);
    });

    it('creates an additional variant for the product', async () => {
      const res = await request(app)
        .post('/api/v1/products/variants')
        .set('Authorization', `Bearer ${token1}`)
        .send({
          productId: createdProductId,
          sku: 'STL-2MM-150X300',
          barcode: '8901234567891',
          name: 'Steel Sheet 2mm 150x300cm',
          sellingPrice: 95.0
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.sku).toBe('STL-2MM-150X300');
    });

    it('gets product by ID populated with all variants', async () => {
      const res = await request(app)
        .get(`/api/v1/products/${createdProductId}`)
        .set('Authorization', `Bearer ${token1}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.product.code).toBe('STL-SHT-2MM');
      expect(res.body.data.variants.length).toBeGreaterThanOrEqual(2);
    });

    it('updates product metadata', async () => {
      const res = await request(app)
        .put(`/api/v1/products/${createdProductId}`)
        .set('Authorization', `Bearer ${token1}`)
        .send({
          description: 'Updated specification for galvanized sheet',
          reorderPoint: 75
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.reorderPoint).toBe(75);
    });
  });

  describe('UOM Conversions', () => {
    it('creates UOM conversion rules and lists them', async () => {
      const createRes = await request(app)
        .post('/api/v1/products/uom-conversions')
        .set('Authorization', `Bearer ${token1}`)
        .send({
          fromUom: 'pallet',
          toUom: 'carton',
          multiplier: 40,
          description: '1 pallet holds 40 cartons'
        })
        .expect(201);

      expect(createRes.body.success).toBe(true);
      expect(createRes.body.data.multiplier).toBe(40);

      const listRes = await request(app)
        .get('/api/v1/products/uom-conversions')
        .set('Authorization', `Bearer ${token1}`)
        .expect(200);

      expect(listRes.body.success).toBe(true);
      expect(listRes.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Tenant Isolation on Products', () => {
    it('ensures Tenant 2 cannot see or access Tenant 1 products', async () => {
      const res1 = await request(app)
        .get('/api/v1/products')
        .set('Authorization', `Bearer ${token1}`)
        .expect(200);

      const res2 = await request(app)
        .get('/api/v1/products')
        .set('Authorization', `Bearer ${token2}`)
        .expect(200);

      expect(res1.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res2.body.data).toHaveLength(0); // Tenant 2 has no products yet
    });
  });
});


import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ProductService } from '../services/product.service';
import { UomService } from '../services/uom.service';

const createCategorySchema = z.object({
  name: z.string().min(2).max(100),
  slug: z.string().min(2).max(50).regex(/^[a-z0-9_-]+$/, 'Slug must be lowercase alphanumeric with hyphens'),
  description: z.string().max(500).optional(),
  parentId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid parent category ID').optional().nullable()
});

const createProductSchema = z.object({
  name: z.string().min(2).max(150),
  code: z.string().min(2).max(50),
  description: z.string().max(1000).optional(),
  categoryId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional().nullable(),
  type: z.enum(['raw_material', 'semi_finished', 'finished_good', 'consumable', 'service']),
  baseUom: z.string().min(1).max(20),
  trackingMode: z.enum(['none', 'batch', 'serial']).optional(),
  valuationMethod: z.enum(['FIFO', 'WEIGHTED_AVERAGE']).optional(),
  minStock: z.number().min(0).optional(),
  maxStock: z.number().min(0).optional(),
  reorderPoint: z.number().min(0).optional(),
  shelfLifeDays: z.number().min(0).optional(),
  standardCost: z.number().min(0).optional(),
  taxClassId: z.string().optional(),
  images: z.array(z.string().url()).optional(),
  customFields: z.record(z.any()).optional(),
  variants: z.array(
    z.object({
      sku: z.string().min(2).max(50),
      barcode: z.string().optional(),
      name: z.string().min(1).max(150),
      attributes: z.record(z.string()).optional(),
      additionalCost: z.number().min(0).optional(),
      sellingPrice: z.number().min(0).optional(),
      weight: z.number().min(0).optional(),
      dimensions: z.object({
        length: z.number().optional(),
        width: z.number().optional(),
        height: z.number().optional(),
        unit: z.string().optional()
      }).optional()
    })
  ).optional()
});

const updateProductSchema = z.object({
  name: z.string().min(2).max(150).optional(),
  description: z.string().max(1000).optional(),
  categoryId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional().nullable(),
  minStock: z.number().min(0).optional(),
  maxStock: z.number().min(0).optional(),
  reorderPoint: z.number().min(0).optional(),
  shelfLifeDays: z.number().min(0).optional(),
  standardCost: z.number().min(0).optional(),
  taxClassId: z.string().optional(),
  images: z.array(z.string().url()).optional(),
  customFields: z.record(z.any()).optional(),
  isActive: z.boolean().optional()
});

const createVariantSchema = z.object({
  productId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  sku: z.string().min(2).max(50),
  barcode: z.string().optional(),
  name: z.string().min(1).max(150),
  attributes: z.record(z.string()).optional(),
  additionalCost: z.number().min(0).optional(),
  sellingPrice: z.number().min(0).optional(),
  weight: z.number().min(0).optional(),
  dimensions: z.object({
    length: z.number().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    unit: z.string().optional()
  }).optional()
});

const createUomConversionSchema = z.object({
  fromUom: z.string().min(1).max(20),
  toUom: z.string().min(1).max(20),
  multiplier: z.number().positive(),
  productId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  description: z.string().optional()
});

export class ProductController {
  constructor(
    private productService: ProductService = new ProductService(),
    private uomService: UomService = new UomService()
  ) {}

  // Categories
  createCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = createCategorySchema.parse(req.body);
      const category = await this.productService.createCategory(data);
      res.status(201).json({ success: true, data: category });
    } catch (error) {
      next(error);
    }
  };

  listCategories = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parentId = req.query.parentId as string | undefined;
      const search = req.query.search as string | undefined;
      const result = await this.productService.listCategories({ parentId, search });
      res.status(200).json({ success: true, data: result.categories, ...result });
    } catch (error) {
      next(error);
    }
  };

  getCategoryById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const category = await this.productService.getCategoryById(id);
      res.status(200).json({ success: true, data: category });
    } catch (error) {
      next(error);
    }
  };

  // Products
  createProduct = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = createProductSchema.parse(req.body);
      const result = await this.productService.createProduct(data as any);
      res.status(201).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  };

  listProducts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const categoryId = req.query.categoryId as string | undefined;
      const type = req.query.type as any;
      const search = req.query.search as string | undefined;
      const isActive = req.query.isActive !== undefined ? req.query.isActive === 'true' : undefined;
      const sortBy = (req.query.sortBy as string) || 'createdAt';
      const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';

      const result = await this.productService.listProducts(
        { categoryId, type, search, isActive },
        page,
        limit,
        sortBy,
        sortOrder
      );
      res.status(200).json({ success: true, data: result.products, ...result });
    } catch (error) {
      next(error);
    }
  };

  getProductById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const result = await this.productService.getProductById(id);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  };

  getProductByCode = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { code } = req.params;
      const result = await this.productService.getProductByCode(code);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  };

  updateProduct = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const data = updateProductSchema.parse(req.body);
      const updated = await this.productService.updateProduct(id, data as any);
      res.status(200).json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  };

  deleteProduct = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      await this.productService.deleteProduct(id);
      res.status(200).json({ success: true, message: 'Product successfully deleted' });
    } catch (error) {
      next(error);
    }
  };

  // Variants
  createVariant = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = createVariantSchema.parse(req.body);
      const variant = await this.productService.createVariant(data as any);
      res.status(201).json({ success: true, data: variant });
    } catch (error) {
      next(error);
    }
  };

  listVariants = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const productId = req.query.productId as string | undefined;
      const search = req.query.search as string | undefined;

      const result = await this.productService.listVariants({ productId, search }, page, limit);
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };

  getVariantById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const variant = await this.productService.getVariantById(id);
      res.status(200).json({ success: true, data: variant });
    } catch (error) {
      next(error);
    }
  };

  // UoM
  createUomConversion = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = createUomConversionSchema.parse(req.body);
      const conversion = await this.uomService.createConversion(data);
      res.status(201).json({ success: true, data: conversion });
    } catch (error) {
      next(error);
    }
  };

  listUomConversions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const productId = req.query.productId as string | undefined;
      const conversions = await this.uomService.listConversions(productId);
      res.status(200).json({ success: true, data: conversions });
    } catch (error) {
      next(error);
    }
  };

  deleteUomConversion = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      await this.uomService.deleteConversion(id);
      res.status(200).json({ success: true, message: 'Conversion deleted successfully' });
    } catch (error) {
      next(error);
    }
  };
}


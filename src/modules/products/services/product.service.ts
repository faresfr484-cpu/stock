import { ClientSession, Types } from 'mongoose';
import { CategoryRepository, CategoryFilter } from '../repositories/category.repository';
import { ProductRepository, ProductFilter } from '../repositories/product.repository';
import { ProductVariantRepository, VariantFilter } from '../repositories/product-variant.repository';
import { ICategory } from '../models/category.model';
import { IProduct, ProductType, TrackingMode, ProductValuationMethod } from '../models/product.model';
import { IProductVariant, IVariantDimensions } from '../models/product-variant.model';
import { ConflictError, NotFoundError, BadRequestError } from '../../../core/errors/app-error';

export interface CreateCategoryDTO {
  name: string;
  slug: string;
  description?: string;
  parentId?: string | null;
}

export interface CreateProductDTO {
  name: string;
  code: string;
  description?: string;
  categoryId?: string | null;
  type: ProductType;
  baseUom: string;
  trackingMode?: TrackingMode;
  valuationMethod?: ProductValuationMethod;
  minStock?: number;
  maxStock?: number;
  reorderPoint?: number;
  shelfLifeDays?: number;
  standardCost?: number;
  taxClassId?: string;
  images?: string[];
  customFields?: Record<string, any>;
  variants?: Array<{
    sku: string;
    barcode?: string;
    name: string;
    attributes?: Record<string, string>;
    additionalCost?: number;
    sellingPrice?: number;
    weight?: number;
    dimensions?: IVariantDimensions;
  }>;
}

export interface UpdateProductDTO {
  name?: string;
  description?: string;
  categoryId?: string | null;
  minStock?: number;
  maxStock?: number;
  reorderPoint?: number;
  shelfLifeDays?: number;
  standardCost?: number;
  taxClassId?: string;
  images?: string[];
  customFields?: Record<string, any>;
  isActive?: boolean;
}

export interface CreateVariantDTO {
  productId: string;
  sku: string;
  barcode?: string;
  name: string;
  attributes?: Record<string, string>;
  additionalCost?: number;
  sellingPrice?: number;
  weight?: number;
  dimensions?: IVariantDimensions;
}

export class ProductService {
  constructor(
    private categoryRepo: CategoryRepository = new CategoryRepository(),
    private productRepo: ProductRepository = new ProductRepository(),
    private variantRepo: ProductVariantRepository = new ProductVariantRepository()
  ) {}

  // ---------------- CATEGORIES ---------------- //
  async createCategory(dto: CreateCategoryDTO, session?: ClientSession): Promise<ICategory> {
    const existing = await this.categoryRepo.findBySlug(dto.slug, session);
    if (existing) {
      throw new ConflictError(`Category with slug '${dto.slug}' already exists`);
    }

    let path = `/${dto.slug.toLowerCase().trim()}`;
    let level = 0;

    if (dto.parentId) {
      const parent = await this.categoryRepo.findById(dto.parentId, session);
      if (!parent) {
        throw new NotFoundError(`Parent category '${dto.parentId}' not found`);
      }
      path = `${parent.path}/${dto.slug.toLowerCase().trim()}`;
      level = parent.level + 1;
    }

    return this.categoryRepo.create(
      {
        name: dto.name,
        slug: dto.slug.toLowerCase().trim(),
        description: dto.description,
        parentId: dto.parentId ? new Types.ObjectId(dto.parentId) : null,
        path,
        level,
        isDeleted: false
      },
      session
    );
  }

  async listCategories(filter: CategoryFilter = {}): Promise<{ categories: ICategory[]; total: number }> {
    return this.categoryRepo.findAll(filter, 0, 1000);
  }

  async getCategoryById(id: string): Promise<ICategory> {
    const cat = await this.categoryRepo.findById(id);
    if (!cat) throw new NotFoundError(`Category with id '${id}' not found`);
    return cat;
  }

  // ---------------- PRODUCTS ---------------- //
  async createProduct(dto: CreateProductDTO, session?: ClientSession): Promise<{ product: IProduct; variants: IProductVariant[] }> {
    const existing = await this.productRepo.findByCode(dto.code, session);
    if (existing) {
      throw new ConflictError(`Product with code '${dto.code}' already exists`);
    }

    if (dto.categoryId) {
      const category = await this.categoryRepo.findById(dto.categoryId, session);
      if (!category) {
        throw new NotFoundError(`Category with id '${dto.categoryId}' not found`);
      }
    }

    const product = await this.productRepo.create(
      {
        name: dto.name,
        code: dto.code.toUpperCase().trim(),
        description: dto.description,
        categoryId: dto.categoryId ? new Types.ObjectId(dto.categoryId) : null,
        type: dto.type,
        baseUom: dto.baseUom,
        trackingMode: dto.trackingMode || 'none',
        valuationMethod: dto.valuationMethod || 'FIFO',
        minStock: dto.minStock ?? 0,
        maxStock: dto.maxStock ?? 0,
        reorderPoint: dto.reorderPoint ?? 0,
        shelfLifeDays: dto.shelfLifeDays,
        standardCost: dto.standardCost ?? 0,
        taxClassId: dto.taxClassId,
        images: dto.images || [],
        customFields: dto.customFields || {},
        isActive: true,
        isDeleted: false
      },
      session
    );

    const createdVariants: IProductVariant[] = [];

    // If variants were provided in the payload, create them
    if (dto.variants && dto.variants.length > 0) {
      for (const v of dto.variants) {
        const variant = await this.createVariant(
          {
            ...v,
            productId: product._id.toString()
          },
          session
        );
        createdVariants.push(variant);
      }
    } else {
      // Create a default base variant
      const defaultVariant = await this.createVariant(
        {
          productId: product._id.toString(),
          sku: `${product.code}-DEF`,
          name: product.name,
          additionalCost: 0,
          sellingPrice: product.standardCost * 1.5,
          attributes: {}
        },
        session
      );
      createdVariants.push(defaultVariant);
    }

    return { product, variants: createdVariants };
  }

  async getProductById(id: string): Promise<{ product: IProduct; variants: IProductVariant[] }> {
    const product = await this.productRepo.findById(id);
    if (!product) {
      throw new NotFoundError(`Product with id '${id}' not found`);
    }

    const variants = await this.variantRepo.findByProductId(id);
    return { product, variants };
  }

  async getProductByCode(code: string): Promise<{ product: IProduct; variants: IProductVariant[] }> {
    const product = await this.productRepo.findByCode(code);
    if (!product) {
      throw new NotFoundError(`Product with code '${code}' not found`);
    }

    const variants = await this.variantRepo.findByProductId(product._id.toString());
    return { product, variants };
  }

  async listProducts(
    filter: ProductFilter,
    page: number = 1,
    limit: number = 20,
    sortBy: string = 'createdAt',
    sortOrder: 'asc' | 'desc' = 'desc'
  ): Promise<{ products: IProduct[]; total: number; page: number; totalPages: number }> {
    const skip = (page - 1) * limit;
    const { products, total } = await this.productRepo.findAll(filter, skip, limit, sortBy, sortOrder);
    return {
      products,
      total,
      page,
      totalPages: Math.ceil(total / limit)
    };
  }

  async updateProduct(id: string, dto: UpdateProductDTO): Promise<IProduct> {
    if (dto.categoryId) {
      const category = await this.categoryRepo.findById(dto.categoryId);
      if (!category) {
        throw new NotFoundError(`Category with id '${dto.categoryId}' not found`);
      }
    }

    const updateData: Partial<IProduct> = { ...dto } as any;
    if (dto.categoryId !== undefined) {
      updateData.categoryId = dto.categoryId ? new Types.ObjectId(dto.categoryId) : null;
    }

    const updated = await this.productRepo.update(id, updateData);
    if (!updated) {
      throw new NotFoundError(`Product with id '${id}' not found`);
    }
    return updated;
  }

  async deleteProduct(id: string): Promise<void> {
    const product = await this.productRepo.findById(id);
    if (!product) {
      throw new NotFoundError(`Product with id '${id}' not found`);
    }

    await this.productRepo.softDelete(id);
    const variants = await this.variantRepo.findByProductId(id);
    for (const v of variants) {
      await this.variantRepo.softDelete(v._id.toString());
    }
  }

  // ---------------- VARIANTS ---------------- //
  async createVariant(dto: CreateVariantDTO, session?: ClientSession): Promise<IProductVariant> {
    const existingSku = await this.variantRepo.findBySku(dto.sku, session);
    if (existingSku) {
      throw new ConflictError(`Variant SKU '${dto.sku}' already exists`);
    }

    if (dto.barcode) {
      const existingBarcode = await this.variantRepo.findByBarcode(dto.barcode, session);
      if (existingBarcode) {
        throw new ConflictError(`Variant barcode '${dto.barcode}' already registered`);
      }
    }

    return this.variantRepo.create(
      {
        productId: new Types.ObjectId(dto.productId),
        sku: dto.sku.toUpperCase().trim(),
        barcode: dto.barcode ? dto.barcode.trim() : undefined,
        name: dto.name,
        attributes: dto.attributes || {},
        additionalCost: dto.additionalCost ?? 0,
        sellingPrice: dto.sellingPrice ?? 0,
        weight: dto.weight,
        dimensions: dto.dimensions,
        isActive: true,
        isDeleted: false
      },
      session
    );
  }

  async getVariantById(id: string): Promise<IProductVariant> {
    const variant = await this.variantRepo.findById(id);
    if (!variant) {
      throw new NotFoundError(`Product Variant with id '${id}' not found`);
    }
    return variant;
  }

  async getVariantBySku(sku: string): Promise<IProductVariant> {
    const variant = await this.variantRepo.findBySku(sku);
    if (!variant) {
      throw new NotFoundError(`Product Variant with SKU '${sku}' not found`);
    }
    return variant;
  }

  async listVariants(
    filter: VariantFilter,
    page: number = 1,
    limit: number = 20
  ): Promise<{ variants: IProductVariant[]; total: number; page: number; totalPages: number }> {
    const skip = (page - 1) * limit;
    const { variants, total } = await this.variantRepo.findAll(filter, skip, limit);
    return {
      variants,
      total,
      page,
      totalPages: Math.ceil(total / limit)
    };
  }

  async updateVariant(id: string, updateData: Partial<IProductVariant>): Promise<IProductVariant> {
    const updated = await this.variantRepo.update(id, updateData);
    if (!updated) {
      throw new NotFoundError(`Product Variant with id '${id}' not found`);
    }
    return updated;
  }

  async deleteVariant(id: string): Promise<void> {
    const variant = await this.variantRepo.findById(id);
    if (!variant) {
      throw new NotFoundError(`Product Variant with id '${id}' not found`);
    }
    await this.variantRepo.softDelete(id);
  }
}


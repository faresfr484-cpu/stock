import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface IVariantDimensions {
  length?: number;
  width?: number;
  height?: number;
  unit?: string; // cm, mm, inch
}

export interface IProductVariant extends Document {
  tenantId: Types.ObjectId;
  productId: Types.ObjectId;
  sku: string;
  barcode?: string;
  name: string;
  attributes: Record<string, string>;
  additionalCost: number;
  sellingPrice: number;
  weight?: number; // in kg
  dimensions?: IVariantDimensions;
  isActive: boolean;
  isDeleted: boolean;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const productVariantSchema = new Schema<IProductVariant>(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true
    },
    sku: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    barcode: {
      type: String,
      trim: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    attributes: {
      type: Map,
      of: String,
      default: () => ({})
    },
    additionalCost: {
      type: Number,
      default: 0,
      min: 0
    },
    sellingPrice: {
      type: Number,
      default: 0,
      min: 0
    },
    weight: {
      type: Number,
      min: 0
    },
    dimensions: {
      length: { type: Number },
      width: { type: Number },
      height: { type: Number },
      unit: { type: String, default: 'cm' }
    },
    isActive: {
      type: Boolean,
      default: true
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    }
  },
  {
    timestamps: true
  }
);

productVariantSchema.plugin(multiTenancyPlugin);

// Compound indexes
productVariantSchema.index({ tenantId: 1, sku: 1 }, { unique: true });
productVariantSchema.index(
  { tenantId: 1, barcode: 1 },
  { unique: true, partialFilterExpression: { barcode: { $type: 'string' } } }
);
productVariantSchema.index({ tenantId: 1, productId: 1, isDeleted: 1 });
productVariantSchema.index({ tenantId: 1, name: 'text', sku: 'text', barcode: 'text' });

export const ProductVariantModel = model<IProductVariant>('ProductVariant', productVariantSchema);


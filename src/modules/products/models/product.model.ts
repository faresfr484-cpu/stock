import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type ProductType = 'raw_material' | 'semi_finished' | 'finished_good' | 'consumable' | 'service';
export type TrackingMode = 'none' | 'batch' | 'serial';
export type ProductValuationMethod = 'FIFO' | 'WEIGHTED_AVERAGE';

export interface IProduct extends Document {
  tenantId: Types.ObjectId;
  name: string;
  code: string;
  description?: string;
  categoryId?: Types.ObjectId | null;
  type: ProductType;
  baseUom: string; // e.g. 'pcs', 'kg', 'meter', 'liter'
  trackingMode: TrackingMode;
  valuationMethod: ProductValuationMethod;
  minStock: number;
  maxStock: number;
  reorderPoint: number;
  shelfLifeDays?: number;
  standardCost: number;
  taxClassId?: string;
  images: string[];
  customFields?: Record<string, any>;
  isActive: boolean;
  isDeleted: boolean;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new Schema<IProduct>(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    description: {
      type: String,
      trim: true
    },
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: 'Category',
      default: null
    },
    type: {
      type: String,
      enum: ['raw_material', 'semi_finished', 'finished_good', 'consumable', 'service'],
      required: true
    },
    baseUom: {
      type: String,
      required: true,
      trim: true,
      default: 'pcs'
    },
    trackingMode: {
      type: String,
      enum: ['none', 'batch', 'serial'],
      default: 'none'
    },
    valuationMethod: {
      type: String,
      enum: ['FIFO', 'WEIGHTED_AVERAGE'],
      default: 'FIFO'
    },
    minStock: {
      type: Number,
      default: 0,
      min: 0
    },
    maxStock: {
      type: Number,
      default: 0,
      min: 0
    },
    reorderPoint: {
      type: Number,
      default: 0,
      min: 0
    },
    shelfLifeDays: {
      type: Number,
      min: 0
    },
    standardCost: {
      type: Number,
      default: 0,
      min: 0
    },
    taxClassId: {
      type: String
    },
    images: {
      type: [String],
      default: []
    },
    customFields: {
      type: Map,
      of: Schema.Types.Mixed,
      default: () => ({})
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

productSchema.plugin(multiTenancyPlugin);

// Compound indexes
productSchema.index({ tenantId: 1, code: 1 }, { unique: true });
productSchema.index({ tenantId: 1, categoryId: 1 });
productSchema.index({ tenantId: 1, type: 1 });
productSchema.index({ tenantId: 1, isDeleted: 1 });
productSchema.index({ tenantId: 1, name: 'text', code: 'text', description: 'text' });

export const ProductModel = model<IProduct>('Product', productSchema);


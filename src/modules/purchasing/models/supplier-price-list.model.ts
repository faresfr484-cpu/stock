import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface ISupplierPriceList extends Document {
  tenantId: Types.ObjectId;
  supplierId: Types.ObjectId;
  productVariantId: Types.ObjectId;
  supplierProductCode?: string;
  unitPrice: number;
  currency: string;
  minOrderQty: number;
  leadTimeDays?: number;
  validFrom: Date;
  validTo?: Date;
  isActive: boolean;
  notes?: string;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const supplierPriceListSchema = new Schema<ISupplierPriceList>(
  {
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: true,
      index: true
    },
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true,
      index: true
    },
    supplierProductCode: {
      type: String,
      trim: true
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0
    },
    currency: {
      type: String,
      default: 'USD',
      trim: true,
      uppercase: true
    },
    minOrderQty: {
      type: Number,
      default: 1,
      min: 0.0001
    },
    leadTimeDays: {
      type: Number,
      min: 0
    },
    validFrom: {
      type: Date,
      default: Date.now
    },
    validTo: {
      type: Date
    },
    isActive: {
      type: Boolean,
      default: true
    },
    notes: {
      type: String,
      trim: true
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

supplierPriceListSchema.plugin(multiTenancyPlugin);

// Compound indexes
supplierPriceListSchema.index(
  { tenantId: 1, supplierId: 1, productVariantId: 1, minOrderQty: 1 },
  { unique: true }
);
supplierPriceListSchema.index({ tenantId: 1, productVariantId: 1, unitPrice: 1 });

export const SupplierPriceListModel = model<ISupplierPriceList>(
  'SupplierPriceList',
  supplierPriceListSchema
);


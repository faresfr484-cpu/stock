import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface IBatch extends Document {
  tenantId: Types.ObjectId;
  batchNumber: string;
  productVariantId: Types.ObjectId;
  mfgDate?: Date;
  expiryDate?: Date;
  supplierId?: Types.ObjectId | null;
  supplierBatchNumber?: string;
  isQuarantined: boolean;
  quarantineReason?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const batchSchema = new Schema<IBatch>(
  {
    batchNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true,
      index: true
    },
    mfgDate: {
      type: Date
    },
    expiryDate: {
      type: Date,
      index: true
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      default: null
    },
    supplierBatchNumber: {
      type: String,
      trim: true
    },
    isQuarantined: {
      type: Boolean,
      default: false,
      index: true
    },
    quarantineReason: {
      type: String,
      trim: true
    },
    notes: {
      type: String,
      trim: true
    }
  },
  {
    timestamps: true
  }
);

batchSchema.plugin(multiTenancyPlugin);

// Compound indexes
batchSchema.index({ tenantId: 1, productVariantId: 1, batchNumber: 1 }, { unique: true });
batchSchema.index({ tenantId: 1, productVariantId: 1, isQuarantined: 1, expiryDate: 1 });

export const BatchModel = model<IBatch>('Batch', batchSchema);


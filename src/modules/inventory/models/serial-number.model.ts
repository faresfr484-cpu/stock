import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type SerialNumberStatus = 'in_stock' | 'reserved' | 'issued' | 'scrapped';

export interface ISerialNumber extends Document {
  tenantId: Types.ObjectId;
  serialNumber: string;
  productVariantId: Types.ObjectId;
  status: SerialNumberStatus;
  warehouseId?: Types.ObjectId | null;
  locationId?: Types.ObjectId | null;
  currentMovementId?: Types.ObjectId | null;
  warrantyEnd?: Date | null;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const serialNumberSchema = new Schema<ISerialNumber>(
  {
    serialNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true
    },
    status: {
      type: String,
      enum: ['in_stock', 'reserved', 'issued', 'scrapped'],
      required: true,
      default: 'in_stock'
    },
    warehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null
    },
    locationId: {
      type: Schema.Types.ObjectId,
      ref: 'WarehouseLocation',
      default: null
    },
    currentMovementId: {
      type: Schema.Types.ObjectId,
      ref: 'StockMovement',
      default: null
    },
    warrantyEnd: {
      type: Date,
      default: null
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

serialNumberSchema.plugin(multiTenancyPlugin);

// Compound unique index per tenant
serialNumberSchema.index({ tenantId: 1, serialNumber: 1 }, { unique: true });
// Query index for lookups by product and status
serialNumberSchema.index({ tenantId: 1, productVariantId: 1, status: 1 });

export const SerialNumberModel = model<ISerialNumber>('SerialNumber', serialNumberSchema);

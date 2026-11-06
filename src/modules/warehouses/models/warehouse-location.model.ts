import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type LocationType = 'standard' | 'receiving' | 'dispatch' | 'quarantine' | 'scrap';

export interface IWarehouseLocation extends Document {
  tenantId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  code: string; // e.g. "A-01-R02-B03"
  zone?: string;
  aisle?: string;
  rack?: string;
  bin?: string;
  type: LocationType;
  maxVolume?: number; // m3
  maxWeight?: number; // kg
  isActive: boolean;
  isDeleted: boolean;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const locationSchema = new Schema<IWarehouseLocation>(
  {
    warehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true,
      index: true
    },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    zone: {
      type: String,
      trim: true
    },
    aisle: {
      type: String,
      trim: true
    },
    rack: {
      type: String,
      trim: true
    },
    bin: {
      type: String,
      trim: true
    },
    type: {
      type: String,
      enum: ['standard', 'receiving', 'dispatch', 'quarantine', 'scrap'],
      default: 'standard'
    },
    maxVolume: {
      type: Number,
      min: 0
    },
    maxWeight: {
      type: Number,
      min: 0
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

locationSchema.plugin(multiTenancyPlugin);

// Compound indexes
locationSchema.index({ tenantId: 1, warehouseId: 1, code: 1 }, { unique: true });
locationSchema.index({ tenantId: 1, type: 1 });
locationSchema.index({ tenantId: 1, isDeleted: 1 });

export const WarehouseLocationModel = model<IWarehouseLocation>('WarehouseLocation', locationSchema);


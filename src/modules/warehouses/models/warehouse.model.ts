import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface IWarehouse extends Document {
  tenantId: Types.ObjectId;
  name: string;
  code: string;
  address?: string;
  departmentId?: Types.ObjectId | null;
  capacitySqFt?: number;
  managerUserId?: Types.ObjectId | null;
  isActive: boolean;
  isDeleted: boolean;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const warehouseSchema = new Schema<IWarehouse>(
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
    address: {
      type: String,
      trim: true
    },
    departmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      default: null
    },
    capacitySqFt: {
      type: Number,
      min: 0
    },
    managerUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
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

warehouseSchema.plugin(multiTenancyPlugin);

// Compound indexes
warehouseSchema.index({ tenantId: 1, code: 1 }, { unique: true });
warehouseSchema.index({ tenantId: 1, departmentId: 1 });
warehouseSchema.index({ tenantId: 1, isDeleted: 1 });
warehouseSchema.index({ tenantId: 1, name: 'text', code: 'text' });

export const WarehouseModel = model<IWarehouse>('Warehouse', warehouseSchema);


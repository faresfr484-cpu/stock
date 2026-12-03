import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type WorkCenterStatus = 'active' | 'maintenance' | 'inactive';

export interface IWorkCenter extends Document {
  tenantId: Types.ObjectId;
  code: string;
  name: string;
  departmentId?: Types.ObjectId | null;
  capacityPerHour: number;
  costPerHour: number;
  status: WorkCenterStatus;
  notes?: string;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const workCenterSchema = new Schema<IWorkCenter>(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    departmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      default: null
    },
    capacityPerHour: {
      type: Number,
      required: true,
      min: 0.1
    },
    costPerHour: {
      type: Number,
      required: true,
      min: 0
    },
    status: {
      type: String,
      enum: ['active', 'maintenance', 'inactive'],
      default: 'active',
      index: true
    },
    notes: {
      type: String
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

workCenterSchema.plugin(multiTenancyPlugin);

workCenterSchema.index({ tenantId: 1, code: 1 }, { unique: true });
workCenterSchema.index({ tenantId: 1, status: 1 });

export const WorkCenterModel = model<IWorkCenter>('WorkCenter', workCenterSchema);


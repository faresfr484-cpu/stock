import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface IDepartment extends Document {
  tenantId: Types.ObjectId;
  name: string;
  code: string;
  description?: string;
  managerUserId?: Types.ObjectId;
  isSystemDefault: boolean;
  isDeleted: boolean;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export const DEFAULT_DEPARTMENTS = [
  { name: 'Raw Materials Store', code: 'RAW_STORE', description: 'Storage and intake of incoming raw components' },
  { name: 'Production', code: 'PRODUCTION', description: 'Assembly lines and manufacturing floors' },
  { name: 'Finished Goods Store', code: 'FG_STORE', description: 'Packaging and outgoing inventory dispatch' },
  { name: 'Sales', code: 'SALES', description: 'Customer relations, quotations, and sales fulfillment' },
  { name: 'Purchasing', code: 'PURCHASING', description: 'Vendor coordination, procurement requests, and POs' },
  { name: 'Accounting', code: 'ACCOUNTING', description: 'Financial ledgers, payables, receivables, and taxes' },
  { name: 'Maintenance', code: 'MAINTENANCE', description: 'Machine uptime, preventive schedules, and repairs' },
  { name: 'HR', code: 'HR', description: 'Personnel, shifts, attendance, and workforce planning' },
  { name: 'Quality', code: 'QUALITY', description: 'Inspections, QA testing, and non-conformance management' }
];

const departmentSchema = new Schema<IDepartment>(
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
    managerUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    isSystemDefault: {
      type: Boolean,
      default: false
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

departmentSchema.plugin(multiTenancyPlugin);

// Compound indexes
departmentSchema.index({ tenantId: 1, code: 1 }, { unique: true });
departmentSchema.index({ tenantId: 1, isDeleted: 1 });
departmentSchema.index({ tenantId: 1, name: 'text', code: 'text' });

export const DepartmentModel = model<IDepartment>('Department', departmentSchema);


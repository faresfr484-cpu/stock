import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface ISupplierContact {
  name: string;
  email?: string;
  phone?: string;
  role?: string;
}

export interface ISupplierAddress {
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

export interface ISupplierScore {
  onTimeDeliveryRate: number; // percentage (0 - 100)
  qualityPassRate: number;    // percentage (0 - 100)
  overallScore: number;       // percentage (0 - 100)
  totalReceiptsCount: number;
}

export interface ISupplier extends Document {
  tenantId: Types.ObjectId;
  name: string;
  code: string;
  email: string;
  phone?: string;
  address?: ISupplierAddress;
  contactPerson?: ISupplierContact;
  taxId?: string;
  currency: string;
  paymentTerms: string;
  leadTimeDays?: number;
  rating: number; // 1 to 5
  score: ISupplierScore;
  isActive: boolean;
  isDeleted: boolean;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const supplierContactSchema = new Schema<ISupplierContact>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    role: { type: String, trim: true }
  },
  { _id: false }
);

const supplierAddressSchema = new Schema<ISupplierAddress>(
  {
    street: { type: String, trim: true },
    city: { type: String, trim: true },
    state: { type: String, trim: true },
    postalCode: { type: String, trim: true },
    country: { type: String, trim: true, default: 'US' }
  },
  { _id: false }
);

const supplierScoreSchema = new Schema<ISupplierScore>(
  {
    onTimeDeliveryRate: { type: Number, default: 100, min: 0, max: 100 },
    qualityPassRate: { type: Number, default: 100, min: 0, max: 100 },
    overallScore: { type: Number, default: 100, min: 0, max: 100 },
    totalReceiptsCount: { type: Number, default: 0, min: 0 }
  },
  { _id: false }
);

const supplierSchema = new Schema<ISupplier>(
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
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },
    phone: {
      type: String,
      trim: true
    },
    address: {
      type: supplierAddressSchema
    },
    contactPerson: {
      type: supplierContactSchema
    },
    taxId: {
      type: String,
      trim: true
    },
    currency: {
      type: String,
      default: 'USD',
      trim: true,
      uppercase: true
    },
    paymentTerms: {
      type: String,
      default: 'Net 30',
      trim: true
    },
    leadTimeDays: {
      type: Number,
      default: 7,
      min: 0
    },
    rating: {
      type: Number,
      default: 5,
      min: 1,
      max: 5
    },
    score: {
      type: supplierScoreSchema,
      default: () => ({
        onTimeDeliveryRate: 100,
        qualityPassRate: 100,
        overallScore: 100,
        totalReceiptsCount: 0
      })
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

supplierSchema.plugin(multiTenancyPlugin);

// Compound indexes
supplierSchema.index({ tenantId: 1, code: 1 }, { unique: true });
supplierSchema.index({ tenantId: 1, isDeleted: 1 });
supplierSchema.index({ tenantId: 1, name: 'text', code: 'text', email: 'text' });

export const SupplierModel = model<ISupplier>('Supplier', supplierSchema);


import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface ICustomerContact {
  name?: string;
  email?: string;
  phone?: string;
  role?: string;
}

export interface ICustomerAddress {
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

export interface ICustomer extends Document {
  tenantId: Types.ObjectId;
  name: string;
  code: string;
  email?: string;
  phone?: string;
  contactPerson?: ICustomerContact;
  billingAddress?: ICustomerAddress;
  shippingAddress?: ICustomerAddress;
  currency: string;
  paymentTerms: string;
  creditLimit: number;
  currentOutstandingBalance: number;
  allowBackorder: boolean;
  priceTier: 'standard' | 'wholesale' | 'vip';
  isActive: boolean;
  isDeleted: boolean;
  notes?: string;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const customerSchema = new Schema<ICustomer>(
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
      trim: true,
      lowercase: true
    },
    phone: {
      type: String,
      trim: true
    },
    contactPerson: {
      name: { type: String, trim: true },
      email: { type: String, trim: true, lowercase: true },
      phone: { type: String, trim: true },
      role: { type: String, trim: true }
    },
    billingAddress: {
      street: { type: String },
      city: { type: String },
      state: { type: String },
      postalCode: { type: String },
      country: { type: String }
    },
    shippingAddress: {
      street: { type: String },
      city: { type: String },
      state: { type: String },
      postalCode: { type: String },
      country: { type: String }
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true
    },
    paymentTerms: {
      type: String,
      default: 'Net 30'
    },
    creditLimit: {
      type: Number,
      default: 0, // 0 = unlimited
      min: 0
    },
    currentOutstandingBalance: {
      type: Number,
      default: 0
    },
    allowBackorder: {
      type: Boolean,
      default: false
    },
    priceTier: {
      type: String,
      enum: ['standard', 'wholesale', 'vip'],
      default: 'standard'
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

customerSchema.plugin(multiTenancyPlugin);

// Compound indexes
customerSchema.index({ tenantId: 1, code: 1 }, { unique: true });
customerSchema.index({ tenantId: 1, isActive: 1, isDeleted: 1 });
customerSchema.index({ tenantId: 1, name: 'text', code: 'text', email: 'text' });

export const CustomerModel = model<ICustomer>('Customer', customerSchema);

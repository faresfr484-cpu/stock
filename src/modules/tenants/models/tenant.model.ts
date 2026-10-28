import { Schema, model, Document } from 'mongoose';

export type TenantPlan = 'basic' | 'pro' | 'enterprise';
export type TenantStatus = 'active' | 'suspended' | 'trial';
export type ValuationMethod = 'FIFO' | 'WEIGHTED_AVERAGE';

export interface ITenantLimits {
  maxUsers: number;
  maxWarehouses: number;
  maxProducts: number;
}

export interface ITenantSettings {
  currency: string;
  taxRate: number;
  valuationMethod: ValuationMethod;
  fiscalYearStart: string;
  timezone: string;
  language: 'en' | 'ar';
}

export interface ITenantFeatureFlags {
  enableHr: boolean;
  enableMaintenance: boolean;
  enableAccounting: boolean;
  enableManufacturing: boolean;
  enableQuality: boolean;
}

export interface ITenant extends Document {
  name: string;
  code: string;
  plan: TenantPlan;
  limits: ITenantLimits;
  status: TenantStatus;
  settings: ITenantSettings;
  featureFlags: ITenantFeatureFlags;
  createdAt: Date;
  updatedAt: Date;
}

export const PLAN_LIMITS: Record<TenantPlan, ITenantLimits> = {
  basic: {
    maxUsers: 5,
    maxWarehouses: 2,
    maxProducts: 200
  },
  pro: {
    maxUsers: 50,
    maxWarehouses: 10,
    maxProducts: 5000
  },
  enterprise: {
    maxUsers: 1000,
    maxWarehouses: 100,
    maxProducts: 50000
  }
};

const tenantSchema = new Schema<ITenant>(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true
    },
    plan: {
      type: String,
      enum: ['basic', 'pro', 'enterprise'],
      default: 'basic'
    },
    limits: {
      maxUsers: { type: Number, default: 5 },
      maxWarehouses: { type: Number, default: 2 },
      maxProducts: { type: Number, default: 200 }
    },
    status: {
      type: String,
      enum: ['active', 'suspended', 'trial'],
      default: 'active',
      index: true
    },
    settings: {
      currency: { type: String, default: 'USD' },
      taxRate: { type: Number, default: 0 },
      valuationMethod: { type: String, enum: ['FIFO', 'WEIGHTED_AVERAGE'], default: 'FIFO' },
      fiscalYearStart: { type: String, default: '01-01' },
      timezone: { type: String, default: 'UTC' },
      language: { type: String, enum: ['en', 'ar'], default: 'en' }
    },
    featureFlags: {
      enableHr: { type: Boolean, default: false },
      enableMaintenance: { type: Boolean, default: true },
      enableAccounting: { type: Boolean, default: true },
      enableManufacturing: { type: Boolean, default: true },
      enableQuality: { type: Boolean, default: true }
    }
  },
  {
    timestamps: true
  }
);

export const TenantModel = model<ITenant>('Tenant', tenantSchema);


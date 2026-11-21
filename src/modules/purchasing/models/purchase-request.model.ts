import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type PurchaseRequestStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'converted_to_po';

export type PurchaseRequestPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface IPurchaseRequestItem {
  productVariantId: Types.ObjectId;
  requestedQty: number;
  estimatedUnitCost?: number;
  notes?: string;
}

export interface IPurchaseRequest extends Document {
  tenantId: Types.ObjectId;
  requestNumber: string;
  departmentId: Types.ObjectId;
  requestedBy: Types.ObjectId;
  status: PurchaseRequestStatus;
  priority: PurchaseRequestPriority;
  requiredDate: Date;
  items: IPurchaseRequestItem[];
  approvalNotes?: string;
  approvedBy?: Types.ObjectId | null;
  approvedAt?: Date | null;
  rejectionReason?: string;
  convertedPurchaseOrderId?: Types.ObjectId | null;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const purchaseRequestItemSchema = new Schema<IPurchaseRequestItem>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true
    },
    requestedQty: {
      type: Number,
      required: true,
      min: 0.0001
    },
    estimatedUnitCost: {
      type: Number,
      min: 0
    },
    notes: {
      type: String,
      trim: true
    }
  },
  { _id: false }
);

const purchaseRequestSchema = new Schema<IPurchaseRequest>(
  {
    requestNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    departmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      required: true,
      index: true
    },
    requestedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: ['draft', 'pending_approval', 'approved', 'rejected', 'converted_to_po'],
      default: 'draft',
      index: true
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium'
    },
    requiredDate: {
      type: Date,
      required: true
    },
    items: {
      type: [purchaseRequestItemSchema],
      required: true,
      validate: [(v: any[]) => v.length > 0, 'Purchase request must contain at least one item']
    },
    approvalNotes: {
      type: String,
      trim: true
    },
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    approvedAt: {
      type: Date,
      default: null
    },
    rejectionReason: {
      type: String,
      trim: true
    },
    convertedPurchaseOrderId: {
      type: Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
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

purchaseRequestSchema.plugin(multiTenancyPlugin);

// Compound indexes
purchaseRequestSchema.index({ tenantId: 1, requestNumber: 1 }, { unique: true });
purchaseRequestSchema.index({ tenantId: 1, status: 1 });
purchaseRequestSchema.index({ tenantId: 1, departmentId: 1, createdAt: -1 });

export const PurchaseRequestModel = model<IPurchaseRequest>(
  'PurchaseRequest',
  purchaseRequestSchema
);


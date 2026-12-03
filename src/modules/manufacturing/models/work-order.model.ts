import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type WorkOrderStatus = 'planned' | 'in_progress' | 'completed' | 'cancelled';

export interface IWorkOrder extends Document {
  tenantId: Types.ObjectId;
  orderNumber: string;
  productVariantId: Types.ObjectId;
  bomId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  salesOrderId?: Types.ObjectId | null;
  plannedQuantity: number;
  actualProducedQuantity: number;
  scrapQuantity: number;
  status: WorkOrderStatus;
  scheduledStartDate: Date;
  scheduledEndDate: Date;
  actualStartDate?: Date;
  actualCompletedDate?: Date;
  unitCost: number;
  totalMaterialCost: number;
  totalLaborOverheadCost: number;
  totalCost: number;
  stockMovementIds: Types.ObjectId[];
  notes?: string;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const workOrderSchema = new Schema<IWorkOrder>(
  {
    orderNumber: {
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
    bomId: {
      type: Schema.Types.ObjectId,
      ref: 'BillOfMaterials',
      required: true,
      index: true
    },
    warehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true
    },
    salesOrderId: {
      type: Schema.Types.ObjectId,
      ref: 'SalesOrder',
      default: null
    },
    plannedQuantity: {
      type: Number,
      required: true,
      min: 1
    },
    actualProducedQuantity: {
      type: Number,
      default: 0,
      min: 0
    },
    scrapQuantity: {
      type: Number,
      default: 0,
      min: 0
    },
    status: {
      type: String,
      enum: ['planned', 'in_progress', 'completed', 'cancelled'],
      default: 'planned',
      index: true
    },
    scheduledStartDate: {
      type: Date,
      required: true
    },
    scheduledEndDate: {
      type: Date,
      required: true
    },
    actualStartDate: {
      type: Date
    },
    actualCompletedDate: {
      type: Date
    },
    unitCost: {
      type: Number,
      default: 0,
      min: 0
    },
    totalMaterialCost: {
      type: Number,
      default: 0,
      min: 0
    },
    totalLaborOverheadCost: {
      type: Number,
      default: 0,
      min: 0
    },
    totalCost: {
      type: Number,
      default: 0,
      min: 0
    },
    stockMovementIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'StockMovement'
      }
    ],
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

workOrderSchema.plugin(multiTenancyPlugin);

workOrderSchema.index({ tenantId: 1, orderNumber: 1 }, { unique: true });
workOrderSchema.index({ tenantId: 1, status: 1 });
workOrderSchema.index({ tenantId: 1, productVariantId: 1 });

export const WorkOrderModel = model<IWorkOrder>('WorkOrder', workOrderSchema);


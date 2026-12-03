import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface IBOMItem {
  productVariantId: Types.ObjectId;
  quantity: number; // component quantity per unit of parent
  scrapFactorPercent: number; // e.g. 2 for 2%
  unitCost: number;
  notes?: string;
}

export interface IBOMOperation {
  workCenterId: Types.ObjectId;
  operationName: string;
  sequence: number;
  setupTimeMinutes: number;
  runTimeMinutesPerUnit: number;
}

export interface IBillOfMaterials extends Document {
  tenantId: Types.ObjectId;
  bomNumber: string;
  productVariantId: Types.ObjectId;
  name: string;
  version: number;
  isActive: boolean;
  items: IBOMItem[];
  operations: IBOMOperation[];
  totalMaterialCost: number;
  totalLaborOverheadCost: number;
  totalUnitCost: number;
  notes?: string;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const bomItemSchema = new Schema<IBOMItem>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true
    },
    quantity: {
      type: Number,
      required: true,
      min: 0.0001
    },
    scrapFactorPercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    unitCost: {
      type: Number,
      required: true,
      min: 0
    },
    notes: {
      type: String
    }
  },
  { _id: false }
);

const bomOperationSchema = new Schema<IBOMOperation>(
  {
    workCenterId: {
      type: Schema.Types.ObjectId,
      ref: 'WorkCenter',
      required: true
    },
    operationName: {
      type: String,
      required: true,
      trim: true
    },
    sequence: {
      type: Number,
      required: true,
      min: 1
    },
    setupTimeMinutes: {
      type: Number,
      default: 0,
      min: 0
    },
    runTimeMinutesPerUnit: {
      type: Number,
      required: true,
      min: 0
    }
  },
  { _id: false }
);

const billOfMaterialsSchema = new Schema<IBillOfMaterials>(
  {
    bomNumber: {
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
    name: {
      type: String,
      required: true,
      trim: true
    },
    version: {
      type: Number,
      default: 1,
      min: 1
    },
    isActive: {
      type: Boolean,
      default: true
    },
    items: {
      type: [bomItemSchema],
      required: true
    },
    operations: {
      type: [bomOperationSchema],
      default: []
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
    totalUnitCost: {
      type: Number,
      default: 0,
      min: 0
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

billOfMaterialsSchema.plugin(multiTenancyPlugin);

billOfMaterialsSchema.index({ tenantId: 1, bomNumber: 1 }, { unique: true });
billOfMaterialsSchema.index({ tenantId: 1, productVariantId: 1, version: 1 });

export const BillOfMaterialsModel = model<IBillOfMaterials>('BillOfMaterials', billOfMaterialsSchema);


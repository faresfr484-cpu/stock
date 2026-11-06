import { Schema, model, Document, Model, Types } from 'mongoose';

export interface ISequenceCounter extends Document {
  tenantId: Types.ObjectId;
  name: string;
  seq: number;
}

export interface ISequenceCounterModel extends Model<ISequenceCounter> {
  nextVal(tenantId: string, name: string): Promise<number>;
}

const sequenceCounterSchema = new Schema<ISequenceCounter, ISequenceCounterModel>({
  tenantId: {
    type: Schema.Types.ObjectId,
    required: true,
    index: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  seq: {
    type: Number,
    default: 0
  }
});

// Compound unique index — no multiTenancyPlugin (bypass for system use)
sequenceCounterSchema.index({ tenantId: 1, name: 1 }, { unique: true });

sequenceCounterSchema.statics.nextVal = async function (
  tenantId: string,
  name: string
): Promise<number> {
  const doc = await this.findOneAndUpdate(
    { tenantId: new Types.ObjectId(tenantId), name },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  return doc!.seq as number;
};

export const SequenceCounterModel = model<ISequenceCounter, ISequenceCounterModel>(
  'SequenceCounter',
  sequenceCounterSchema
);

import { ClientSession, Types } from 'mongoose';
import { CostLayerModel, ICostLayer } from '../models/cost-layer.model';

export class CostLayerRepository {
  async createLayer(
    data: Partial<ICostLayer>,
    session?: ClientSession
  ): Promise<ICostLayer> {
    const [layer] = await CostLayerModel.create([data], { session });
    return layer;
  }

  async getActiveLayers(
    variantId: string,
    warehouseId: string,
    session?: ClientSession
  ): Promise<ICostLayer[]> {
    return CostLayerModel.find(
      {
        productVariantId: new Types.ObjectId(variantId),
        warehouseId: new Types.ObjectId(warehouseId),
        isExhausted: false
      },
      null,
      { session }
    ).sort({ receivedAt: 1 });
  }

  async depleteLayer(
    layerId: string,
    qty: number,
    session?: ClientSession
  ): Promise<ICostLayer> {
    const updated = await CostLayerModel.findByIdAndUpdate(
      new Types.ObjectId(layerId),
      { $inc: { remainingQuantity: -qty } },
      { new: true, session }
    );

    if (!updated) {
      throw new Error(`Cost layer ${layerId} not found`);
    }

    // Mark as exhausted if remaining quantity has reached zero or below
    if (updated.remainingQuantity <= 0) {
      await CostLayerModel.findByIdAndUpdate(
        new Types.ObjectId(layerId),
        { $set: { isExhausted: true, remainingQuantity: 0 } },
        { session }
      );
      updated.isExhausted = true;
      updated.remainingQuantity = 0;
    }

    return updated;
  }
}

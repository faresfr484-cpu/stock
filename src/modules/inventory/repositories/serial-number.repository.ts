import { ClientSession, Types } from 'mongoose';
import { SerialNumberModel, ISerialNumber, SerialNumberStatus } from '../models/serial-number.model';

export class SerialNumberRepository {
  async create(
    data: Partial<ISerialNumber>,
    session?: ClientSession
  ): Promise<ISerialNumber> {
    const [serial] = await SerialNumberModel.create([data], { session });
    return serial;
  }

  async findBySerialNumber(serialNumber: string): Promise<ISerialNumber | null> {
    return SerialNumberModel.findOne({ serialNumber: serialNumber.toUpperCase() });
  }

  async findByProductAndStatus(
    variantId: string,
    status?: SerialNumberStatus
  ): Promise<ISerialNumber[]> {
    const query: Record<string, any> = {
      productVariantId: new Types.ObjectId(variantId)
    };
    if (status) {
      query.status = status;
    }
    return SerialNumberModel.find(query);
  }

  async updateStatus(
    serialNumber: string,
    status: SerialNumberStatus,
    warehouseId?: string | null,
    locationId?: string | null,
    movementId?: string | null,
    session?: ClientSession
  ): Promise<ISerialNumber | null> {
    const update: Record<string, any> = { status };

    if (warehouseId !== undefined) {
      update.warehouseId = warehouseId ? new Types.ObjectId(warehouseId) : null;
    }
    if (locationId !== undefined) {
      update.locationId = locationId ? new Types.ObjectId(locationId) : null;
    }
    if (movementId !== undefined) {
      update.currentMovementId = movementId ? new Types.ObjectId(movementId) : null;
    }

    return SerialNumberModel.findOneAndUpdate(
      { serialNumber: serialNumber.toUpperCase() },
      { $set: update },
      { new: true, session }
    );
  }

  async list(
    filters: { variantId?: string; status?: SerialNumberStatus },
    page: number = 1,
    limit: number = 20
  ): Promise<{ data: ISerialNumber[]; total: number; page: number; limit: number }> {
    const query: Record<string, any> = {};

    if (filters.variantId) {
      query.productVariantId = new Types.ObjectId(filters.variantId);
    }
    if (filters.status) {
      query.status = filters.status;
    }

    const skip = (page - 1) * limit;
    const [total, data] = await Promise.all([
      SerialNumberModel.countDocuments(query),
      SerialNumberModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit)
    ]);

    return { data, total, page, limit };
  }
}

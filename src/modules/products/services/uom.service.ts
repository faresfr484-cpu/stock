import { ClientSession } from 'mongoose';
import { UomConversionRepository } from '../repositories/uom-conversion.repository';
import { IUomConversion } from '../models/uom-conversion.model';
import { BadRequestError, NotFoundError } from '../../../core/errors/app-error';

export interface CreateUomConversionDTO {
  fromUom: string;
  toUom: string;
  multiplier: number;
  productId?: string;
  description?: string;
}

export class UomService {
  constructor(private uomRepo: UomConversionRepository = new UomConversionRepository()) {}

  async createConversion(dto: CreateUomConversionDTO, session?: ClientSession): Promise<IUomConversion> {
    if (dto.fromUom.toLowerCase().trim() === dto.toUom.toLowerCase().trim()) {
      throw new BadRequestError('fromUom and toUom cannot be the same unit');
    }

    if (dto.multiplier <= 0) {
      throw new BadRequestError('Conversion multiplier must be greater than zero');
    }

    return this.uomRepo.create(
      {
        fromUom: dto.fromUom.toLowerCase().trim(),
        toUom: dto.toUom.toLowerCase().trim(),
        multiplier: dto.multiplier,
        productId: dto.productId as any,
        description: dto.description,
        isSystem: false
      },
      session
    );
  }

  async convertQuantity(
    quantity: number,
    fromUom: string,
    toUom: string,
    productId?: string
  ): Promise<number> {
    const from = fromUom.toLowerCase().trim();
    const to = toUom.toLowerCase().trim();

    if (from === to) {
      return quantity;
    }

    // Direct check: from -> to
    const direct = await this.uomRepo.findConversion(from, to, productId);
    if (direct) {
      return quantity * direct.multiplier;
    }

    // Inverse check: to -> from
    const inverse = await this.uomRepo.findConversion(to, from, productId);
    if (inverse) {
      return quantity / inverse.multiplier;
    }

    throw new NotFoundError(
      `No unit conversion found between '${fromUom}' and '${toUom}'${productId ? ` for product ${productId}` : ''}`
    );
  }

  async listConversions(productId?: string): Promise<IUomConversion[]> {
    return this.uomRepo.findAll(productId);
  }

  async deleteConversion(id: string): Promise<void> {
    const deleted = await this.uomRepo.delete(id);
    if (!deleted) {
      throw new NotFoundError(`UoM Conversion with id '${id}' not found`);
    }
  }
}


import { UomService } from '../../src/modules/products/services/uom.service';
import { BadRequestError, NotFoundError } from '../../src/core/errors/app-error';

describe('UOM Conversion Service Unit Tests', () => {
  let mockUomRepo: any;
  let uomService: UomService;

  beforeEach(() => {
    mockUomRepo = {
      create: jest.fn().mockImplementation(data => Promise.resolve({ _id: 'conv1', ...data })),
      findConversion: jest.fn(),
      findAll: jest.fn(),
      delete: jest.fn()
    };
    uomService = new UomService(mockUomRepo);
  });

  describe('createConversion', () => {
    it('creates a valid conversion rule', async () => {
      const result = await uomService.createConversion({
        fromUom: 'CARTON',
        toUom: 'PIECE',
        multiplier: 24,
        description: '1 carton contains 24 pieces'
      });

      expect(mockUomRepo.create).toHaveBeenCalledWith(
        {
          fromUom: 'carton',
          toUom: 'piece',
          multiplier: 24,
          productId: undefined,
          description: '1 carton contains 24 pieces',
          isSystem: false
        },
        undefined
      );
      expect(result.multiplier).toBe(24);
    });

    it('rejects same unit for fromUom and toUom', async () => {
      await expect(
        uomService.createConversion({
          fromUom: 'kg',
          toUom: 'KG',
          multiplier: 1
        })
      ).rejects.toThrow(BadRequestError);
    });

    it('rejects zero or negative multipliers', async () => {
      await expect(
        uomService.createConversion({
          fromUom: 'box',
          toUom: 'piece',
          multiplier: 0
        })
      ).rejects.toThrow(BadRequestError);

      await expect(
        uomService.createConversion({
          fromUom: 'box',
          toUom: 'piece',
          multiplier: -5
        })
      ).rejects.toThrow(BadRequestError);
    });
  });

  describe('convertQuantity', () => {
    it('returns same quantity when fromUom equals toUom (case insensitive)', async () => {
      const result = await uomService.convertQuantity(15, 'PIECE', 'piece');
      expect(result).toBe(15);
      expect(mockUomRepo.findConversion).not.toHaveBeenCalled();
    });

    it('converts direct conversion (e.g. 5 cartons -> 60 pieces with multiplier 12)', async () => {
      mockUomRepo.findConversion.mockResolvedValueOnce({
        fromUom: 'carton',
        toUom: 'piece',
        multiplier: 12
      });

      const converted = await uomService.convertQuantity(5, 'carton', 'piece');
      expect(converted).toBe(60);
      expect(mockUomRepo.findConversion).toHaveBeenCalledWith('carton', 'piece', undefined);
    });

    it('converts inverse conversion (e.g. 36 pieces -> 3 cartons with multiplier 12)', async () => {
      // Direct lookup fails
      mockUomRepo.findConversion.mockResolvedValueOnce(null);
      // Inverse lookup succeeds (carton -> piece = 12)
      mockUomRepo.findConversion.mockResolvedValueOnce({
        fromUom: 'carton',
        toUom: 'piece',
        multiplier: 12
      });

      const converted = await uomService.convertQuantity(36, 'piece', 'carton');
      expect(converted).toBe(3);
      expect(mockUomRepo.findConversion).toHaveBeenNthCalledWith(1, 'piece', 'carton', undefined);
      expect(mockUomRepo.findConversion).toHaveBeenNthCalledWith(2, 'carton', 'piece', undefined);
    });

    it('throws NotFoundError if no direct or inverse conversion exists', async () => {
      mockUomRepo.findConversion.mockResolvedValue(null);

      await expect(
        uomService.convertQuantity(10, 'meter', 'kilogram')
      ).rejects.toThrow(NotFoundError);
    });
  });
});


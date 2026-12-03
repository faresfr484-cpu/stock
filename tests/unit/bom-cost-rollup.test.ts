/**
 * Unit tests for BOM cost rollup logic.
 *
 * Tests the pure calculation functions used by ManufacturingService.createBOM()
 * to compute totalMaterialCost, totalLaborOverheadCost, and totalUnitCost.
 */

// ---- Pure cost calculation helpers (extracted for unit testing) ----

/**
 * Computes total material cost for all BOM items.
 * grossQty = quantity × (1 + scrapFactorPercent / 100)
 * itemCost = grossQty × unitCost
 */
function calcMaterialCost(
  items: Array<{ quantity: number; scrapFactorPercent: number; unitCost: number }>
): number {
  return items.reduce((acc, item) => {
    const grossQty = item.quantity * (1 + item.scrapFactorPercent / 100);
    return acc + grossQty * item.unitCost;
  }, 0);
}

/**
 * Computes total labor / overhead cost for all BOM operations.
 * operationCost = (runTimeMinutesPerUnit / 60) × costPerHour
 */
function calcLaborCost(
  operations: Array<{ runTimeMinutesPerUnit: number; costPerHour: number }>
): number {
  return operations.reduce((acc, op) => {
    return acc + (op.runTimeMinutesPerUnit / 60) * op.costPerHour;
  }, 0);
}

// -------------------------------------------------------------------

describe('BOM Cost Rollup Unit Tests', () => {
  describe('calcMaterialCost', () => {
    it('calculates zero cost for empty items array', () => {
      expect(calcMaterialCost([])).toBe(0);
    });

    it('calculates exact cost with zero scrap factor', () => {
      const items = [{ quantity: 5, scrapFactorPercent: 0, unitCost: 12.0 }];
      // 5 × 1.00 × 12 = 60.00
      expect(calcMaterialCost(items)).toBeCloseTo(60.0, 5);
    });

    it('applies scrap factor correctly (2%)', () => {
      const items = [{ quantity: 5, scrapFactorPercent: 2, unitCost: 12.0 }];
      // 5 × 1.02 × 12 = 61.20
      expect(calcMaterialCost(items)).toBeCloseTo(61.2, 5);
    });

    it('applies scrap factor correctly (10%)', () => {
      const items = [{ quantity: 10, scrapFactorPercent: 10, unitCost: 20.0 }];
      // 10 × 1.10 × 20 = 220.00
      expect(calcMaterialCost(items)).toBeCloseTo(220.0, 5);
    });

    it('handles 100% scrap factor (doubles the material)', () => {
      const items = [{ quantity: 4, scrapFactorPercent: 100, unitCost: 5.0 }];
      // 4 × 2.00 × 5 = 40.00
      expect(calcMaterialCost(items)).toBeCloseTo(40.0, 5);
    });

    it('accumulates multiple items correctly', () => {
      const items = [
        { quantity: 5, scrapFactorPercent: 2, unitCost: 12.0 },  // 61.20
        { quantity: 2, scrapFactorPercent: 5, unitCost: 30.0 },  // 2 × 1.05 × 30 = 63.00
        { quantity: 1, scrapFactorPercent: 0, unitCost: 50.0 }   // 50.00
      ];
      // Total = 61.20 + 63.00 + 50.00 = 174.20
      expect(calcMaterialCost(items)).toBeCloseTo(174.2, 5);
    });

    it('handles fractional quantities', () => {
      const items = [{ quantity: 0.5, scrapFactorPercent: 4, unitCost: 100.0 }];
      // 0.5 × 1.04 × 100 = 52.00
      expect(calcMaterialCost(items)).toBeCloseTo(52.0, 5);
    });
  });

  describe('calcLaborCost', () => {
    it('returns zero for empty operations array', () => {
      expect(calcLaborCost([])).toBe(0);
    });

    it('calculates labor cost for a 30-minute operation at $60/hr', () => {
      const ops = [{ runTimeMinutesPerUnit: 30, costPerHour: 60.0 }];
      // 0.5 hr × 60 = 30.00
      expect(calcLaborCost(ops)).toBeCloseTo(30.0, 5);
    });

    it('calculates labor cost for a 15-minute operation at $45/hr', () => {
      const ops = [{ runTimeMinutesPerUnit: 15, costPerHour: 45.0 }];
      // 0.25 hr × 45 = 11.25
      expect(calcLaborCost(ops)).toBeCloseTo(11.25, 5);
    });

    it('calculates labor for 60-minute operation (exactly 1 hour)', () => {
      const ops = [{ runTimeMinutesPerUnit: 60, costPerHour: 80.0 }];
      // 1.00 hr × 80 = 80.00
      expect(calcLaborCost(ops)).toBeCloseTo(80.0, 5);
    });

    it('accumulates multiple operations correctly', () => {
      const ops = [
        { runTimeMinutesPerUnit: 30, costPerHour: 60.0 }, // 30.00
        { runTimeMinutesPerUnit: 20, costPerHour: 90.0 }, // 30.00
        { runTimeMinutesPerUnit: 45, costPerHour: 40.0 }  // 30.00
      ];
      // Total = 30 + 30 + 30 = 90.00
      expect(calcLaborCost(ops)).toBeCloseTo(90.0, 5);
    });

    it('handles fractional minutes correctly', () => {
      const ops = [{ runTimeMinutesPerUnit: 1, costPerHour: 60.0 }];
      // 1/60 hr × 60 = 1.00
      expect(calcLaborCost(ops)).toBeCloseTo(1.0, 5);
    });
  });

  describe('Total unit cost = material + labor', () => {
    it('computes total unit cost for steel frame BOM', () => {
      const items = [{ quantity: 5, scrapFactorPercent: 2, unitCost: 12.0 }];
      const ops = [{ runTimeMinutesPerUnit: 30, costPerHour: 50.0 }];

      const materialCost = calcMaterialCost(items); // 61.20
      const laborCost = calcLaborCost(ops);         // 25.00
      const totalUnitCost = materialCost + laborCost;

      expect(materialCost).toBeCloseTo(61.2, 1);
      expect(laborCost).toBeCloseTo(25.0, 1);
      expect(totalUnitCost).toBeCloseTo(86.2, 1);
    });

    it('computes correctly when there are no operations (pure material BOM)', () => {
      const items = [
        { quantity: 3, scrapFactorPercent: 0, unitCost: 10.0 }, // 30.00
        { quantity: 2, scrapFactorPercent: 0, unitCost: 5.0 }   // 10.00
      ];
      const ops: Array<{ runTimeMinutesPerUnit: number; costPerHour: number }> = [];

      const materialCost = calcMaterialCost(items); // 40.00
      const laborCost = calcLaborCost(ops);         // 0.00
      const totalUnitCost = materialCost + laborCost;

      expect(totalUnitCost).toBeCloseTo(40.0, 5);
    });

    it('computes correctly when there are no material items (pure service BOM)', () => {
      const items: Array<{ quantity: number; scrapFactorPercent: number; unitCost: number }> = [];
      const ops = [{ runTimeMinutesPerUnit: 60, costPerHour: 100.0 }]; // 100.00

      const materialCost = calcMaterialCost(items); // 0.00
      const laborCost = calcLaborCost(ops);         // 100.00
      const totalUnitCost = materialCost + laborCost;

      expect(totalUnitCost).toBeCloseTo(100.0, 5);
    });
  });
});


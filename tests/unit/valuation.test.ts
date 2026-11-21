describe('Valuation Unit Tests (FIFO & Weighted Average)', () => {
  // Pure helper functions replicating valuation algorithms
  function calculateWACost(
    oldQty: number,
    oldCost: number,
    newQty: number,
    newCost: number
  ): number {
    if (oldQty === 0) return newCost;
    return (oldQty * oldCost + newQty * newCost) / (oldQty + newQty);
  }

  interface CostLayerSimple {
    id: string;
    remainingQuantity: number;
    unitCost: number;
    isExhausted: boolean;
  }

  function depleteLayersFIFO(
    layers: CostLayerSimple[],
    qtyToIssue: number
  ): {
    depleted: Array<{ id: string; qty: number; unitCost: number }>;
    remainingLayers: CostLayerSimple[];
    totalCOGS: number;
    unitCost: number;
  } {
    let remainingToDeplete = qtyToIssue;
    let totalCOGS = 0;
    const depleted: Array<{ id: string; qty: number; unitCost: number }> = [];

    const updatedLayers = layers.map(layer => ({ ...layer }));

    for (const layer of updatedLayers) {
      if (remainingToDeplete <= 0) break;
      if (layer.isExhausted || layer.remainingQuantity <= 0) continue;

      const take = Math.min(remainingToDeplete, layer.remainingQuantity);
      layer.remainingQuantity -= take;
      if (layer.remainingQuantity === 0) {
        layer.isExhausted = true;
      }

      totalCOGS += take * layer.unitCost;
      depleted.push({ id: layer.id, qty: take, unitCost: layer.unitCost });
      remainingToDeplete -= take;
    }

    if (remainingToDeplete > 0) {
      throw new Error('Insufficient stock in FIFO cost layers');
    }

    return {
      depleted,
      remainingLayers: updatedLayers,
      totalCOGS,
      unitCost: totalCOGS / qtyToIssue
    };
  }

  describe('Weighted Average Cost Calculation', () => {
    it('sets cost to new receipt cost when initial quantity is 0', () => {
      const cost = calculateWACost(0, 0, 10, 5.0);
      expect(cost).toBe(5.0);
    });

    it('correctly calculates moving weighted average across multiple receipts', () => {
      // 10 units @ $5 = $50
      let qty = 10;
      let cost = 5.0;

      // Receive 10 more @ $7 = $70. Total 20 units, $120. Avg = $6.00
      cost = calculateWACost(qty, cost, 10, 7.0);
      qty += 10;
      expect(cost).toBe(6.0);

      // Receive 30 more @ $10 = $300. Total 50 units, $420. Avg = $8.40
      cost = calculateWACost(qty, cost, 30, 10.0);
      qty += 30;
      expect(cost).toBeCloseTo(8.4, 2);
    });

    it('handles fractional costs and quantities accurately', () => {
      const cost = calculateWACost(15.5, 4.25, 24.5, 5.1);
      const expected = (15.5 * 4.25 + 24.5 * 5.1) / (15.5 + 24.5);
      expect(cost).toBeCloseTo(expected, 4);
    });
  });

  describe('FIFO Layer Depletion Logic', () => {
    it('depletes oldest layer first and calculates exact COGS', () => {
      const layers: CostLayerSimple[] = [
        { id: 'L1', remainingQuantity: 5, unitCost: 10, isExhausted: false },
        { id: 'L2', remainingQuantity: 10, unitCost: 15, isExhausted: false },
        { id: 'L3', remainingQuantity: 20, unitCost: 20, isExhausted: false }
      ];

      // Issue 7 units: 5 from L1 @ 10 ($50) + 2 from L2 @ 15 ($30) = $80 total COGS
      const result = depleteLayersFIFO(layers, 7);

      expect(result.totalCOGS).toBe(80);
      expect(result.unitCost).toBeCloseTo(80 / 7, 4);
      expect(result.depleted).toHaveLength(2);
      expect(result.depleted[0]).toEqual({ id: 'L1', qty: 5, unitCost: 10 });
      expect(result.depleted[1]).toEqual({ id: 'L2', qty: 2, unitCost: 15 });

      // L1 should be exhausted, L2 has 8 remaining, L3 untouched
      expect(result.remainingLayers[0].isExhausted).toBe(true);
      expect(result.remainingLayers[0].remainingQuantity).toBe(0);
      expect(result.remainingLayers[1].isExhausted).toBe(false);
      expect(result.remainingLayers[1].remainingQuantity).toBe(8);
      expect(result.remainingLayers[2].remainingQuantity).toBe(20);
    });

    it('handles exact layer depletion cleanly', () => {
      const layers: CostLayerSimple[] = [
        { id: 'L1', remainingQuantity: 10, unitCost: 12, isExhausted: false },
        { id: 'L2', remainingQuantity: 15, unitCost: 14, isExhausted: false }
      ];

      const result = depleteLayersFIFO(layers, 10);
      expect(result.totalCOGS).toBe(120);
      expect(result.remainingLayers[0].isExhausted).toBe(true);
      expect(result.remainingLayers[0].remainingQuantity).toBe(0);
      expect(result.remainingLayers[1].remainingQuantity).toBe(15);
    });

    it('throws error when issuing more than total available quantity in layers', () => {
      const layers: CostLayerSimple[] = [
        { id: 'L1', remainingQuantity: 5, unitCost: 10, isExhausted: false }
      ];

      expect(() => depleteLayersFIFO(layers, 10)).toThrow('Insufficient stock in FIFO cost layers');
    });
  });
});


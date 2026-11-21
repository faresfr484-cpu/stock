describe('Three-Way Matching Unit Tests', () => {
  interface MatchInput {
    poQty: number;
    poPrice: number;
    grnQty: number;
    invQty: number;
    invPrice: number;
  }

  function calculate3WayMatch(item: MatchInput, tolerancePrice: number = 0.01): {
    qtyVariance: number;
    priceVariance: number;
    status: 'matched' | 'quantity_variance' | 'price_variance';
  } {
    const qtyVariance = item.invQty - item.grnQty;
    const priceVariance = item.invPrice - item.poPrice;

    if (Math.abs(qtyVariance) > 0.0001 && item.invQty > item.grnQty) {
      return { qtyVariance, priceVariance, status: 'quantity_variance' };
    }

    if (Math.abs(priceVariance) > tolerancePrice && item.invPrice > item.poPrice) {
      return { qtyVariance, priceVariance, status: 'price_variance' };
    }

    return { qtyVariance, priceVariance, status: 'matched' };
  }

  it('reports status "matched" when PO, GRN, and Invoice values align perfectly', () => {
    const result = calculate3WayMatch({
      poQty: 100,
      poPrice: 25.5,
      grnQty: 100,
      invQty: 100,
      invPrice: 25.5
    });

    expect(result.status).toBe('matched');
    expect(result.qtyVariance).toBe(0);
    expect(result.priceVariance).toBe(0);
  });

  it('tolerates partial billing when invoice quantity is less than or equal to received quantity', () => {
    // Ordered 100, received 100, supplier invoices 50 now (partial invoice)
    const result = calculate3WayMatch({
      poQty: 100,
      poPrice: 10.0,
      grnQty: 100,
      invQty: 50,
      invPrice: 10.0
    });

    expect(result.status).toBe('matched');
    expect(result.qtyVariance).toBe(-50);
  });

  it('detects "quantity_variance" when invoiced quantity exceeds received quantity', () => {
    // Ordered 100, received only 80, but supplier billed for 100
    const result = calculate3WayMatch({
      poQty: 100,
      poPrice: 15.0,
      grnQty: 80,
      invQty: 100,
      invPrice: 15.0
    });

    expect(result.status).toBe('quantity_variance');
    expect(result.qtyVariance).toBe(20);
  });

  it('detects "price_variance" when invoiced unit price exceeds purchase order price', () => {
    // Ordered @ $50.00, received 10, but billed @ $55.00
    const result = calculate3WayMatch({
      poQty: 10,
      poPrice: 50.0,
      grnQty: 10,
      invQty: 10,
      invPrice: 55.0
    });

    expect(result.status).toBe('price_variance');
    expect(result.priceVariance).toBe(5.0);
  });

  it('respects price tolerance threshold (e.g. within 1 cent rounding differences)', () => {
    const result = calculate3WayMatch(
      {
        poQty: 10,
        poPrice: 33.33,
        grnQty: 10,
        invQty: 10,
        invPrice: 33.338
      },
      0.01 // 1 cent tolerance
    );

    expect(result.status).toBe('matched');
  });
});


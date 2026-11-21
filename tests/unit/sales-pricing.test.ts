describe('Sales Pricing & Discounts Unit Tests', () => {
  it('calculates discounted item subtotal, tax amount, and line total correctly', () => {
    const quantity = 10;
    const unitPrice = 100;
    const discountPercent = 10; // 10%
    const taxRate = 5; // 5%

    const rawSubtotal = quantity * unitPrice; // 1000
    const discountAmount = rawSubtotal * (discountPercent / 100); // 100
    const discountedSubtotal = rawSubtotal - discountAmount; // 900
    const taxAmount = discountedSubtotal * (taxRate / 100); // 45
    const lineTotal = discountedSubtotal + taxAmount; // 945

    expect(rawSubtotal).toBe(1000);
    expect(discountAmount).toBe(100);
    expect(discountedSubtotal).toBe(900);
    expect(taxAmount).toBe(45);
    expect(lineTotal).toBe(945);
  });

  it('evaluates tiered pricing based on order quantity threshold', () => {
    const priceTiers = [
      { minOrderQty: 1, unitPrice: 20 },
      { minOrderQty: 50, unitPrice: 18 },
      { minOrderQty: 200, unitPrice: 15 }
    ];

    const getPriceForQty = (qty: number) => {
      const eligible = priceTiers
        .filter(t => t.minOrderQty <= qty)
        .sort((a, b) => b.minOrderQty - a.minOrderQty);
      return eligible[0].unitPrice;
    };

    expect(getPriceForQty(10)).toBe(20);
    expect(getPriceForQty(50)).toBe(18);
    expect(getPriceForQty(75)).toBe(18);
    expect(getPriceForQty(200)).toBe(15);
    expect(getPriceForQty(500)).toBe(15);
  });

  it('evaluates customer-specific pricing over default price', () => {
    const defaultSellingPrice = 50;
    const customerSpecificAgreement = {
      customerId: 'CUST-001',
      unitPrice: 42
    };

    const resolvePrice = (customerId: string) => {
      if (customerId === customerSpecificAgreement.customerId) {
        return customerSpecificAgreement.unitPrice;
      }
      return defaultSellingPrice;
    };

    expect(resolvePrice('CUST-001')).toBe(42);
    expect(resolvePrice('CUST-OTHER')).toBe(50);
  });
});


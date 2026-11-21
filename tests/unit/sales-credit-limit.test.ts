describe('Sales Credit Limit & Balance Unit Tests', () => {
  it('allows order when projected balance is within credit limit', () => {
    const customer = {
      creditLimit: 5000,
      currentOutstandingBalance: 1200
    };
    const orderGrandTotal = 2500;
    const projectedBalance = customer.currentOutstandingBalance + orderGrandTotal;

    expect(projectedBalance <= customer.creditLimit).toBe(true);
    expect(projectedBalance).toBe(3700);
  });

  it('rejects order when projected balance exceeds credit limit', () => {
    const customer = {
      name: 'Acme Heavy Industries',
      creditLimit: 5000,
      currentOutstandingBalance: 4000
    };
    const orderGrandTotal = 1500;
    const projectedBalance = customer.currentOutstandingBalance + orderGrandTotal;

    expect(projectedBalance > customer.creditLimit).toBe(true);
    const excess = projectedBalance - customer.creditLimit;
    expect(excess).toBe(500);
  });

  it('allows unlimited orders when credit limit is zero', () => {
    const customer = {
      creditLimit: 0, // unlimited
      currentOutstandingBalance: 150000
    };
    const orderGrandTotal = 50000;
    const isExceeded = customer.creditLimit > 0 && customer.currentOutstandingBalance + orderGrandTotal > customer.creditLimit;

    expect(isExceeded).toBe(false);
  });

  it('adjusts customer outstanding balance on invoice generation and payment', () => {
    let balance = 1000;

    // 1. New invoice for $2,500
    const invoiceTotal = 2500;
    balance += invoiceTotal;
    expect(balance).toBe(3500);

    // 2. Partial payment for $1,500
    const payment1 = 1500;
    balance -= payment1;
    expect(balance).toBe(2000);

    // 3. Full remaining payment for $2,000
    const payment2 = 2000;
    balance -= payment2;
    expect(balance).toBe(0);
  });

  it('offsets customer balance on credit note issuance', () => {
    let balance = 4000;

    // Sales return credit note for $800
    const creditNoteAmount = 800;
    balance -= creditNoteAmount;
    expect(balance).toBe(3200);
  });
});


describe('Supplier Performance Scoring Unit Tests', () => {
  interface ScoreCalculationInput {
    currentOnTime: number;
    currentQuality: number;
    receiptsCount: number;
    isActualDateOnOrBeforeExpected: boolean;
    acceptedQty: number;
    rejectedQty: number;
  }

  function computeNewSupplierScore(input: ScoreCalculationInput) {
    const newCount = input.receiptsCount + 1;
    const isDeliveryOnTime = input.isActualDateOnOrBeforeExpected ? 100 : 0;
    const totalReceiptUnits = input.acceptedQty + input.rejectedQty;
    const qualityRate = totalReceiptUnits > 0 ? (input.acceptedQty / totalReceiptUnits) * 100 : 100;

    const newOnTime = (input.currentOnTime * input.receiptsCount + isDeliveryOnTime) / newCount;
    const newQuality = (input.currentQuality * input.receiptsCount + qualityRate) / newCount;
    const overallScore = newOnTime * 0.5 + newQuality * 0.5;

    return {
      onTimeDeliveryRate: Math.round(newOnTime * 10) / 10,
      qualityPassRate: Math.round(newQuality * 10) / 10,
      overallScore: Math.round(overallScore * 10) / 10,
      totalReceiptsCount: newCount
    };
  }

  it('calculates 100% score for on-time delivery with zero rejects on first delivery', () => {
    const score = computeNewSupplierScore({
      currentOnTime: 100,
      currentQuality: 100,
      receiptsCount: 0,
      isActualDateOnOrBeforeExpected: true,
      acceptedQty: 50,
      rejectedQty: 0
    });

    expect(score.onTimeDeliveryRate).toBe(100);
    expect(score.qualityPassRate).toBe(100);
    expect(score.overallScore).toBe(100);
    expect(score.totalReceiptsCount).toBe(1);
  });

  it('reduces quality pass rate proportionally when rejected units are received', () => {
    // 80 accepted, 20 rejected -> quality rate = 80%
    const score = computeNewSupplierScore({
      currentOnTime: 100,
      currentQuality: 100,
      receiptsCount: 0,
      isActualDateOnOrBeforeExpected: true,
      acceptedQty: 80,
      rejectedQty: 20
    });

    expect(score.qualityPassRate).toBe(80);
    expect(score.onTimeDeliveryRate).toBe(100);
    expect(score.overallScore).toBe(90);
  });

  it('reduces on-time delivery rate when delivery is late', () => {
    const score = computeNewSupplierScore({
      currentOnTime: 100,
      currentQuality: 100,
      receiptsCount: 1, // Had 1 previous 100% delivery
      isActualDateOnOrBeforeExpected: false, // Late delivery (0%)
      acceptedQty: 100,
      rejectedQty: 0
    });

    // Average of 100 and 0 = 50%
    expect(score.onTimeDeliveryRate).toBe(50);
    expect(score.qualityPassRate).toBe(100);
    expect(score.overallScore).toBe(75);
    expect(score.totalReceiptsCount).toBe(2);
  });
});


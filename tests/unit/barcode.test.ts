import { BarcodeService } from '../../src/modules/barcode/barcode.service';
import { BadRequestError } from '../../src/core/errors/app-error';

describe('BarcodeService Unit Tests', () => {
  const barcodeService = new BarcodeService();

  describe('generateCode128', () => {
    it('generates a valid PNG buffer for Code128', async () => {
      const buffer = await barcodeService.generateCode128('SKU-TEST-001', 'png');
      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(buffer.length).toBeGreaterThan(100);
      // PNG header check: 0x89, 'P', 'N', 'G'
      expect(buffer[0]).toBe(0x89);
      expect(buffer[1]).toBe(0x50);
      expect(buffer[2]).toBe(0x4e);
      expect(buffer[3]).toBe(0x47);
    });

    it('generates a valid SVG buffer for Code128', async () => {
      const buffer = await barcodeService.generateCode128('SKU-TEST-001', 'svg');
      const svgString = buffer.toString('utf-8');
      expect(svgString).toContain('<svg');
      expect(svgString).toContain('</svg>');
    });

    it('throws BadRequestError for empty text', async () => {
      await expect(barcodeService.generateCode128('', 'png')).rejects.toThrow(BadRequestError);
    });
  });

  describe('generateEAN13', () => {
    it('generates a valid EAN-13 barcode buffer for 12 digits', async () => {
      const buffer = await barcodeService.generateEAN13('123456789012', 'png');
      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(buffer.length).toBeGreaterThan(100);
      expect(buffer[0]).toBe(0x89);
    });

    it('rejects input with fewer than 12 digits', async () => {
      await expect(barcodeService.generateEAN13('12345', 'png')).rejects.toThrow(BadRequestError);
    });
  });

  describe('generateQR', () => {
    it('generates a valid PNG QR code buffer', async () => {
      const payload = JSON.stringify({ type: 'batch', id: 'batch_123' });
      const buffer = await barcodeService.generateQR(payload, 'png');
      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(buffer.length).toBeGreaterThan(100);
      expect(buffer[0]).toBe(0x89);
    });

    it('generates a valid SVG QR code buffer', async () => {
      const buffer = await barcodeService.generateQR('https://stockmaster.example.com', 'svg');
      const svgString = buffer.toString('utf-8');
      expect(svgString).toContain('<svg');
    });

    it('throws BadRequestError for empty data', async () => {
      await expect(barcodeService.generateQR('', 'png')).rejects.toThrow(BadRequestError);
    });
  });

  describe('generateLabelSheetPDF', () => {
    it('generates a valid printable PDF label sheet', async () => {
      const items = [
        { text: 'PROD-A', type: 'code128' as const, label: 'Widget A', subLabel: 'Lot #1' },
        { text: 'PROD-B', type: 'code128' as const, label: 'Widget B', subLabel: 'Lot #2' },
        { text: 'QR-LOC-01', type: 'qr' as const, label: 'Aisle 1 Rack 2' }
      ];

      const pdfBuffer = await barcodeService.generateLabelSheetPDF(items, {
        labelsPerRow: 3,
        labelWidthMm: 60,
        labelHeightMm: 35
      });

      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.length).toBeGreaterThan(500);

      // Verify PDF magic header "%PDF"
      const pdfHeader = pdfBuffer.slice(0, 4).toString('utf-8');
      expect(pdfHeader).toBe('%PDF');
    });
  });
});


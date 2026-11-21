import bwipjs from 'bwip-js';
import QRCode from 'qrcode';
import PDFDocument from 'pdfkit';
import { Types } from 'mongoose';
import { ProductVariantModel } from '../products/models/product-variant.model';
import { BatchModel } from '../inventory/models/batch.model';
import { SerialNumberModel } from '../inventory/models/serial-number.model';
import { WarehouseLocationModel } from '../warehouses/models/warehouse-location.model';
import { WarehouseModel } from '../warehouses/models/warehouse.model';
import { StockBalanceModel } from '../inventory/models/stock-balance.model';
import { NotFoundError, BadRequestError } from '../../core/errors/app-error';

export interface LabelSheetItem {
  text: string;
  type?: 'code128' | 'ean13' | 'qr';
  label?: string;
  subLabel?: string;
}

export interface LabelSheetOptions {
  labelsPerRow?: number;
  labelWidthMm?: number;
  labelHeightMm?: number;
  marginMm?: number;
}

export interface ResolvedEntityResult {
  entityType: 'product_variant' | 'batch' | 'serial' | 'location' | 'warehouse';
  entity: any;
  currentStock?: any;
}

export class BarcodeService {
  /**
   * Generates a Code128 barcode image buffer
   */
  async generateCode128(text: string, format: 'png' | 'svg' = 'png'): Promise<Buffer> {
    if (!text || text.trim().length === 0) {
      throw new BadRequestError('Text is required to generate Code128 barcode');
    }

    if (format === 'svg') {
      const svg = bwipjs.toSVG({
        bcid: 'code128',
        text: text.trim(),
        scale: 3,
        height: 10,
        includetext: true,
        textxalign: 'center'
      });
      return Buffer.from(svg, 'utf-8');
    }

    return bwipjs.toBuffer({
      bcid: 'code128',
      text: text.trim(),
      scale: 3,
      height: 10,
      includetext: true,
      textxalign: 'center'
    });
  }

  /**
   * Generates an EAN-13 barcode image buffer
   * Accepts 12 digits (check digit computed) or 13 digits
   */
  async generateEAN13(text: string, format: 'png' | 'svg' = 'png'): Promise<Buffer> {
    const digitsOnly = text.replace(/\D/g, '');
    if (digitsOnly.length < 12) {
      throw new BadRequestError('EAN-13 requires at least 12 digits');
    }
    const eanText = digitsOnly.slice(0, 12); // bwip-js calculates check digit for 12 digits

    if (format === 'svg') {
      const svg = bwipjs.toSVG({
        bcid: 'ean13',
        text: eanText,
        scale: 3,
        height: 10,
        includetext: true,
        textxalign: 'center'
      });
      return Buffer.from(svg, 'utf-8');
    }

    return bwipjs.toBuffer({
      bcid: 'ean13',
      text: eanText,
      scale: 3,
      height: 10,
      includetext: true,
      textxalign: 'center'
    });
  }

  /**
   * Generates a QR code image buffer
   */
  async generateQR(data: string, format: 'png' | 'svg' = 'png'): Promise<Buffer> {
    if (!data || data.trim().length === 0) {
      throw new BadRequestError('Data is required to generate QR code');
    }

    if (format === 'svg') {
      const svg = await QRCode.toString(data, { type: 'svg', margin: 1 });
      return Buffer.from(svg, 'utf-8');
    }

    return QRCode.toBuffer(data, { margin: 1, scale: 4 });
  }

  /**
   * Generates a printable PDF label sheet (A4 grid)
   */
  async generateLabelSheetPDF(
    items: LabelSheetItem[],
    options: LabelSheetOptions = {}
  ): Promise<Buffer> {
    const labelsPerRow = options.labelsPerRow ?? 3;
    const labelWidthMm = options.labelWidthMm ?? 63.5;
    const labelHeightMm = options.labelHeightMm ?? 38.1;
    const marginMm = options.marginMm ?? 10;

    // Convert mm to points (1 mm = 2.83465 pt)
    const mmToPt = 2.83465;
    const labelWidthPt = labelWidthMm * mmToPt;
    const labelHeightPt = labelHeightMm * mmToPt;
    const marginPt = marginMm * mmToPt;

    const doc = new PDFDocument({
      size: 'A4',
      margin: marginPt,
      autoFirstPage: true
    });

    const chunks: Buffer[] = [];
    doc.on('data', chunk => chunks.push(chunk));

    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const usableWidth = pageWidth - 2 * marginPt;
    const usableHeight = pageHeight - 2 * marginPt;

    const colWidth = usableWidth / labelsPerRow;
    const rowHeight = labelHeightPt + 5;
    const rowsPerPage = Math.floor(usableHeight / rowHeight);

    let currentIndex = 0;

    for (const item of items) {
      const itemOnPage = currentIndex % (labelsPerRow * rowsPerPage);
      if (currentIndex > 0 && itemOnPage === 0) {
        doc.addPage();
      }

      const col = itemOnPage % labelsPerRow;
      const row = Math.floor(itemOnPage / labelsPerRow);

      const x = marginPt + col * colWidth;
      const y = marginPt + row * rowHeight;

      // Draw label border (light gray)
      doc.rect(x + 2, y + 2, colWidth - 4, labelHeightPt).lineWidth(0.5).stroke('#e0e0e0');

      // Generate barcode image buffer
      let barcodeBuffer: Buffer;
      const barcodeType = item.type ?? 'code128';

      try {
        if (barcodeType === 'qr') {
          barcodeBuffer = await this.generateQR(item.text, 'png');
        } else if (barcodeType === 'ean13') {
          barcodeBuffer = await this.generateEAN13(item.text, 'png');
        } else {
          barcodeBuffer = await this.generateCode128(item.text, 'png');
        }

        // Draw barcode image inside label box
        const imgWidth = Math.min(colWidth - 16, barcodeType === 'qr' ? labelHeightPt - 12 : colWidth - 20);
        const imgHeight = barcodeType === 'qr' ? labelHeightPt - 14 : labelHeightPt * 0.55;
        const imgX = x + (colWidth - imgWidth) / 2;
        const imgY = y + 5;

        doc.image(barcodeBuffer, imgX, imgY, { width: imgWidth, height: imgHeight });
      } catch {
        // Fallback text if barcode generation fails for specific item
        doc.fontSize(8).fillColor('#666666').text(item.text, x + 5, y + 10, { width: colWidth - 10, align: 'center' });
      }

      // Draw text label below barcode
      if (item.label) {
        doc.fontSize(8).fillColor('#000000').text(item.label, x + 4, y + labelHeightPt - 14, {
          width: colWidth - 8,
          align: 'center',
          lineBreak: false,
          ellipsis: true
        });
      }

      if (item.subLabel) {
        doc.fontSize(6).fillColor('#666666').text(item.subLabel, x + 4, y + labelHeightPt - 6, {
          width: colWidth - 8,
          align: 'center',
          lineBreak: false,
          ellipsis: true
        });
      }

      currentIndex++;
    }

    doc.end();

    await new Promise<void>(resolve => doc.on('end', resolve));
    return Buffer.concat(chunks);
  }

  /**
   * Universal scanner resolver: resolves any scanned code into its entity and current stock
   */
  async resolveCode(code: string, tenantId: string): Promise<ResolvedEntityResult> {
    const cleanCode = code.trim();
    const tenantObjId = new Types.ObjectId(tenantId);

    // 1. Try Product Variant by SKU or Barcode
    const variant = await ProductVariantModel.findOne({
      tenantId: tenantObjId,
      $or: [{ sku: cleanCode.toUpperCase() }, { barcode: cleanCode }],
      isDeleted: false
    }).populate('productId');

    if (variant) {
      const stockBalances = await StockBalanceModel.find({
        tenantId: tenantObjId,
        productVariantId: variant._id
      }).populate('warehouseId', 'name code');

      const totalOnHand = stockBalances.reduce((sum, b) => sum + b.onHandQuantity, 0);
      const totalAvailable = stockBalances.reduce((sum, b) => sum + b.availableQuantity, 0);

      return {
        entityType: 'product_variant',
        entity: variant,
        currentStock: {
          totalOnHand,
          totalAvailable,
          balances: stockBalances
        }
      };
    }

    // 2. Try Batch by batchNumber
    const batch = await BatchModel.findOne({
      tenantId: tenantObjId,
      batchNumber: cleanCode.toUpperCase()
    }).populate('productVariantId');

    if (batch) {
      const stockBalances = await StockBalanceModel.find({
        tenantId: tenantObjId,
        batchId: batch._id
      }).populate('warehouseId', 'name code');

      const totalOnHand = stockBalances.reduce((sum, b) => sum + b.onHandQuantity, 0);
      const totalAvailable = stockBalances.reduce((sum, b) => sum + b.availableQuantity, 0);

      return {
        entityType: 'batch',
        entity: batch,
        currentStock: {
          totalOnHand,
          totalAvailable,
          balances: stockBalances
        }
      };
    }

    // 3. Try Serial Number
    const serial = await SerialNumberModel.findOne({
      tenantId: tenantObjId,
      serialNumber: cleanCode.toUpperCase()
    }).populate('productVariantId');

    if (serial) {
      return {
        entityType: 'serial',
        entity: serial
      };
    }

    // 4. Try Warehouse Location
    const location = await WarehouseLocationModel.findOne({
      tenantId: tenantObjId,
      code: cleanCode.toUpperCase(),
      isDeleted: false
    }).populate('warehouseId', 'name code');

    if (location) {
      const stockBalances = await StockBalanceModel.find({
        tenantId: tenantObjId,
        locationId: location._id
      }).populate('productVariantId');

      return {
        entityType: 'location',
        entity: location,
        currentStock: stockBalances
      };
    }

    // 5. Try Warehouse
    const warehouse = await WarehouseModel.findOne({
      tenantId: tenantObjId,
      code: cleanCode.toUpperCase(),
      isDeleted: false
    });

    if (warehouse) {
      const stockBalances = await StockBalanceModel.find({
        tenantId: tenantObjId,
        warehouseId: warehouse._id
      }).populate('productVariantId');

      return {
        entityType: 'warehouse',
        entity: warehouse,
        currentStock: stockBalances
      };
    }

    throw new NotFoundError(`No entity found matching code '${code}'`);
  }
}


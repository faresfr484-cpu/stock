# StockMaster: Production-Grade Multi-Tenant Inventory & ERP Architecture Document
**Phase 0 Architecture Specification**
**Version:** 1.0.0  
**Status:** Approved for Implementation  

---

## 1. Executive Summary & System Objectives

**StockMaster** is a high-reliability, multi-tenant inventory and order management system designed to scale into a modular lightweight Enterprise Resource Planning (ERP) platform for manufacturing plants and distribution hubs.

### Primary Engineering Objectives
1. **Absolute Multi-Tenant Isolation**: Zero cross-tenant data leakage guaranteed at the database driver level using an `AsyncLocalStorage`-driven Mongoose plugin, compound tenant-first indexing, and strict JWT claims.
2. **Financial-Grade Stock Ledger**: Double-entry, immutable append-only stock movement tracking. No ledger updates or deletions; corrections are reversing movements. Real-time balance materialized views updated inside MongoDB multi-document ACID transactions with mathematical zero-overselling guards (`$inc` with `$gte` boundary conditions).
3. **Dual Valuation Methods**: Support for both First-In-First-Out (FIFO) cost layers with unexhausted layer depletion and Moving Weighted Average Cost (MAC), integrated into the Accounting-lite module for automatic COGS and inventory journal entries.
4. **Idempotent & Concurrent Financial Operations**: High-concurrency safety against race conditions (two workers reserving the last available item), supported by deterministic `Idempotency-Key` headers, Redis locks, and Mongo transaction isolation.
5. **Clean Modular Monolith**: Feature-based modular structure with strict layered boundaries (Routes → Controllers → Services → Repositories → Models), an internal typed Domain Event Bus, and BullMQ background queues for heavy asynchronous workflows (reporting, reconciliation, email/webhooks).

---

## 2. Key Architectural Decisions & Justifications

| Decision | Selected Option | Alternatives Considered | Detailed Technical Justification |
| :--- | :--- | :--- | :--- |
| **Framework** | **Express (TypeScript) with Modular Layered Architecture & Lightweight DI** | NestJS | 1. **Mongoose Multi-Document Transaction Control**: Express allows explicit session passing across repositories and services without NestJS's complex asynchronous execution context/request-scoped provider overhead.<br>2. **AsyncLocalStorage Tenant Propagation**: Express middleware transparently mounts `AsyncLocalStorage` tenant contexts with zero decorator clutter, allowing seamless Mongoose query interceptors.<br>3. **Performance & Footprint**: Faster cold-start times, lower memory consumption in containerized environments, and full transparency over BullMQ event loops and Redis stream consumers.<br>4. **Maintainability**: Pure TypeScript interfaces and modular services avoid vendor lock-in to NestJS decorators and module dependency graphs while maintaining rigorous separation of concerns. |
| **Multi-Tenancy Model** | **Shared Database, Shared Schema with Discriminator (`tenantId`)** | Database-per-tenant, Schema-per-tenant | 1. **Resource Efficiency**: A factory ERP often hosts dozens to thousands of tenants. Managing 500+ separate MongoDB databases or replica set pools creates extreme connection-pooling and memory overhead.<br>2. **Operational Simplicity**: Migrations, indexing, and replica set maintenance run uniformly across one database cluster.<br>3. **Security Safeguard**: Mitigated completely by enforcing an automated Mongoose plugin that injects `tenantId` into every read/write/aggregate operation and mandates compound indexes starting with `tenantId`. |
| **Database & Transactions** | **MongoDB (Replica Set mode) + Mongoose 8** | PostgreSQL, MySQL | 1. **Replica Set ACID Transactions**: Satisfies multi-document transactions across `StockMovement`, `StockBalance`, and `CostLayer` collections.<br>2. **Flexible Document Schemas for ERP**: Manufacturing BOMs, multi-level product variants, custom fields, inspection templates, and audit logs naturally fit document structures with high read/write performance.<br>3. **Horizontal Scalability**: Sharding on `tenantId` allows massive horizontal scale across clusters when data volume expands. |
| **Stock Ledger Design** | **Immutable Ledger (`StockMovement`) + Materialized `StockBalance`** | Compute balances on-the-fly | 1. **Auditability**: Complete historical record of every receipt, issue, transfer, scrap, and adjustment.<br>2. **High-Speed Queries**: O(1) balance checks via `StockBalance` compound index `(tenantId, productVariantId, warehouseId, locationId, batchId)`.<br>3. **Integrity Verification**: Background reconciliation worker re-calculates movements against balances and alerts on any drift. |
| **Validation & Serialization** | **Zod** | Joi, class-validator | Native TypeScript inference (`z.infer<typeof schema>`), zero runtime reflection overhead, composable schemas, and seamless integration with OpenAPI/Swagger generators. |
| **Background Processing** | **BullMQ + Redis 7** | RabbitMQ, Kafka, Agenda | Redis is already part of the stack for caching and rate-limiting. BullMQ provides robust delayed jobs, exponential backoff retries, parent-child job flows, and high-throughput job scheduling without additional broker infrastructure. |
| **Testing Strategy** | **Jest + Supertest + `mongodb-memory-server` in Replica Set mode** | Mocked Mongoose, Shared test DB | Real multi-document transactions (`session.withTransaction()`) must be tested under realistic replica set semantics without depending on external Docker services during local test runs. |

---

## 3. Multi-Tenancy Architecture & Isolation Blueprint

### 3.1 Tenant Context Flow
Every authenticated request undergoes strict tenant context resolution:
```
Incoming HTTP Request
       │
       ▼
[rateLimiter] (Per IP / Tenant)
       │
       ▼
[authenticateJWT] 
  ├── Validates Access Token signature & expiration
  ├── Extracts `tenantId`, `userId`, `role`, `departmentId`, `permissions`
  └── Rejects if `tenantId` is missing or tenant status is 'suspended'
       │
       ▼
[tenantContextMiddleware]
  ├── Initializes Node.js `AsyncLocalStorage.run({ tenantId, userId, role }, next)`
  └── Attaches context to `req.tenant` & `req.user`
       │
       ▼
[tenantSubscriptionGuard] (Checks plan limits: users, warehouses, products)
       │
       ▼
[rbacGuard & departmentScopeGuard]
       │
       ▼
[Controller] ➔ [Service] ➔ [Repository]
       │
       ▼
[Mongoose Multi-Tenancy Plugin Interceptor]
  ├── Automatically appends `{ tenantId: currentTenantId }` to Query filters
  ├── Injects `$match: { tenantId: currentTenantId }` at index 0 of Aggregation pipelines
  └── Automatically assigns `doc.tenantId = currentTenantId` on doc creation
       │
       ▼
[MongoDB Engine] (Executes query hitting compound index starting with `tenantId`)
```

### 3.2 Mongoose Multi-Tenancy Plugin Mechanics
The plugin attaches to all tenant-scoped schemas:
- **Pre-Validate / Pre-Save Hook**: If `doc.tenantId` is not set, it retrieves `tenantId` from `AsyncLocalStorage`. If `AsyncLocalStorage` has no tenant context and the operation is not marked as `bypassTenantContext: true` (strictly reserved for SuperAdmin or internal cron jobs), the save operation is aborted with a `TenantIsolationViolationError`.
- **Pre-Find / Pre-Count / Pre-Update / Pre-Delete Hooks**: Intercepts `this.getQuery()`. If `tenantId` is absent, automatically merges `{ tenantId }`.
- **Pre-Aggregate Hook**: Inspects the aggregation pipeline array. Automatically injects an initial `$match: { tenantId }` stage.
- **Index Enforcement**: Verifies during schema initialization that all unique indexes and primary lookup indexes are compound indexes prefixed with `tenantId`.

---

## 4. Stock Ledger & Inventory Engine Architecture

### 4.1 Ledger Collections & Roles
1. **`StockMovement` (Append-Only Ledger)**:
   - Records every physical and logical change in inventory.
   - Movement Types:
     - `RECEIPT`: Goods received from purchase orders or manual opening balances.
     - `ISSUE`: Goods issued for sales delivery or departmental consumption.
     - `TRANSFER_OUT` / `TRANSFER_IN`: Inter-warehouse or inter-bin movements.
     - `ADJUSTMENT_INCREASE` / `ADJUSTMENT_DECREASE`: Cycle counts / stocktake reconciliations.
     - `RETURN_CUSTOMER`: Customer return into stock.
     - `RETURN_SUPPLIER`: Defective goods returned to vendor.
     - `PRODUCTION_CONSUME`: Raw materials or subassemblies consumed in Work Orders.
     - `PRODUCTION_OUTPUT`: Finished goods produced from Work Orders.
     - `SCRAP`: Damaged, expired, or rejected goods written off.
   - **Immutability Guarantee**: Write-only collection. Application user roles lack permissions to execute `updateOne`, `updateMany`, `deleteOne`, or `deleteMany` against this collection.

2. **`StockBalance` (Materialized State)**:
   - Primary key equivalent: Compound unique index on:
     `{ tenantId: 1, productVariantId: 1, warehouseId: 1, locationId: 1, batchId: 1 }`
   - Fields:
     - `onHandQuantity`: Total physical units present in this bin.
     - `reservedQuantity`: Units allocated to approved Sales Orders / Work Orders not yet dispatched.
     - `availableQuantity`: Dynamically maintained as `onHandQuantity - reservedQuantity`.
     - `unitCost`: Current Moving Average Cost (if applicable) or last purchase price.
     - `version`: Version key for optimistic locking.

3. **`CostLayer` (FIFO Valuation Queue)**:
   - For FIFO-managed products:
     - Each receipt creates a `CostLayer` with:
       `{ tenantId, productVariantId, warehouseId, batchId, initialQuantity, remainingQuantity, unitCost, receivedAt, isExhausted }`
   - Outward movements query non-exhausted layers sorted by `receivedAt: 1` (oldest first).
   - Inward returns recreate layers at historical return cost.

### 4.2 Concurrency & Zero-Overselling Guard Pattern
To guarantee that two concurrent requests cannot reserve or issue stock beyond available quantities:
```typescript
// Inside a Mongoose Transaction Session
const updatedBalance = await StockBalance.findOneAndUpdate(
  {
    tenantId,
    productVariantId,
    warehouseId,
    locationId,
    // CRITICAL: Atomic check condition prevents negative balances
    availableQuantity: { $gte: requestedQuantity }
  },
  {
    $inc: {
      reservedQuantity: requestedQuantity,
      availableQuantity: -requestedQuantity
    },
    $set: { updatedAt: new Date() }
  },
  { session, new: true }
);

if (!updatedBalance) {
  throw new InsufficientStockError(
    `Insufficient stock for item ${productVariantId} at location ${locationId}. Requested: ${requestedQuantity}`
  );
}
```

### 4.3 FEFO (First-Expired-First-Out) Strategy
For perishable products or chemicals with expiration dates:
- Picking suggestions sort available `Batches` by `expiryDate: 1, createdAt: 1`.
- Quarantined or expired batches are excluded via query filter: `{ isQuarantined: false, expiryDate: { $gt: new Date() } }`.

---

## 5. Domain Schemas & Comprehensive Index Specifications

### 5.1 Multi-Tenancy, Users & RBAC
- **`tenants`**
  - Fields: `_id`, `name`, `code` (slug), `plan` ('basic' | 'pro' | 'enterprise'), `limits` (`maxUsers`, `maxWarehouses`, `maxProducts`), `status` ('active' | 'suspended' | 'trial'), `settings` (currency, tax, fiscalYear, valuationMethod, timezone, language), `featureFlags`, `createdAt`, `updatedAt`.
  - Indexes: `{ code: 1 }` (unique), `{ status: 1 }`.
- **`departments`**
  - Fields: `_id`, `tenantId`, `name`, `code`, `description`, `managerUserId`, `isSystemDefault`, `createdAt`, `updatedAt`, `isDeleted`.
  - Indexes: `{ tenantId: 1, code: 1 }` (unique), `{ tenantId: 1, isDeleted: 1 }`.
- **`users`**
  - Fields: `_id`, `tenantId`, `email`, `passwordHash`, `firstName`, `lastName`, `phone`, `role` ('SuperAdmin' | 'FactoryOwner' | 'DepartmentManager' | 'Storekeeper' | 'SalesUser' | 'Accountant' | 'Viewer'), `departmentId`, `assignedWarehouseIds`, `permissions` (string array), `isActive`, `failedLoginAttempts`, `lockoutUntil`, `refreshTokenHash`, `lastLoginAt`, `createdAt`, `updatedAt`, `isDeleted`.
  - Indexes: `{ email: 1 }` (unique), `{ tenantId: 1, role: 1 }`, `{ tenantId: 1, departmentId: 1 }`.
- **`user_sessions`**
  - Fields: `_id`, `tenantId`, `userId`, `refreshTokenJti`, `userAgent`, `ipAddress`, `expiresAt`, `revokedAt`, `createdAt`.
  - Indexes: `{ refreshTokenJti: 1 }` (unique), `{ userId: 1, expiresAt: 1 }`, `{ expiresAt: 1 }` (TTL).

### 5.2 Product Catalog & UoM
- **`categories`**
  - Fields: `_id`, `tenantId`, `name`, `slug`, `parentId`, `path` (materialized path string), `level`, `createdAt`, `updatedAt`, `isDeleted`.
  - Indexes: `{ tenantId: 1, slug: 1 }` (unique), `{ tenantId: 1, parentId: 1 }`, `{ tenantId: 1, path: 1 }`.
- **`products`**
  - Fields: `_id`, `tenantId`, `name`, `code`, `description`, `categoryId`, `type` ('raw_material' | 'semi_finished' | 'finished_good' | 'consumable' | 'service'), `baseUomId`, `trackingMode` ('none' | 'batch' | 'serial'), `valuationMethod` ('FIFO' | 'WEIGHTED_AVERAGE'), `minStock`, `maxStock`, `reorderPoint`, `standardCost`, `taxClassId`, `images` (array), `customFields` (Map), `isActive`, `isDeleted`, `createdAt`, `updatedAt`.
  - Indexes: `{ tenantId: 1, code: 1 }` (unique), `{ tenantId: 1, categoryId: 1 }`, `{ tenantId: 1, type: 1 }`, `{ tenantId: 1, name: "text", code: "text" }`.
- **`product_variants`**
  - Fields: `_id`, `tenantId`, `productId`, `sku`, `barcode`, `attributes` (Map, e.g. `{ size: 'XL', color: 'Blue' }`), `additionalCost`, `sellingPrice`, `weight`, `dimensions`, `isActive`, `isDeleted`.
  - Indexes: `{ tenantId: 1, sku: 1 }` (unique), `{ tenantId: 1, barcode: 1 }` (sparse unique), `{ tenantId: 1, productId: 1 }`.
- **`uom_conversions`**
  - Fields: `_id`, `tenantId`, `fromUom`, `toUom`, `multiplier`, `isSystem`, `productId` (optional override).
  - Indexes: `{ tenantId: 1, fromUom: 1, toUom: 1, productId: 1 }` (unique).

### 5.3 Warehouses, Locations & Transfers
- **`warehouses`**
  - Fields: `_id`, `tenantId`, `name`, `code`, `address`, `departmentId`, `capacitySqFt`, `managerUserId`, `isActive`, `isDeleted`.
  - Indexes: `{ tenantId: 1, code: 1 }` (unique).
- **`warehouse_locations`**
  - Fields: `_id`, `tenantId`, `warehouseId`, `code`, `zone`, `aisle`, `rack`, `bin`, `type` ('standard' | 'receiving' | 'dispatch' | 'quarantine' | 'scrap'), `maxVolume`, `maxWeight`, `isActive`, `isDeleted`.
  - Indexes: `{ tenantId: 1, warehouseId: 1, code: 1 }` (unique), `{ tenantId: 1, type: 1 }`.
- **`stock_transfers`**
  - Fields: `_id`, `tenantId`, `transferNumber`, `sourceWarehouseId`, `targetWarehouseId`, `status` ('draft' | 'in_transit' | 'partially_received' | 'received' | 'cancelled'), `items` array (`productVariantId`, `requestedQty`, `shippedQty`, `receivedQty`, `batchId`, `serialNumbers`), `dispatchedAt`, `receivedAt`, `dispatchedBy`, `receivedBy`, `createdAt`.
  - Indexes: `{ tenantId: 1, transferNumber: 1 }` (unique), `{ tenantId: 1, status: 1 }`.

### 5.4 Stock Ledger, Batches & Serials
- **`stock_movements`**
  - Fields: `_id`, `tenantId`, `movementNumber`, `type` (`RECEIPT`, `ISSUE`, etc.), `referenceType` ('PO' | 'SO' | 'WO' | 'TRANSFER' | 'ADJUSTMENT' | 'QC'), `referenceId`, `productVariantId`, `warehouseId`, `locationId`, `batchId`, `quantity` (positive for increase, negative for decrease), `unitCost`, `totalValue`, `balanceAfter`, `serialNumbers` (array), `performedBy`, `idempotencyKey`, `notes`, `createdAt`.
  - Indexes: `{ tenantId: 1, movementNumber: 1 }` (unique), `{ tenantId: 1, productVariantId: 1, createdAt: -1 }`, `{ tenantId: 1, warehouseId: 1, createdAt: -1 }`, `{ tenantId: 1, referenceType: 1, referenceId: 1 }`.
- **`stock_balances`**
  - Fields: `_id`, `tenantId`, `productVariantId`, `warehouseId`, `locationId`, `batchId`, `onHandQuantity`, `reservedQuantity`, `availableQuantity`, `unitCost`, `updatedAt`, `version`.
  - Indexes: `{ tenantId: 1, productVariantId: 1, warehouseId: 1, locationId: 1, batchId: 1 }` (unique), `{ tenantId: 1, warehouseId: 1 }`, `{ tenantId: 1, productVariantId: 1 }`.
- **`cost_layers`**
  - Fields: `_id`, `tenantId`, `productVariantId`, `warehouseId`, `movementId`, `initialQuantity`, `remainingQuantity`, `unitCost`, `receivedAt`, `isExhausted`.
  - Indexes: `{ tenantId: 1, productVariantId: 1, isExhausted: 1, receivedAt: 1 }`.
- **`batches`**
  - Fields: `_id`, `tenantId`, `batchNumber`, `productVariantId`, `mfgDate`, `expiryDate`, `supplierId`, `isQuarantined`, `quarantineReason`, `notes`, `createdAt`.
  - Indexes: `{ tenantId: 1, productVariantId: 1, batchNumber: 1 }` (unique), `{ tenantId: 1, expiryDate: 1 }`.
- **`serial_numbers`**
  - Fields: `_id`, `tenantId`, `serialNumber`, `productVariantId`, `status` ('in_stock' | 'reserved' | 'issued' | 'scrapped'), `warehouseId`, `locationId`, `currentMovementId`, `warrantyEnd`, `createdAt`.
  - Indexes: `{ tenantId: 1, productVariantId: 1, serialNumber: 1 }` (unique), `{ tenantId: 1, status: 1 }`.

### 5.5 Procurement & 3-Way Matching
- **`suppliers`**
  - Fields: `_id`, `tenantId`, `name`, `code`, `contacts` (array), `taxNumber`, `paymentTerms` (days), `currency`, `rating`, `onTimeDeliveryScore`, `qualityAcceptanceScore`, `isActive`, `isDeleted`.
  - Indexes: `{ tenantId: 1, code: 1 }` (unique), `{ tenantId: 1, name: "text" }`.
- **`purchase_orders`**
  - Fields: `_id`, `tenantId`, `orderNumber`, `supplierId`, `status` ('draft' | 'pending_approval' | 'approved' | 'partially_received' | 'received' | 'closed' | 'cancelled'), `items` array (`productVariantId`, `orderedQty`, `receivedQty`, `invoicedQty`, `unitPrice`, `taxRate`, `lineTotal`), `subtotal`, `taxTotal`, `grandTotal`, `currency`, `exchangeRate`, `expectedDeliveryDate`, `approvedBy`, `createdAt`.
  - Indexes: `{ tenantId: 1, orderNumber: 1 }` (unique), `{ tenantId: 1, supplierId: 1, status: 1 }`.
- **`goods_receipts`**
  - Fields: `_id`, `tenantId`, `receiptNumber`, `purchaseOrderId`, `supplierId`, `warehouseId`, `status` ('draft' | 'under_qc' | 'accepted' | 'rejected'), `items` array (`productVariantId`, `receivedQty`, `acceptedQty`, `rejectedQty`, `locationId`, `batchNumber`, `expiryDate`, `serialNumbers`), `receivedBy`, `createdAt`.
  - Indexes: `{ tenantId: 1, receiptNumber: 1 }` (unique), `{ tenantId: 1, purchaseOrderId: 1 }`.
- **`supplier_invoices`**
  - Fields: `_id`, `tenantId`, `invoiceNumber`, `supplierId`, `purchaseOrderId`, `goodsReceiptId`, `matchingStatus` ('matched' | 'variance_price' | 'variance_qty' | 'unmatched'), `items` array, `totalAmount`, `dueDays`, `dueDate`, `paymentStatus` ('unpaid' | 'partial' | 'paid').
  - Indexes: `{ tenantId: 1, invoiceNumber: 1 }` (unique), `{ tenantId: 1, supplierId: 1, paymentStatus: 1 }`.

### 5.6 Customers & Sales
- **`customers`**
  - Fields: `_id`, `tenantId`, `name`, `code`, `contacts`, `creditLimit`, `currentCreditUsed`, `paymentTerms`, `currency`, `priceListId`, `allowBackorder`, `isActive`, `isDeleted`.
  - Indexes: `{ tenantId: 1, code: 1 }` (unique), `{ tenantId: 1, name: "text" }`.
- **`sales_orders`**
  - Fields: `_id`, `tenantId`, `orderNumber`, `customerId`, `status` ('draft' | 'confirmed' | 'reserved' | 'partially_shipped' | 'shipped' | 'invoiced' | 'closed' | 'cancelled'), `items` array (`productVariantId`, `orderedQty`, `reservedQty`, `shippedQty`, `invoicedQty`, `unitPrice`, `discount`, `lineTotal`), `totalAmount`, `shippingAddress`, `createdAt`.
  - Indexes: `{ tenantId: 1, orderNumber: 1 }` (unique), `{ tenantId: 1, customerId: 1, status: 1 }`.
- **`shipments`**
  - Fields: `_id`, `tenantId`, `shipmentNumber`, `salesOrderId`, `warehouseId`, `trackingCode`, `carrier`, `items` array, `status` ('packed' | 'dispatched' | 'delivered'), `shippedAt`.
  - Indexes: `{ tenantId: 1, shipmentNumber: 1 }` (unique), `{ tenantId: 1, salesOrderId: 1 }`.

### 5.7 Manufacturing & Work Centers
- **`boms` (Bill of Materials)**
  - Fields: `_id`, `tenantId`, `bomNumber`, `finishedProductVariantId`, `outputQuantity`, `components` array (`productVariantId`, `quantity`, `scrapPercentage`, `uom`), `workCenterRouting` array (`workCenterId`, `stepNumber`, `standardLaborHours`, `standardMachineHours`), `version`, `isActive`.
  - Indexes: `{ tenantId: 1, finishedProductVariantId: 1, version: 1 }` (unique), `{ tenantId: 1, bomNumber: 1 }` (unique).
- **`work_orders`**
  - Fields: `_id`, `tenantId`, `orderNumber`, `bomId`, `productVariantId`, `targetQuantity`, `producedQuantity`, `scrappedQuantity`, `status` ('planned' | 'in_progress' | 'completed' | 'cancelled'), `materialAllocations` array, `actualLaborCost`, `actualOverheadCost`, `startDate`, `completedDate`.
  - Indexes: `{ tenantId: 1, orderNumber: 1 }` (unique), `{ tenantId: 1, status: 1 }`.
- **`work_centers`**
  - Fields: `_id`, `tenantId`, `code`, `name`, `departmentId`, `costPerHour`, `capacityHoursPerDay`, `status` ('active' | 'maintenance' | 'offline').
  - Indexes: `{ tenantId: 1, code: 1 }` (unique).

### 5.8 Quality Control
- **`qc_inspections`**
  - Fields: `_id`, `tenantId`, `inspectionNumber`, `referenceType` ('GOODS_RECEIPT' | 'WORK_ORDER' | 'STOCK_SAMPLE'), `referenceId`, `productVariantId`, `batchId`, `sampleSize`, `results` array (`parameterName`, `standardSpec`, `measuredValue`, `isPassed`), `overallResult` ('PASSED' | 'REJECTED' | 'CONDITIONAL'), `inspectedBy`, `createdAt`.
  - Indexes: `{ tenantId: 1, inspectionNumber: 1 }` (unique), `{ tenantId: 1, referenceType: 1, referenceId: 1 }`.

### 5.9 Accounting-Lite
- **`chart_of_accounts`**
  - Fields: `_id`, `tenantId`, `accountCode`, `name`, `type` ('ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE'), `subType` ('INVENTORY' | 'ACCOUNTS_RECEIVABLE' | 'ACCOUNTS_PAYABLE' | 'COGS' | 'BANK' | 'TAX'), `currency`, `balance`, `isActive`.
  - Indexes: `{ tenantId: 1, accountCode: 1 }` (unique).
- **`journal_entries`**
  - Fields: `_id`, `tenantId`, `entryNumber`, `date`, `referenceType` ('STOCK_MOVEMENT' | 'SALES_INVOICE' | 'SUPPLIER_INVOICE' | 'PAYMENT'), `referenceId`, `lines` array (`accountId`, `debit`, `credit`, `memo`), `totalDebit`, `totalCredit`, `status` ('posted' | 'voided'), `postedBy`, `createdAt`.
  - Indexes: `{ tenantId: 1, entryNumber: 1 }` (unique), `{ tenantId: 1, date: -1 }`.

### 5.10 System Engineering Collections
- **`audit_logs`**
  - Fields: `_id`, `tenantId`, `userId`, `action` ('CREATE' | 'UPDATE' | 'DELETE' | 'EXECUTE'), `entityName`, `entityId`, `beforeState` (Map), `afterState` (Map), `diff` (Map), `ipAddress`, `userAgent`, `timestamp`.
  - Indexes: `{ tenantId: 1, entityName: 1, entityId: 1 }`, `{ tenantId: 1, timestamp: -1 }`, `{ timestamp: 1 }` (TTL).
- **`idempotency_keys`**
  - Fields: `_id`, `tenantId`, `key`, `requestHash`, `statusCode`, `responseBody`, `lockedUntil`, `createdAt`.
  - Indexes: `{ tenantId: 1, key: 1 }` (unique), `{ createdAt: 1 }` (TTL 24 hours).

---

## 6. Entity Relationship Diagrams (ERD)

### 6.1 Multi-Tenancy, Users & Warehouses
```mermaid
erDiagram
    TENANT ||--o{ DEPARTMENT : "has"
    TENANT ||--o{ USER : "employs"
    TENANT ||--o{ WAREHOUSE : "owns"
    DEPARTMENT ||--o{ USER : "assigns"
    DEPARTMENT ||--o{ WAREHOUSE : "controls"
    WAREHOUSE ||--o{ WAREHOUSE_LOCATION : "contains"
    USER ||--o{ USER_SESSION : "establishes"

    TENANT {
        string id PK
        string code UK
        string plan
        string status
    }
    DEPARTMENT {
        string id PK
        string tenantId FK
        string code
        string name
    }
    USER {
        string id PK
        string tenantId FK
        string email UK
        string role
        string departmentId FK
    }
    WAREHOUSE {
        string id PK
        string tenantId FK
        string code UK
        string departmentId FK
    }
    WAREHOUSE_LOCATION {
        string id PK
        string tenantId FK
        string warehouseId FK
        string code
        string zone
        string bin
    }
```

### 6.2 Catalog, Stock Ledger & Valuation Engine
```mermaid
erDiagram
    PRODUCT ||--o{ PRODUCT_VARIANT : "has"
    PRODUCT_VARIANT ||--o{ STOCK_BALANCE : "has balances"
    PRODUCT_VARIANT ||--o{ STOCK_MOVEMENT : "tracked via"
    PRODUCT_VARIANT ||--o{ COST_LAYER : "FIFO layers"
    PRODUCT_VARIANT ||--o{ BATCH : "batches"
    PRODUCT_VARIANT ||--o{ SERIAL_NUMBER : "serials"
    WAREHOUSE_LOCATION ||--o{ STOCK_BALANCE : "holds"
    WAREHOUSE_LOCATION ||--o{ STOCK_MOVEMENT : "source_target"
    BATCH ||--o{ STOCK_BALANCE : "categorizes"

    STOCK_MOVEMENT {
        string id PK
        string tenantId FK
        string movementNumber UK
        string type
        string referenceType
        string referenceId
        string productVariantId FK
        string warehouseId FK
        string locationId FK
        number quantity
        number unitCost
        number totalValue
    }
    STOCK_BALANCE {
        string id PK
        string tenantId FK
        string productVariantId FK
        string warehouseId FK
        string locationId FK
        string batchId FK
        number onHandQuantity
        number reservedQuantity
        number availableQuantity
        number unitCost
        number version
    }
    COST_LAYER {
        string id PK
        string tenantId FK
        string productVariantId FK
        number initialQuantity
        number remainingQuantity
        number unitCost
        date receivedAt
        boolean isExhausted
    }
```

### 6.3 Procurement & 3-Way Matching
```mermaid
erDiagram
    SUPPLIER ||--o{ PURCHASE_ORDER : "supplies"
    PURCHASE_ORDER ||--o{ GOODS_RECEIPT : "fulfills"
    PURCHASE_ORDER ||--o{ SUPPLIER_INVOICE : "bills"
    GOODS_RECEIPT ||--o{ STOCK_MOVEMENT : "generates receipts"
    GOODS_RECEIPT ||--o{ QC_INSPECTION : "triggers"
    SUPPLIER_INVOICE ||--o{ JOURNAL_ENTRY : "posts AP"

    PURCHASE_ORDER {
        string id PK
        string tenantId FK
        string orderNumber UK
        string supplierId FK
        string status
        number grandTotal
    }
    GOODS_RECEIPT {
        string id PK
        string tenantId FK
        string receiptNumber UK
        string purchaseOrderId FK
        string status
    }
    SUPPLIER_INVOICE {
        string id PK
        string tenantId FK
        string invoiceNumber UK
        string purchaseOrderId FK
        string matchingStatus
        number totalAmount
    }
```

### 6.4 Sales Order Lifecycle & Accounting Integration
```mermaid
erDiagram
    CUSTOMER ||--o{ SALES_ORDER : "places"
    SALES_ORDER ||--o{ SHIPMENT : "dispatches"
    SHIPMENT ||--o{ STOCK_MOVEMENT : "issues goods"
    SALES_ORDER ||--o{ SALES_INVOICE : "invoices"
    SALES_INVOICE ||--o{ JOURNAL_ENTRY : "posts AR & Revenue"
    STOCK_MOVEMENT ||--o{ JOURNAL_ENTRY : "posts COGS & Inventory"

    CUSTOMER {
        string id PK
        string tenantId FK
        string code UK
        number creditLimit
        number currentCreditUsed
    }
    SALES_ORDER {
        string id PK
        string tenantId FK
        string orderNumber UK
        string status
        number totalAmount
    }
    SALES_INVOICE {
        string id PK
        string tenantId FK
        string invoiceNumber UK
        number totalAmount
        string paymentStatus
    }
    JOURNAL_ENTRY {
        string id PK
        string tenantId FK
        string entryNumber UK
        date date
        number totalDebit
        number totalCredit
    }
```

---

## 7. Modular Layered Folder Structure

```
d:/proj/
├── .github/
│   └── workflows/
│       └── ci.yml               # Lint, Test (Mongo Memory ReplSet), Docker build
├── docker/
│   ├── Dockerfile
│   ├── docker-compose.yml       # API, Mongo Replica Set (3 nodes or primary-init), Redis 7
│   └── mongo-init/
│       └── replica-init.js      # rs.initiate() initialization script
├── src/
│   ├── config/                  # Validated Zod environment config
│   │   ├── env.config.ts
│   │   └── redis.config.ts
│   ├── core/                    # Cross-cutting foundational services
│   │   ├── audit/               # Audit logger interceptor (diff before/after)
│   │   ├── database/            # Mongoose connection & replica set session utils
│   │   ├── errors/              # Domain errors (NotFound, Concurrency, TenantViolation)
│   │   ├── events/              # Internal Typed EventEmitter / Redis PubSub
│   │   ├── idempotency/         # Idempotency middleware & cache manager
│   │   ├── logger/              # Pino structured JSON logger with traceId
│   │   ├── middleware/          # Rate-limiting, Helmet, CORS, Error Handler
│   │   ├── rbac/                # Permissions, role guards, department scoping
│   │   ├── storage/             # File storage abstraction (Local disk / S3 driver)
│   │   ├── tenant/              # AsyncLocalStorage context & Mongoose Multi-Tenancy plugin
│   │   └── utils/               # Math, pagination, cursor helpers
│   ├── modules/                 # Modular ERP Features
│   │   ├── auth/                # Login, JWT, Refresh, Password Reset, Lockout
│   │   ├── tenants/             # Onboarding, Plans, Subscription limit enforcement
│   │   ├── departments/         # Factory departments management
│   │   ├── users/               # User profiles, department assignments, session management
│   │   ├── products/            # Categories, Products, Variants, UoM conversions
│   │   ├── barcode/             # Code128, QR generation, label PDF, scanner endpoints & UI
│   │   ├── warehouses/          # Warehouses, Zones/Aisles/Bins, Stock Transfers
│   │   ├── inventory/           # Stock Movements, Balances, Cost Layers, Batches, Serials
│   │   ├── procurement/         # Suppliers, PR, PO, Goods Receipts, 3-Way Matching
│   │   ├── sales/               # Customers, Quotes, Sales Orders, Shipments, Invoices
│   │   ├── manufacturing/       # BOMs, Work Centers, Work Orders, MRP-lite
│   │   ├── quality/             # QC Templates, Inspections, Non-Conformance Reports
│   │   ├── accounting/          # Chart of Accounts, Journal Entries, GL, AR/AP Aging
│   │   ├── hr/                  # Employees, Shifts, Attendance, Leave Approvals
│   │   ├── maintenance/         # Machines/Assets, PM Schedules, Work Orders, Spare Parts
│   │   ├── workflows/           # Configurable Approval Engine (Multi-tier, Escalations)
│   │   ├── notifications/       # In-App, Nodemailer Email, SSE, Webhooks with HMAC
│   │   ├── documents/           # Entity Attachment Manager
│   │   ├── impex/               # Bulk CSV/Excel Import & Export Worker
│   │   ├── reports/             # BullMQ Heavy Reports Engine (PDFKit/ExcelJS)
│   │   └── dashboards/          # Aggregation views, Redis cache, Executive Rollup
│   ├── queues/                  # BullMQ Queues (reports, webhooks, reconciliation, emails)
│   ├── swagger/                 # OpenAPI 3.0 schema definitions
│   ├── app.ts                   # Express application setup & middleware assembly
│   └── server.ts                # HTTP Server entrypoint, graceful shutdown hooks
├── tests/
│   ├── setup.ts                 # MongoDB Memory Server (ReplSet) and Redis Mock
│   ├── unit/                    # Valuation algorithms, UoM conversion, Concurrency guards
│   ├── integration/             # Multi-tenancy isolation, Auth, Movement transactions
│   └── concurrency/             # Parallel race condition tests (overselling prevention)
├── package.json
├── tsconfig.json
└── README.md
```

---

## 8. Cross-Cutting Concerns Architecture

### 8.1 Concurrency & Zero Overselling Architecture
Race conditions are eliminated via a multi-tiered defense:
1. **Pessimistic Conditional Update**: MongoDB queries verify `{ availableQuantity: { $gte: requestedQty } }` within `$inc` operations inside transactions.
2. **Optimistic Locking**: Schema version keys (`__v` / `version`) detect stale data during complex updates.
3. **Distributed Locks (Redis Redlock)**: Used on high-contention multi-item operations like automated MRP allocations or mass stocktake reconciliations.

### 8.2 Idempotency Engine
For all mutating financial and stock routes (`POST /api/v1/stock/movements`, `POST /api/v1/sales/orders`, etc.):
1. Client sends `Idempotency-Key: <UUIDv4>`.
2. Middleware checks `idempotency_keys` collection and Redis.
3. If an existing record with status `COMPLETED` exists, it returns the cached HTTP status code and response payload immediately.
4. If a record is currently `PROCESSING`, the request yields `409 Conflict` ("Request currently processing").
5. Once complete, the response is persisted with a 24-hour TTL.

### 8.3 Audit Logging Engine
An automated Mongoose post-save/post-remove hook or repository interceptor compares document snapshots:
- Extracts `userId`, `tenantId`, `ipAddress`, and `userAgent` from `AsyncLocalStorage`.
- Generates JSON diffs: `{ field: { from: val1, to: val2 } }`.
- Appends to the append-only `audit_logs` collection.

---

## 9. Phased Implementation Roadmap & Sign-Off Gate

| Phase | Description | Deliverables |
| :--- | :--- | :--- |
| **Phase 0** | **Architecture Specification** | Architecture Doc, ERD (Mermaid), Schemas & Indexes, Multi-tenancy & Stock-ledger design, Justifications. |
| **Phase 1** | **Foundations, Setup & Core Auth** | Docker compose (API, Mongo ReplSet, Redis), Config, Logger, Error Handler, Multi-tenancy Plugin, Auth, RBAC, Tenant Onboarding, Departments, Users. |
| **Phase 2** | **Catalog, Inventory & Ledger** | Products, Variants, UoM, Warehouses, Locations, Stock Movements, Balances, FIFO/Avg Valuation, Batches/Serials, Barcode/QR generator & HTML5 scanner. |
| **Phase 3** | **Procurement & Sales** | Suppliers, PR, PO, Goods Receipts, 3-Way Matching, Customers, Quotes, Sales Orders, Reservations, Shipments, Transfers, Stocktake. |
| **Phase 4** | **Workflows, Audit & Events** | Idempotency engine, Audit log engine, Approval workflow engine, Event bus, Notifications (Email, SSE, Webhooks). |
| **Phase 5** | **Reports, Dashboards & Cache** | Reports engine (PDF/Excel), BullMQ async jobs, Executive & Department dashboards, Pre-aggregated summaries, Redis caching. |
| **Phase 6** | **Manufacturing, QC & Accounting**| BOMs, Work Orders, MRP-lite, QC templates & inspections, Chart of Accounts, Automatic Journal Entries, AR/AP, Statements. |
| **Phase 7** | **HR, Maintenance & Platform** | Employees, Shifts, Attendance, Assets, Maintenance schedules, Documents/Attachments, Import/Export jobs, SuperAdmin panel. |
| **Phase 8** | **Hardening, Tests & Release** | 70%+ Test coverage (Unit, Integration, Concurrency race tests), GitHub Actions CI, Swagger polish, Seed script (2 realistic factories), README. |

---

### Confirmation Gate
Phase 0 is complete. Awaiting user review and sign-off on the architecture, multi-tenancy model, stock ledger mechanics, and schema designs before proceeding to **Phase 1: Project Setup, Docker, Multi-Tenancy Plugin, Auth, RBAC, Tenants, Departments, and Users**.


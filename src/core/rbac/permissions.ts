import { UserRole } from './roles';

export enum Permission {
  // Tenant & Platform
  TENANT_READ = 'tenant:read',
  TENANT_UPDATE = 'tenant:update',
  TENANT_MANAGE = 'tenant:manage',

  // Departments
  DEPARTMENT_READ = 'department:read',
  DEPARTMENT_CREATE = 'department:create',
  DEPARTMENT_UPDATE = 'department:update',
  DEPARTMENT_DELETE = 'department:delete',

  // Users & Access
  USER_READ = 'user:read',
  USER_CREATE = 'user:create',
  USER_UPDATE = 'user:update',
  USER_DELETE = 'user:delete',
  USER_ASSIGN_DEPARTMENT = 'user:assign_department',

  // Products & Catalog
  PRODUCT_READ = 'product:read',
  PRODUCT_CREATE = 'product:create',
  PRODUCT_UPDATE = 'product:update',
  PRODUCT_DELETE = 'product:delete',

  // Warehouses & Stock
  WAREHOUSE_READ = 'warehouse:read',
  WAREHOUSE_MANAGE = 'warehouse:manage',
  STOCK_READ = 'stock:read',
  STOCK_RECEIVE = 'stock:receive',
  STOCK_ISSUE = 'stock:issue',
  STOCK_TRANSFER = 'stock:transfer',
  STOCK_ADJUST = 'stock:adjust',

  // Purchasing & Suppliers
  SUPPLIER_READ = 'supplier:read',
  SUPPLIER_MANAGE = 'supplier:manage',
  PURCHASE_ORDER_READ = 'purchase_order:read',
  PURCHASE_ORDER_CREATE = 'purchase_order:create',
  PURCHASE_ORDER_APPROVE = 'purchase_order:approve',

  // Sales & Customers
  CUSTOMER_READ = 'customer:read',
  CUSTOMER_MANAGE = 'customer:manage',
  SALES_ORDER_READ = 'sales_order:read',
  SALES_ORDER_CREATE = 'sales_order:create',
  SALES_ORDER_APPROVE = 'sales_order:approve',

  // Manufacturing & Quality
  MANUFACTURING_READ = 'manufacturing:read',
  MANUFACTURING_MANAGE = 'manufacturing:manage',
  QC_READ = 'qc:read',
  QC_MANAGE = 'qc:manage',

  // Accounting
  ACCOUNTING_READ = 'accounting:read',
  ACCOUNTING_MANAGE = 'accounting:manage',

  // Reports
  REPORT_VIEW = 'report:view',
  REPORT_EXPORT = 'report:export'
}

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  [UserRole.SUPER_ADMIN]: Object.values(Permission),
  [UserRole.FACTORY_OWNER]: Object.values(Permission),

  [UserRole.DEPARTMENT_MANAGER]: [
    Permission.TENANT_READ,
    Permission.DEPARTMENT_READ,
    Permission.USER_READ,
    Permission.PRODUCT_READ,
    Permission.WAREHOUSE_READ,
    Permission.STOCK_READ,
    Permission.STOCK_RECEIVE,
    Permission.STOCK_ISSUE,
    Permission.STOCK_TRANSFER,
    Permission.STOCK_ADJUST,
    Permission.SUPPLIER_READ,
    Permission.SUPPLIER_MANAGE,
    Permission.PURCHASE_ORDER_READ,
    Permission.PURCHASE_ORDER_CREATE,
    Permission.PURCHASE_ORDER_APPROVE,
    Permission.CUSTOMER_READ,
    Permission.CUSTOMER_MANAGE,
    Permission.SALES_ORDER_READ,
    Permission.SALES_ORDER_CREATE,
    Permission.SALES_ORDER_APPROVE,
    Permission.MANUFACTURING_READ,
    Permission.MANUFACTURING_MANAGE,
    Permission.QC_READ,
    Permission.REPORT_VIEW,
    Permission.REPORT_EXPORT
  ],

  [UserRole.STOREKEEPER]: [
    Permission.DEPARTMENT_READ,
    Permission.PRODUCT_READ,
    Permission.WAREHOUSE_READ,
    Permission.STOCK_READ,
    Permission.STOCK_RECEIVE,
    Permission.STOCK_ISSUE,
    Permission.STOCK_TRANSFER,
    Permission.STOCK_ADJUST,
    Permission.PURCHASE_ORDER_READ,
    Permission.REPORT_VIEW
  ],

  [UserRole.SALES_USER]: [
    Permission.DEPARTMENT_READ,
    Permission.PRODUCT_READ,
    Permission.CUSTOMER_READ,
    Permission.CUSTOMER_MANAGE,
    Permission.SALES_ORDER_READ,
    Permission.SALES_ORDER_CREATE,
    Permission.STOCK_READ,
    Permission.REPORT_VIEW
  ],

  [UserRole.ACCOUNTANT]: [
    Permission.TENANT_READ,
    Permission.DEPARTMENT_READ,
    Permission.PRODUCT_READ,
    Permission.SUPPLIER_READ,
    Permission.CUSTOMER_READ,
    Permission.PURCHASE_ORDER_READ,
    Permission.SALES_ORDER_READ,
    Permission.ACCOUNTING_READ,
    Permission.ACCOUNTING_MANAGE,
    Permission.STOCK_READ,
    Permission.REPORT_VIEW,
    Permission.REPORT_EXPORT
  ],

  [UserRole.VIEWER]: [
    Permission.TENANT_READ,
    Permission.DEPARTMENT_READ,
    Permission.PRODUCT_READ,
    Permission.STOCK_READ,
    Permission.REPORT_VIEW
  ]
};


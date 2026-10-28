import { AsyncLocalStorage } from 'async_hooks';
import { TenantIsolationViolationError } from '../errors/app-error';

export interface TenantContext {
  tenantId: string;
  userId?: string;
  role?: string;
  departmentId?: string;
  permissions?: string[];
  bypassTenantContext?: boolean;
}

export const tenantStorage = new AsyncLocalStorage<TenantContext>();

export function getTenantContext(): TenantContext | undefined {
  return tenantStorage.getStore();
}

export function getTenantId(): string {
  const store = tenantStorage.getStore();
  if (store?.bypassTenantContext) {
    return store.tenantId || 'SYSTEM_BYPASS';
  }
  if (!store || !store.tenantId) {
    throw new TenantIsolationViolationError('Tenant context is missing in execution thread');
  }
  return store.tenantId;
}

export function runWithTenantContext<T>(context: TenantContext, callback: () => T | Promise<T>): T | Promise<T> {
  return tenantStorage.run(context, callback);
}

export function runWithBypassTenant<T>(callback: () => T | Promise<T>): T | Promise<T> {
  return tenantStorage.run({ tenantId: 'SYSTEM', bypassTenantContext: true }, callback);
}


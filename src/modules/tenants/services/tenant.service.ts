import { ClientSession } from 'mongoose';
import { TenantRepository } from '../repositories/tenant.repository';
import { ITenant, TenantPlan, TenantStatus, PLAN_LIMITS } from '../models/tenant.model';
import { ConflictError, NotFoundError } from '../../../core/errors/app-error';

export interface CreateTenantDTO {
  name: string;
  code: string;
  plan?: TenantPlan;
  settings?: Partial<ITenant['settings']>;
  featureFlags?: Partial<ITenant['featureFlags']>;
}

export interface UpdateTenantDTO {
  name?: string;
  settings?: Partial<ITenant['settings']>;
  featureFlags?: Partial<ITenant['featureFlags']>;
}

export class TenantService {
  constructor(private tenantRepository: TenantRepository = new TenantRepository()) {}

  async createTenant(dto: CreateTenantDTO, session?: ClientSession): Promise<ITenant> {
    const existing = await this.tenantRepository.findByCode(dto.code, session);
    if (existing) {
      throw new ConflictError(`Tenant code '${dto.code}' is already registered`);
    }

    const plan = dto.plan || 'basic';
    const limits = PLAN_LIMITS[plan];

    return this.tenantRepository.create(
      {
        name: dto.name,
        code: dto.code.toLowerCase().trim(),
        plan,
        limits,
        status: 'active',
        settings: {
          currency: dto.settings?.currency || 'USD',
          taxRate: dto.settings?.taxRate ?? 0,
          valuationMethod: dto.settings?.valuationMethod || 'FIFO',
          fiscalYearStart: dto.settings?.fiscalYearStart || '01-01',
          timezone: dto.settings?.timezone || 'UTC',
          language: dto.settings?.language || 'en'
        },
        featureFlags: {
          enableHr: dto.featureFlags?.enableHr ?? false,
          enableMaintenance: dto.featureFlags?.enableMaintenance ?? true,
          enableAccounting: dto.featureFlags?.enableAccounting ?? true,
          enableManufacturing: dto.featureFlags?.enableManufacturing ?? true,
          enableQuality: dto.featureFlags?.enableQuality ?? true
        }
      },
      session
    );
  }

  async getTenantById(id: string): Promise<ITenant> {
    const tenant = await this.tenantRepository.findById(id);
    if (!tenant) {
      throw new NotFoundError(`Tenant with id '${id}' not found`);
    }
    return tenant;
  }

  async updateTenant(id: string, updateData: UpdateTenantDTO): Promise<ITenant> {
    const updated = await this.tenantRepository.update(id, updateData);
    if (!updated) {
      throw new NotFoundError(`Tenant with id '${id}' not found`);
    }
    return updated;
  }

  async listTenants(page: number = 1, limit: number = 20, status?: string): Promise<{ tenants: ITenant[]; total: number; page: number; totalPages: number }> {
    const filter: Record<string, any> = {};
    if (status) filter.status = status;

    const skip = (page - 1) * limit;
    const { tenants, total } = await this.tenantRepository.findAll(filter, skip, limit);
    return {
      tenants,
      total,
      page,
      totalPages: Math.ceil(total / limit)
    };
  }

  async updateStatus(id: string, status: TenantStatus): Promise<ITenant> {
    const updated = await this.tenantRepository.updateStatus(id, status);
    if (!updated) {
      throw new NotFoundError(`Tenant with id '${id}' not found`);
    }
    return updated;
  }

  async updatePlan(id: string, plan: TenantPlan): Promise<ITenant> {
    const limits = PLAN_LIMITS[plan];
    const updated = await this.tenantRepository.updatePlan(id, plan, limits);
    if (!updated) {
      throw new NotFoundError(`Tenant with id '${id}' not found`);
    }
    return updated;
  }
}

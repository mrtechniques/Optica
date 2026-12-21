import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountNature, AccountSubtype, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../../core/audit/audit.service';
import {
  CreateAccountGroupDto,
  CreateCostCentreDto,
  CreateLedgerAccountDto,
  SetOpeningBalanceDto,
  SetupAccountingDto,
  UpdateLedgerAccountDto,
} from './dto/accounting.dto';
import { SYSTEM_LEDGER_CODES, toDecimal, toNum } from './accounting-helpers';
import { FiscalYearService } from './fiscal-year.service';

interface StandardGroupSeed {
  code: string;
  name: string;
  nature: AccountNature;
  parentCode?: string;
}

interface StandardLedgerSeed {
  code: string;
  name: string;
  groupCode: string;
  nature: AccountNature;
  subtype: AccountSubtype;
  systemCode: string;
  description: string;
}

const STANDARD_GROUPS: StandardGroupSeed[] = [
  { code: 'ASSETS', name: 'Assets', nature: 'ASSET' },
  {
    code: 'CURRENT_ASSETS',
    name: 'Current Assets',
    nature: 'ASSET',
    parentCode: 'ASSETS',
  },
  {
    code: 'FIXED_ASSETS',
    name: 'Fixed Assets',
    nature: 'ASSET',
    parentCode: 'ASSETS',
  },
  {
    code: 'CASH_BANK',
    name: 'Cash & Bank Balances',
    nature: 'ASSET',
    parentCode: 'CURRENT_ASSETS',
  },
  {
    code: 'SUNDRY_DEBTORS',
    name: 'Sundry Debtors',
    nature: 'ASSET',
    parentCode: 'CURRENT_ASSETS',
  },
  {
    code: 'INVENTORY_GRP',
    name: 'Stock-in-Hand',
    nature: 'ASSET',
    parentCode: 'CURRENT_ASSETS',
  },
  {
    code: 'INPUT_GST_GRP',
    name: 'Input Tax Credit (GST)',
    nature: 'ASSET',
    parentCode: 'CURRENT_ASSETS',
  },

  { code: 'LIABILITIES', name: 'Liabilities', nature: 'LIABILITY' },
  {
    code: 'CURRENT_LIAB',
    name: 'Current Liabilities',
    nature: 'LIABILITY',
    parentCode: 'LIABILITIES',
  },
  {
    code: 'SUNDRY_CREDITORS',
    name: 'Sundry Creditors',
    nature: 'LIABILITY',
    parentCode: 'CURRENT_LIAB',
  },
  {
    code: 'DUTIES_TAXES',
    name: 'Duties & Taxes',
    nature: 'LIABILITY',
    parentCode: 'CURRENT_LIAB',
  },

  { code: 'EQUITY_GRP', name: 'Capital & Equity', nature: 'EQUITY' },

  { code: 'INCOME_GRP', name: 'Income', nature: 'INCOME' },
  {
    code: 'DIRECT_INCOME',
    name: 'Direct Income',
    nature: 'INCOME',
    parentCode: 'INCOME_GRP',
  },
  {
    code: 'INDIRECT_INCOME',
    name: 'Indirect Income',
    nature: 'INCOME',
    parentCode: 'INCOME_GRP',
  },

  { code: 'EXPENSES_GRP', name: 'Expenses', nature: 'EXPENSE' },
  {
    code: 'DIRECT_EXPENSES',
    name: 'Direct Expenses',
    nature: 'EXPENSE',
    parentCode: 'EXPENSES_GRP',
  },
  {
    code: 'INDIRECT_EXPENSES',
    name: 'Indirect Expenses',
    nature: 'EXPENSE',
    parentCode: 'EXPENSES_GRP',
  },
];

const STANDARD_LEDGERS: StandardLedgerSeed[] = [
  {
    code: '1001',
    name: 'Cash in Hand',
    groupCode: 'CASH_BANK',
    nature: 'ASSET',
    subtype: 'CASH',
    systemCode: SYSTEM_LEDGER_CODES.CASH_IN_HAND,
    description: 'Primary cash counter ledger',
  },
  {
    code: '1002',
    name: 'Primary Bank Account',
    groupCode: 'CASH_BANK',
    nature: 'ASSET',
    subtype: 'BANK',
    systemCode: SYSTEM_LEDGER_CODES.BANK_DEFAULT,
    description: 'Default bank & UPI settlement ledger',
  },
  {
    code: '1101',
    name: 'Sundry Debtors (Customers)',
    groupCode: 'SUNDRY_DEBTORS',
    nature: 'ASSET',
    subtype: 'SUNDRY_DEBTOR',
    systemCode: SYSTEM_LEDGER_CODES.SUNDRY_DEBTORS,
    description: 'Accounts receivable from retail & clinic customers',
  },
  {
    code: '1201',
    name: 'Stock-in-Hand (Optical Inventory)',
    groupCode: 'INVENTORY_GRP',
    nature: 'ASSET',
    subtype: 'STOCK_IN_HAND',
    systemCode: SYSTEM_LEDGER_CODES.STOCK_IN_HAND,
    description:
      'Inventory asset for frames, lenses, contact lenses & accessories',
  },
  {
    code: '1301',
    name: 'Input CGST',
    groupCode: 'INPUT_GST_GRP',
    nature: 'ASSET',
    subtype: 'INPUT_TAX_CREDIT',
    systemCode: SYSTEM_LEDGER_CODES.INPUT_CGST,
    description: 'Input Central GST recoverable on purchases',
  },
  {
    code: '1302',
    name: 'Input SGST',
    groupCode: 'INPUT_GST_GRP',
    nature: 'ASSET',
    subtype: 'INPUT_TAX_CREDIT',
    systemCode: SYSTEM_LEDGER_CODES.INPUT_SGST,
    description: 'Input State GST recoverable on purchases',
  },
  {
    code: '1303',
    name: 'Input IGST',
    groupCode: 'INPUT_GST_GRP',
    nature: 'ASSET',
    subtype: 'INPUT_TAX_CREDIT',
    systemCode: SYSTEM_LEDGER_CODES.INPUT_IGST,
    description: 'Input Integrated GST recoverable on inter-state purchases',
  },
  {
    code: '1501',
    name: 'Optical Equipment & Fixed Assets',
    groupCode: 'FIXED_ASSETS',
    nature: 'ASSET',
    subtype: 'FIXED_ASSET',
    systemCode: SYSTEM_LEDGER_CODES.FIXED_ASSETS_DEFAULT,
    description: 'Optometry & store fixed assets',
  },
  {
    code: '1502',
    name: 'Accumulated Depreciation',
    groupCode: 'FIXED_ASSETS',
    nature: 'ASSET',
    subtype: 'FIXED_ASSET',
    systemCode: SYSTEM_LEDGER_CODES.ACCUMULATED_DEPRECIATION,
    description: 'Contra-asset for accumulated fixed asset depreciation',
  },
  {
    code: '2001',
    name: 'Sundry Creditors (Suppliers & Labs)',
    groupCode: 'SUNDRY_CREDITORS',
    nature: 'LIABILITY',
    subtype: 'SUNDRY_CREDITOR',
    systemCode: SYSTEM_LEDGER_CODES.SUNDRY_CREDITORS,
    description: 'Accounts payable to suppliers & optical laboratories',
  },
  {
    code: '2101',
    name: 'Output CGST',
    groupCode: 'DUTIES_TAXES',
    nature: 'LIABILITY',
    subtype: 'DUTIES_AND_TAXES',
    systemCode: SYSTEM_LEDGER_CODES.OUTPUT_CGST,
    description: 'Output Central GST payable on sales',
  },
  {
    code: '2102',
    name: 'Output SGST',
    groupCode: 'DUTIES_TAXES',
    nature: 'LIABILITY',
    subtype: 'DUTIES_AND_TAXES',
    systemCode: SYSTEM_LEDGER_CODES.OUTPUT_SGST,
    description: 'Output State GST payable on sales',
  },
  {
    code: '2103',
    name: 'Output IGST',
    groupCode: 'DUTIES_TAXES',
    nature: 'LIABILITY',
    subtype: 'DUTIES_AND_TAXES',
    systemCode: SYSTEM_LEDGER_CODES.OUTPUT_IGST,
    description: 'Output Integrated GST payable on inter-state sales',
  },
  {
    code: '3001',
    name: 'Opening Balance Equity',
    groupCode: 'EQUITY_GRP',
    nature: 'EQUITY',
    subtype: 'CAPITAL',
    systemCode: SYSTEM_LEDGER_CODES.OPENING_BALANCE_EQUITY,
    description: 'Offset account for initial ledger opening balances',
  },
  {
    code: '4001',
    name: 'Optical Sales & Consultation Revenue',
    groupCode: 'DIRECT_INCOME',
    nature: 'INCOME',
    subtype: 'SALES_ACCOUNT',
    systemCode: SYSTEM_LEDGER_CODES.SALES_REVENUE,
    description: 'Revenue from spectacle, lens, retail & clinic sales',
  },
  {
    code: '5001',
    name: 'Purchases Account',
    groupCode: 'DIRECT_EXPENSES',
    nature: 'EXPENSE',
    subtype: 'PURCHASE_ACCOUNT',
    systemCode: SYSTEM_LEDGER_CODES.PURCHASE_ACCOUNT,
    description: 'Purchases of optical frames, lenses & stock',
  },
  {
    code: '5002',
    name: 'Cost of Goods Sold',
    groupCode: 'DIRECT_EXPENSES',
    nature: 'EXPENSE',
    subtype: 'COST_OF_GOODS_SOLD',
    systemCode: SYSTEM_LEDGER_CODES.COGS,
    description: 'Cost of goods sold on optical sales',
  },
  {
    code: '5003',
    name: 'Optical Lab Processing Expenses',
    groupCode: 'DIRECT_EXPENSES',
    nature: 'EXPENSE',
    subtype: 'DIRECT_EXPENSE',
    systemCode: SYSTEM_LEDGER_CODES.LAB_EXPENSES,
    description: 'Outsourced optical laboratory edging & surfacing expenses',
  },
  {
    code: '6001',
    name: 'Depreciation Expense',
    groupCode: 'INDIRECT_EXPENSES',
    nature: 'EXPENSE',
    subtype: 'DEPRECIATION',
    systemCode: SYSTEM_LEDGER_CODES.DEPRECIATION_EXPENSE,
    description: 'Periodic depreciation expense on fixed assets',
  },
  {
    code: '1003',
    name: 'Petty Cash',
    groupCode: 'CASH_BANK',
    nature: 'ASSET',
    subtype: 'CASH',
    systemCode: SYSTEM_LEDGER_CODES.PETTY_CASH,
    description: 'Branch petty cash fund control account',
  },
  {
    code: '6002',
    name: 'Shop & Administrative Expenses',
    groupCode: 'INDIRECT_EXPENSES',
    nature: 'EXPENSE',
    subtype: 'INDIRECT_EXPENSE',
    systemCode: SYSTEM_LEDGER_CODES.SHOP_EXPENSES,
    description: 'Operating shop expenses (rent, utilities, maintenance, etc.)',
  },
  {
    code: '6003',
    name: 'Round-Off Adjustment',
    groupCode: 'INDIRECT_EXPENSES',
    nature: 'EXPENSE',
    subtype: 'INDIRECT_EXPENSE',
    systemCode: SYSTEM_LEDGER_CODES.ROUND_OFF,
    description: 'Invoice round-off adjustment account',
  },
  {
    code: '6004',
    name: 'Cash Shortage / Excess',
    groupCode: 'INDIRECT_EXPENSES',
    nature: 'EXPENSE',
    subtype: 'INDIRECT_EXPENSE',
    systemCode: SYSTEM_LEDGER_CODES.CASH_SHORT_EXCESS,
    description:
      'Petty cash physical reconciliation shortage/excess adjustments',
  },
];

@Injectable()
export class ChartOfAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly fiscalYearService: FiscalYearService,
  ) {}

  async setupAccounting(
    organizationId: string,
    actorUserId: string,
    dto: SetupAccountingDto,
  ) {
    const startMonth = dto.financialYearStartMonth ?? 4;

    const result = await this.prisma.$transaction(async (tx) => {
      const settings = await tx.accountingSettings.upsert({
        where: { organizationId },
        create: {
          organizationId,
          isInitialized: true,
          financialYearStartMonth: startMonth,
          requireVoucherApproval: dto.requireVoucherApproval ?? false,
          allowVoucherSelfApproval: dto.allowVoucherSelfApproval ?? false,
          voucherApprovalThreshold: toDecimal(
            dto.voucherApprovalThreshold ?? 0,
          ),
        },
        update: {
          isInitialized: true,
          financialYearStartMonth: startMonth,
          ...(dto.requireVoucherApproval !== undefined
            ? { requireVoucherApproval: dto.requireVoucherApproval }
            : {}),
          ...(dto.allowVoucherSelfApproval !== undefined
            ? { allowVoucherSelfApproval: dto.allowVoucherSelfApproval }
            : {}),
          ...(dto.voucherApprovalThreshold !== undefined
            ? {
                voucherApprovalThreshold: toDecimal(
                  dto.voucherApprovalThreshold,
                ),
              }
            : {}),
        },
      });

      const groupIdByCode = new Map<string, string>();
      for (const seed of STANDARD_GROUPS) {
        const parentGroupId = seed.parentCode
          ? (groupIdByCode.get(seed.parentCode) ?? null)
          : null;
        const group = await tx.accountGroup.upsert({
          where: { organizationId_code: { organizationId, code: seed.code } },
          create: {
            organizationId,
            code: seed.code,
            name: seed.name,
            nature: seed.nature,
            parentGroupId,
            isSystem: true,
          },
          update: {},
        });
        groupIdByCode.set(seed.code, group.id);
      }

      let createdLedgers = 0;
      for (const seed of STANDARD_LEDGERS) {
        const groupId = groupIdByCode.get(seed.groupCode);
        if (!groupId) continue;
        const existing = await tx.ledgerAccount.findFirst({
          where: {
            organizationId,
            OR: [{ code: seed.code }, { systemCode: seed.systemCode }],
          },
        });
        if (!existing) {
          await tx.ledgerAccount.create({
            data: {
              organizationId,
              groupId,
              code: seed.code,
              name: seed.name,
              nature: seed.nature,
              subtype: seed.subtype,
              systemCode: seed.systemCode,
              isSystem: true,
              isActive: true,
              description: seed.description,
            },
          });
          createdLedgers += 1;
        }
      }

      // Ensure at least one fiscal year covers today
      const existingFyCount = await tx.fiscalYear.count({
        where: { organizationId },
      });
      if (existingFyCount === 0) {
        const now = new Date();
        const year = now.getUTCFullYear();
        const month = now.getUTCMonth() + 1;
        const fyStartYear = month >= startMonth ? year : year - 1;
        const fyStart = new Date(Date.UTC(fyStartYear, startMonth - 1, 1));
        const fyEnd = new Date(Date.UTC(fyStartYear + 1, startMonth - 1, 0));
        const fyCode = `FY${fyStartYear}-${String((fyStartYear + 1) % 100).padStart(2, '0')}`;
        await this.fiscalYearService.createFiscalYearWithPeriodsTx(
          tx,
          organizationId,
          {
            code: fyCode,
            name: `Financial Year ${fyStartYear}-${String((fyStartYear + 1) % 100).padStart(2, '0')}`,
            startDate: fyStart,
            endDate: fyEnd,
            isCurrent: true,
          },
        );
      }

      // Ensure default branch cost centres
      const branches = await tx.branch.findMany({
        where: { organizationId, deletedAt: null },
        select: { id: true, code: true, name: true },
      });
      for (const branch of branches) {
        const ccCode = `BR-${branch.code.toUpperCase()}`.slice(0, 40);
        await tx.costCentre.upsert({
          where: { organizationId_code: { organizationId, code: ccCode } },
          create: {
            organizationId,
            branchId: branch.id,
            code: ccCode,
            name: `${branch.name} Cost Centre`.slice(0, 120),
            category: 'BRANCH',
            isActive: true,
          },
          update: {},
        });
      }

      return {
        settings: {
          ...settings,
          voucherApprovalThreshold: toNum(settings.voucherApprovalThreshold),
        },
        groupsCount: groupIdByCode.size,
        createdLedgers,
      };
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.setup.initialized',
      entityType: 'AccountingSettings',
      entityId: result.settings.id,
      metadata: {
        groupsCount: result.groupsCount,
        createdLedgers: result.createdLedgers,
      },
    });

    return result;
  }

  async resolveSystemLedgerTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    systemCode: string,
  ) {
    let ledger = await tx.ledgerAccount.findFirst({
      where: { organizationId, systemCode, isActive: true },
    });
    if (!ledger) {
      const seed = STANDARD_LEDGERS.find((s) => s.systemCode === systemCode);
      if (seed) {
        const grp = await tx.accountGroup.findFirst({
          where: { organizationId, code: seed.groupCode },
        });
        if (grp) {
          ledger = await tx.ledgerAccount.upsert({
            where: {
              organizationId_code: { organizationId, code: seed.code },
            },
            create: {
              organizationId,
              groupId: grp.id,
              code: seed.code,
              name: seed.name,
              nature: seed.nature,
              subtype: seed.subtype,
              systemCode: seed.systemCode,
              isSystem: true,
              description: seed.description,
            },
            update: { isActive: true },
          });
        }
      }
    }
    if (!ledger) {
      throw new BadRequestException(
        `System ledger ${systemCode} is missing or inactive. Run accounting setup first.`,
      );
    }
    return ledger;
  }

  async listAccountGroups(organizationId: string) {
    return this.prisma.accountGroup.findMany({
      where: { organizationId },
      include: {
        parentGroup: { select: { id: true, code: true, name: true } },
        _count: { select: { ledgers: true } },
      },
      orderBy: [{ nature: 'asc' }, { code: 'asc' }],
    });
  }

  async createAccountGroup(
    organizationId: string,
    actorUserId: string,
    dto: CreateAccountGroupDto,
  ) {
    const existing = await this.prisma.accountGroup.findUnique({
      where: { organizationId_code: { organizationId, code: dto.code.trim() } },
    });
    if (existing) {
      throw new ConflictException(
        `Account group code ${dto.code} already exists.`,
      );
    }

    if (dto.parentGroupId) {
      const parent = await this.prisma.accountGroup.findFirst({
        where: { id: dto.parentGroupId, organizationId },
      });
      if (!parent) {
        throw new NotFoundException('Parent account group not found.');
      }
      if (parent.nature !== dto.nature) {
        throw new BadRequestException(
          `Child group nature (${dto.nature}) must match parent group nature (${parent.nature}).`,
        );
      }
    }

    const group = await this.prisma.accountGroup.create({
      data: {
        organizationId,
        code: dto.code.trim(),
        name: dto.name.trim(),
        nature: dto.nature,
        parentGroupId: dto.parentGroupId ?? null,
        isSystem: false,
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.group.created',
      entityType: 'AccountGroup',
      entityId: group.id,
      metadata: { code: group.code, name: group.name, nature: group.nature },
    });

    return group;
  }

  async listLedgerAccounts(
    organizationId: string,
    filters?: { nature?: AccountNature; activeOnly?: boolean; search?: string },
  ) {
    const where: Prisma.LedgerAccountWhereInput = {
      organizationId,
      ...(filters?.nature ? { nature: filters.nature } : {}),
      ...(filters?.activeOnly ? { isActive: true } : {}),
      ...(filters?.search
        ? {
            OR: [
              { code: { contains: filters.search, mode: 'insensitive' } },
              { name: { contains: filters.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    return this.prisma.ledgerAccount.findMany({
      where,
      include: {
        group: { select: { id: true, code: true, name: true, nature: true } },
      },
      orderBy: [{ code: 'asc' }],
    });
  }

  async getLedgerAccount(organizationId: string, ledgerId: string) {
    const ledger = await this.prisma.ledgerAccount.findFirst({
      where: { id: ledgerId, organizationId },
      include: {
        group: { select: { id: true, code: true, name: true, nature: true } },
        openingBalances: {
          include: {
            fiscalYear: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });
    if (!ledger) {
      throw new NotFoundException('Ledger account not found.');
    }
    return {
      ...ledger,
      openingBalances: ledger.openingBalances.map((ob) => ({
        ...ob,
        debitBalance: toNum(ob.debitBalance),
        creditBalance: toNum(ob.creditBalance),
      })),
    };
  }

  async createLedgerAccount(
    organizationId: string,
    actorUserId: string,
    dto: CreateLedgerAccountDto,
  ) {
    const group = await this.prisma.accountGroup.findFirst({
      where: { id: dto.groupId, organizationId },
    });
    if (!group) {
      throw new NotFoundException('Account group not found.');
    }
    if (group.nature !== dto.nature) {
      throw new BadRequestException(
        `Ledger nature (${dto.nature}) must match account group nature (${group.nature}).`,
      );
    }

    const existing = await this.prisma.ledgerAccount.findUnique({
      where: { organizationId_code: { organizationId, code: dto.code.trim() } },
    });
    if (existing) {
      throw new ConflictException(`Ledger code ${dto.code} already exists.`);
    }

    const ledger = await this.prisma.ledgerAccount.create({
      data: {
        organizationId,
        groupId: group.id,
        code: dto.code.trim(),
        name: dto.name.trim(),
        nature: dto.nature,
        subtype: dto.subtype,
        isSystem: false,
        isActive: true,
        description: dto.description?.trim() ?? null,
      },
      include: {
        group: { select: { id: true, code: true, name: true, nature: true } },
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.ledger.created',
      entityType: 'LedgerAccount',
      entityId: ledger.id,
      metadata: { code: ledger.code, name: ledger.name, nature: ledger.nature },
    });

    return ledger;
  }

  async updateLedgerAccount(
    organizationId: string,
    actorUserId: string,
    ledgerId: string,
    dto: UpdateLedgerAccountDto,
  ) {
    const existing = await this.prisma.ledgerAccount.findFirst({
      where: { id: ledgerId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Ledger account not found.');
    }

    if (dto.groupId) {
      const group = await this.prisma.accountGroup.findFirst({
        where: { id: dto.groupId, organizationId },
      });
      if (!group) {
        throw new NotFoundException('Account group not found.');
      }
      if (group.nature !== existing.nature) {
        throw new BadRequestException(
          'Cannot move ledger to a group with a different account nature.',
        );
      }
    }

    const updated = await this.prisma.ledgerAccount.update({
      where: { id: existing.id },
      data: {
        ...(dto.groupId ? { groupId: dto.groupId } : {}),
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
      },
      include: {
        group: { select: { id: true, code: true, name: true, nature: true } },
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.ledger.updated',
      entityType: 'LedgerAccount',
      entityId: updated.id,
      metadata: { name: updated.name, isActive: updated.isActive },
    });

    return updated;
  }

  async deactivateLedgerAccount(
    organizationId: string,
    actorUserId: string,
    ledgerId: string,
  ) {
    const existing = await this.prisma.ledgerAccount.findFirst({
      where: { id: ledgerId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Ledger account not found.');
    }
    if (existing.isSystem) {
      throw new BadRequestException(
        'System ledger accounts cannot be deactivated.',
      );
    }

    const updated = await this.prisma.ledgerAccount.update({
      where: { id: existing.id },
      data: { isActive: false },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.ledger.deactivated',
      entityType: 'LedgerAccount',
      entityId: updated.id,
      metadata: { code: updated.code },
    });

    return updated;
  }

  async listOpeningBalances(organizationId: string, fiscalYearId?: string) {
    const rows = await this.prisma.ledgerOpeningBalance.findMany({
      where: {
        organizationId,
        ...(fiscalYearId ? { fiscalYearId } : {}),
      },
      include: {
        fiscalYear: { select: { id: true, code: true, name: true } },
        ledgerAccount: {
          select: { id: true, code: true, name: true, nature: true },
        },
      },
      orderBy: [{ ledgerAccount: { code: 'asc' } }],
    });

    return rows.map((r) => ({
      ...r,
      debitBalance: toNum(r.debitBalance),
      creditBalance: toNum(r.creditBalance),
    }));
  }

  async setOpeningBalance(
    organizationId: string,
    actorUserId: string,
    dto: SetOpeningBalanceDto,
  ) {
    const fy = await this.prisma.fiscalYear.findFirst({
      where: { id: dto.fiscalYearId, organizationId },
    });
    if (!fy) {
      throw new NotFoundException('Fiscal year not found.');
    }
    if (fy.isClosed) {
      throw new BadRequestException(
        'Cannot modify opening balances for a closed fiscal year.',
      );
    }

    const ledger = await this.prisma.ledgerAccount.findFirst({
      where: { id: dto.ledgerAccountId, organizationId },
    });
    if (!ledger) {
      throw new NotFoundException('Ledger account not found.');
    }

    const dr = toDecimal(dto.debitBalance);
    const cr = toDecimal(dto.creditBalance);
    if (dr.gt(0) && cr.gt(0)) {
      throw new BadRequestException(
        'Opening balance cannot have both non-zero debit and credit amounts.',
      );
    }

    const record = await this.prisma.ledgerOpeningBalance.upsert({
      where: {
        fiscalYearId_ledgerAccountId: {
          fiscalYearId: fy.id,
          ledgerAccountId: ledger.id,
        },
      },
      create: {
        organizationId,
        fiscalYearId: fy.id,
        ledgerAccountId: ledger.id,
        debitBalance: dr,
        creditBalance: cr,
      },
      update: {
        debitBalance: dr,
        creditBalance: cr,
      },
      include: {
        fiscalYear: { select: { id: true, code: true, name: true } },
        ledgerAccount: {
          select: { id: true, code: true, name: true, nature: true },
        },
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.opening_balance.set',
      entityType: 'LedgerOpeningBalance',
      entityId: record.id,
      metadata: {
        fiscalYearCode: fy.code,
        ledgerCode: ledger.code,
        debitBalance: toNum(dr),
        creditBalance: toNum(cr),
      },
    });

    return {
      ...record,
      debitBalance: toNum(record.debitBalance),
      creditBalance: toNum(record.creditBalance),
    };
  }

  async listCostCentres(organizationId: string) {
    return this.prisma.costCentre.findMany({
      where: { organizationId },
      include: {
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: { code: 'asc' },
    });
  }

  async createCostCentre(
    organizationId: string,
    actorUserId: string,
    dto: CreateCostCentreDto,
  ) {
    const existing = await this.prisma.costCentre.findUnique({
      where: { organizationId_code: { organizationId, code: dto.code.trim() } },
    });
    if (existing) {
      throw new ConflictException(
        `Cost centre code ${dto.code} already exists.`,
      );
    }

    if (dto.branchId) {
      const branch = await this.prisma.branch.findFirst({
        where: { id: dto.branchId, organizationId, deletedAt: null },
      });
      if (!branch) {
        throw new NotFoundException('Branch not found in organization.');
      }
    }

    const cc = await this.prisma.costCentre.create({
      data: {
        organizationId,
        branchId: dto.branchId ?? null,
        code: dto.code.trim(),
        name: dto.name.trim(),
        category: dto.category?.trim() ?? 'BRANCH',
        isActive: true,
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.cost_centre.created',
      entityType: 'CostCentre',
      entityId: cc.id,
      metadata: { code: cc.code, name: cc.name },
    });

    return cc;
  }
}

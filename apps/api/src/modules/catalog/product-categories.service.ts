import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_OPTICAL_CATEGORIES } from '@optica/validators';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateProductCategoryDto,
  UpdateProductCategoryDto,
} from './dto/catalog.dto';

@Injectable()
export class ProductCategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listCategories(context: FullTenantContext) {
    return this.prisma.productCategory.findMany({
      where: { organizationId: context.organizationId },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
      include: {
        parent: { select: { id: true, code: true, name: true } },
        _count: {
          select: { products: true, subcategoryProducts: true, children: true },
        },
      },
    });
  }

  async seedDefaultCategories(context: FullTenantContext) {
    let createdCount = 0;

    await this.prisma.$transaction(async (tx) => {
      for (let i = 0; i < DEFAULT_OPTICAL_CATEGORIES.length; i += 1) {
        const rootDef = DEFAULT_OPTICAL_CATEGORIES[i];
        let parent = await tx.productCategory.findUnique({
          where: {
            organizationId_code: {
              organizationId: context.organizationId,
              code: rootDef.code,
            },
          },
        });

        if (!parent) {
          parent = await tx.productCategory.create({
            data: {
              organizationId: context.organizationId,
              code: rootDef.code,
              name: rootDef.name,
              productType: rootDef.productType,
              displayOrder: i + 1,
              isActive: true,
            },
          });
          createdCount += 1;
        }

        for (let j = 0; j < rootDef.children.length; j += 1) {
          const childDef = rootDef.children[j];
          const existingChild = await tx.productCategory.findUnique({
            where: {
              organizationId_code: {
                organizationId: context.organizationId,
                code: childDef.code,
              },
            },
          });
          if (!existingChild) {
            await tx.productCategory.create({
              data: {
                organizationId: context.organizationId,
                code: childDef.code,
                name: childDef.name,
                parentId: parent.id,
                productType: childDef.productType,
                displayOrder: j + 1,
                isActive: true,
              },
            });
            createdCount += 1;
          }
        }
      }
    });

    return {
      seededCount: createdCount,
      categories: await this.listCategories(context),
    };
  }

  async createCategory(
    context: FullTenantContext,
    dto: CreateProductCategoryDto,
  ) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.productCategory.findUnique({
      where: {
        organizationId_code: {
          organizationId: context.organizationId,
          code,
        },
      },
    });
    if (existing) {
      throw new ConflictException(`Category code "${code}" already exists`);
    }

    if (dto.parentId) {
      const parent = await this.prisma.productCategory.findFirst({
        where: {
          id: dto.parentId,
          organizationId: context.organizationId,
        },
      });
      if (!parent) {
        throw new NotFoundException(
          'Parent category not found in organization',
        );
      }
    }

    const created = await this.prisma.productCategory.create({
      data: {
        organizationId: context.organizationId,
        code,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        parentId: dto.parentId ?? null,
        productType: dto.productType ?? null,
        displayOrder: dto.displayOrder ?? 0,
        isActive: true,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      action: 'PRODUCT_CATEGORY_CREATED',
      entityType: 'ProductCategory',
      entityId: created.id,
      metadata: { code: created.code, name: created.name },
    });

    return created;
  }

  async updateCategory(
    context: FullTenantContext,
    categoryId: string,
    dto: UpdateProductCategoryDto,
  ) {
    const existing = await this.prisma.productCategory.findFirst({
      where: { id: categoryId, organizationId: context.organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Product category not found');
    }

    if (dto.parentId !== undefined && dto.parentId !== null) {
      if (dto.parentId === categoryId) {
        throw new BadRequestException(
          'A category cannot be its own parent category',
        );
      }
      const parent = await this.prisma.productCategory.findFirst({
        where: {
          id: dto.parentId,
          organizationId: context.organizationId,
        },
      });
      if (!parent) {
        throw new NotFoundException(
          'Parent category not found in organization',
        );
      }
      if (parent.parentId === categoryId) {
        throw new BadRequestException('Circular category hierarchy detected');
      }
    }

    return this.prisma.productCategory.update({
      where: { id: categoryId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.parentId !== undefined ? { parentId: dto.parentId } : {}),
        ...(dto.productType !== undefined
          ? { productType: dto.productType }
          : {}),
        ...(dto.displayOrder !== undefined
          ? { displayOrder: dto.displayOrder }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }
}

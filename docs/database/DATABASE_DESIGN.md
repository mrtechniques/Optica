# Database Design — OPTICA

## Strategy

- **Engine**: PostgreSQL (provider-independent; local Docker `postgres:16-alpine` for development).
- **ORM**: Prisma ORM with versioned migrations (introduced starting with Module 01 / 02 when persistent domain entities are defined).
- **No Premature Schema**: Module 00 establishes Docker PostgreSQL and environment configuration without locking into a hosting provider or creating speculative tables.

## Mandatory Design Standards (For Upcoming Modules)

1. **Identifiers**: UUID primary keys (`@id @default(uuid())`) where appropriate.
2. **Tenant Isolation**: Every tenant-scoped table includes `organizationId` with composite indexes (`[organizationId, ...]`) and foreign keys.
3. **Branch Scoping**: Branch-level operational tables include `branchId`.
4. **Monetary Precision**: Use `Decimal` types (`DECIMAL(14, 2)` or higher precision where required) for all monetary and tax values. Never use floating-point arithmetic.
5. **Auditing & Soft Deletes**: Include `createdAt`, `updatedAt`, and `deletedAt` (soft delete) where appropriate; never silently delete posted accounting vouchers.
6. **Migrations**: All schema changes must use versioned Prisma migrations; never drop or reset a production database.

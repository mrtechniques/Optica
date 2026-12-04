# Module 09 — Spectacle Orders & Lab Management

## Status
**Verified** (`0010_module09_spectacle_orders_labs`)

## Architecture & Key Rules
- **Prescription Integrity**: `SpectaclePrescriptionSnapshot` captures immutable OD/OS snapshots from Module 08 `Prescription` or `ExternalPrescription` at order creation without modifying the source prescription. Access is gated by `spectacle_orders.view_prescription` or `clinic.view_patient_clinical`.
- **Customer / Payer / Wearer / Patient Separation**: `SpectacleOrder` preserves `customerId`, `payerCustomerId`, `orderingCustomerId`, `wearerCustomerId`, and `patientId` independently.
- **Inventory & Frame Reservation**: Frame selection atomically reserves `BranchInventory.reservedQuantity` via `FOR UPDATE`, releases on cancellation, and consumes stock via `InventoryMovementService.applyStockMutation` upon assembly completion (unless already billed via Module 07 `saleId`).
- **Outsourced Laboratory Workflow**: Supports multiple `OpticalLaboratory` profiles (optionally linked to Module 06 `Supplier`), frozen `LaboratoryOrderItem` snapshots on dispatch, duplicate dispatch/receipt prevention, partial/full receipts, and `LaboratoryOrderHistory`.
- **Quality Control, Assembly, Delivery & Remakes**: Failed QC blocks delivery unless explicitly overridden with `spectacle_orders.override_quality_failure` + audit reason. Delivery prevents duplicate completion and activates `SpectacleWarranty`.

## Database Models (`apps/api/prisma/schema.prisma`)
- `SpectacleSequence`, `OpticalLaboratory`
- `SpectacleOrder`, `SpectacleOrderItem`, `SpectacleFrameSelection`, `LensConfiguration`
- `SpectaclePrescriptionSnapshot`, `SpectacleFittingMeasurement`
- `LaboratoryOrder`, `LaboratoryOrderItem`, `LaboratoryOrderHistory`
- `SpectacleQualityInspection`, `SpectacleQualityCheckItem`
- `SpectacleAssembly`, `SpectacleDelivery`, `SpectacleRemake`, `SpectacleWarranty`

## Backend (`apps/api/src/modules/spectacle-orders/`)
- `SpectacleOrdersController` / `SpectacleOrdersService`
- `OrderFulfillmentController` / `OrderFulfillmentService`
- `LaboratoriesController` / `LaboratoriesService`
- `LaboratoryOrdersController` / `LaboratoryOrdersService`

## Frontend (`apps/web/src/app/organization/`)
- `/organization/orders`, `/orders/new`, `/orders/[orderId]`, `/orders/quality-check`, `/orders/assembly`, `/orders/delivery`
- `/organization/labs`, `/labs/new`, `/labs/[labId]`
- `/organization/lab-orders`, `/lab-orders/[labOrderId]`

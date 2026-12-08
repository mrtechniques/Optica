# Spectacle Order Optical Validation

Implemented in `SpectacleOrderValidationService` (`apps/api/src/modules/optical-tools/spectacle-order-validation.service.ts`) for Module 09 `SpectacleOrder`:
- **`BLOCKING_ERROR`**:
  - Missing linked `Prescription` / `externalPrescriptionId` (`MISSING_PRESCRIPTION`).
  - Linked prescription not in `ISSUED` status (`PRESCRIPTION_NOT_ISSUED`).
  - Linked prescription has no eye power entries (`EMPTY_PRESCRIPTION_ITEMS`).
  - Non-zero cylinder without axis (`MISSING_AXIS`).
- **`WARNING`**:
  - Missing PD fitting measurement (`MISSING_PD_MEASUREMENT`).
- **`INFORMATION`**:
  - No in-store frame selection attached (`NO_FRAME_SELECTION`).
- Returns `isReadyForLabDispatch: blockingCount === 0` alongside `findings` and clinical assistance disclaimer.

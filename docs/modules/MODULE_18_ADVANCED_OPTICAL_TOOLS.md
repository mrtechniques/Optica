# Module 18 — Advanced Optical Tools

## Overview
Module 18 provides deterministic, decimal-safe optical calculation assistance, lens compatibility checking, Module 09 spectacle order validation, versioned calculation history with printable HTML reports, and a seeded optical reference library inside the OPTICA modular monolith.

## Scope & Architecture
- **No Duplication**: Reuses Module 08 (`Prescription`), Module 09 (`SpectacleOrder`, `SpectacleFittingMeasurement`), and Module 05 (`Product`, `ProductVariant`) without duplicating clinical or order models.
- **Assistance Only**: Every calculation and validation output includes `isAssistanceOnly: true` and clinical verification disclaimers.
- **Backend Module**: `apps/api/src/modules/optical-tools/`
- **Frontend Workspace**: `apps/web/src/app/organization/optical-tools/*` (13 pages)
- **Database Migration**: `0018_module18_advanced_optical_tools`

# Module 18 — Optical Calculation Architecture & Formula Audit

## 1. Existing Models & Services Reused
- **Module 08 (Clinic & Prescriptions)**: `Patient`, `Prescription`, `PrescriptionItem`, `RefractionRecord`, `ExaminationMeasurement`.
- **Module 09 (Spectacle Orders & Lab)**: `SpectacleOrder`, `SpectacleFrameSelection`, `LensConfiguration`, `SpectacleFittingMeasurement`.
- **Module 05 (Catalog & Inventory)**: `Product`, `ProductVariant` for organization-specific lens material/index/coating availability.

## 2. Authoritative Formula Catalogue & Sign Conventions
1. **Spherical Equivalent**: `SE = Sphere + (Cylinder / 2)` (Units: diopters `D`). Calculated value for reference only; does not replace a full spherocylindrical prescription.
2. **Cylinder Transposition**: `NewSphere = Sphere + Cylinder`, `NewCylinder = -Cylinder`, `NewAxis = ((Axis + 90) % 180) || 180` (`1°–180°`). Preserves optical equivalence without modifying the original issued prescription.
3. **Vertex Distance Compensation**: `F2 = F1 / (1 - d * F1)`, where `d = (vertexOrigMm - vertexTargetMm) / 1000` in metres (`d > 0` when moving closer to the cornea). Applied independently to principal meridians `F_sph = Sphere` and `F_cyl_meridian = Sphere + Cylinder`, then converted back to `(NewSphere, NewCylinder, Axis)`. Denominator `<= 0` is rejected as singular.
4. **Near Addition**: `NearSphere = DistanceSphere + ADD` (`ADD >= 0`, cylinder & axis unchanged). Never estimates ADD from age.
5. **Prentice's Rule (Prism)**: `P = c * |F|` (`c = decentrationMm / 10` cm, `F` in `D`). Base direction derived from documented `(eye, decentrationSign, lensPowerSign)` coordinate rules.
6. **Frame & PD Geometry**: `FramePD = A + DBL`; per-eye horizontal decentration `dec = (FramePD / 2) - monoPd`. Missing measurements fail explicitly rather than being fabricated.

## 3. Precision & Rounding Strategy
- All intermediate calculations execute in `Prisma.Decimal` (8+ significant decimal digits) — zero JavaScript floating-point arithmetic.
- Outputs report exact 2-decimal-place (`ROUND_HALF_UP`) values alongside 0.25 D step notes where relevant.
- Every response includes `isAssistanceOnly: true` and a professional verification notice.

## 4. Schema Design (`0018_module18_advanced_optical_tools`)
- `OpticalFormulaVersion` (`optical_formula_versions`)
- `OpticalCalculationRecord` (`optical_calculation_records`)
- `OpticalReferenceEntry` (`optical_reference_entries`)

# Lens Compatibility Rules

Implemented in `LensCompatibilityService` (`apps/api/src/modules/optical-tools/lens-compatibility.service.ts`):
- Computes maximum principal meridian power `max(|Sphere|, |Sphere + Cylinder|)`.
- Evaluates refractive index options (`1.50 CR-39`, `1.59 Polycarbonate`, `1.60 High Index`, `1.67 High Index`, `1.74 Ultra-High Index`) into `compatibleOptions` and `incompatibleOptions` with edge-thickness guidance.
- Queries Module 05 `Product` (`OPHTHALMIC_LENS`, `CONTACT_LENS`) in the active organization to return `catalogueMatches`.
- Flags missing measurements (`monoPdMm`, `frameA`, `frameDbl`) and photochromic/polarized/progressive notes without blocking manual override.

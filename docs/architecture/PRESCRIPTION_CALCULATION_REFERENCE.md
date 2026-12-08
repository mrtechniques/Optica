# Prescription Calculation Reference

## 1. Spherical Equivalent (SE)
- **Formula**: `SE = Sphere + (Cylinder / 2)`
- **Rounding**: Reported both to exact 2 decimal places (`ROUND_HALF_UP`) and nearest `0.25 D` step.

## 2. Cylinder Transposition
- **Formula**:
  - `NewSphere = Sphere + Cylinder`
  - `NewCylinder = -Cylinder`
  - `NewAxis = ((Axis + 90) mod 180) || 180`
- **Validation**: Non-zero cylinder requires an axis in `1–180`.

## 3. Near Addition
- **Formula**: `NearSphere = DistanceSphere + ADD` (Cylinder and Axis unchanged).
- **Validation**: Negative `ADD` power is rejected (`BadRequestException`).

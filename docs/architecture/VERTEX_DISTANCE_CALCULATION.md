# Vertex Distance Compensation

- **Formula**: `F2 = F1 / (1 - d * F1)` applied independently to both principal meridians:
  - `M1 = Sphere`
  - `M2 = Sphere + Cylinder`
  - Compensated cylinder: `Cyl2 = F2(M2) - F2(M1)`
- **Sign Convention**: `d = (originalVertexMm - targetVertexMm) / 1000` (metres). Positive `d` moves the lens closer to the cornea (e.g., spectacle `12 mm` to contact lens `0 mm`).
- **Safety Guard**: Rejects singular or non-positive denominator (`1 - d * F1 <= 0`) with `BadRequestException`.
- **Strong Rx Flag**: Sets `isStrongPrescription = true` when `max(|M1|, |M2|) >= 4.00 D`.

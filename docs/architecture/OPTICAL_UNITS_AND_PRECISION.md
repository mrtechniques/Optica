# Optical Units and Precision Policy

- **Arithmetic Engine**: All calculations in `optical-math.util.ts` use `Prisma.Decimal` (`decimal.js`) rather than IEEE-754 JavaScript `number` arithmetic to prevent binary floating-point drift.
- **Optical Powers**: Diopters (`D`), formatted to 2 decimal places (`ROUND_HALF_UP`), with nearest `0.25 D` step provided where clinically relevant (SE and Vertex Distance).
- **Axes**: Integer degrees `1–180` (`normalizeAxis`).
- **Linear Frame & Fitting Measurements**: Millimetres (`mm`), formatted to 2 decimal places.
- **Prism**: Prism Diopters (`Δ`), formatted to 2 decimal places, paired with explicit base direction (`BI`, `BO`, `BU`, `BD`, or `NONE`).

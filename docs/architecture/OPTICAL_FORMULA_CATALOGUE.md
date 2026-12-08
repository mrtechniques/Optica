# Optical Formula Catalogue (Module 18)

All formulas are seeded into `optical_formula_versions` with explicit version identifiers:

| Formula Key | Version | Title | Expression |
| --- | --- | --- | --- |
| `SPHERICAL_EQUIVALENT` | `1.0` | Spherical Equivalent | `SE = Sphere + (Cylinder / 2)` |
| `CYLINDER_TRANSPOSITION` | `1.0` | Cylinder Transposition | `NewSph = Sph + Cyl; NewCyl = -Cyl; NewAxis = ((Axis + 90) % 180) || 180` |
| `NEAR_ADDITION` | `1.0` | Near Addition | `NearSphere = DistanceSphere + ADD` |
| `VERTEX_DISTANCE` | `1.0` | Vertex Distance Compensation | `F2 = F1 / (1 - d * F1)` per principal meridian |
| `PRENTICE_RULE` | `1.0` | Prentice's Rule Prism | `P = c * |F|`, `c = decentrationMm / 10` |
| `FRAME_PD_DECENTRATION` | `1.0` | Frame PD & Minimum Blank Size | `FramePD = A + DBL; Dec = (FramePD / 2) - MonoPD; MinBlank = ED + 2 * max(|Dec|)` |

# Module 18 API Reference (`/api/v1/optical-tools`)

All endpoints require Bearer JWT authentication and `optical_tools.*` permissions:
- `POST /optical-tools/prescription/spherical-equivalent`
- `POST /optical-tools/prescription/transposition`
- `POST /optical-tools/prescription/near-addition`
- `POST /optical-tools/prescription/calculate`
- `POST /optical-tools/vertex-distance`
- `POST /optical-tools/prism`
- `POST /optical-tools/pd`
- `POST /optical-tools/frame-measurements`
- `POST /optical-tools/lens-compatibility/check`
- `POST /optical-tools/orders/:id/validate`
- `GET /optical-tools/history`
- `GET /optical-tools/history/:id`
- `POST /optical-tools/history`
- `GET /optical-tools/history/:id/report` (returns `text/html`)
- `GET /optical-tools/reference`

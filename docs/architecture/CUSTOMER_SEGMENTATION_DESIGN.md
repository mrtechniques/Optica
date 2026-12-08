# Customer Segmentation Design

- **Safe Filter Engine (`MarketingCampaignsService.evaluateSegmentCustomers`)**: Evaluates predefined, validated JSON filters (`minPointsBalance`, `tierCode`, `branchId`) via Prisma query builders — zero arbitrary user SQL.
- **Efficiency**: Bounded server-side queries selecting only required IDs and consent flags.

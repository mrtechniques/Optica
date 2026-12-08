# Marketing Campaign Architecture

- **Lifecycle**: `DRAFT` -> `SCHEDULED` (via `approveCampaign`) -> `COMPLETED` (via `executeCampaign`).
- **Module 11 Reuse**: Dispatches through `NotificationDispatcherService.sendNotification()` with per-recipient idempotency keys (`cmp_<campaignId>_<customerId>`) and `MarketingCampaignRecipient` deduplication.

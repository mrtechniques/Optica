# Refund & Cancellation Policy

- **Cancellations**: Supports both `immediate: true` (transitions immediately to `CANCELLED`, stops renewals) and `immediate: false` (`cancelAtPeriodEnd: true`, disables `autoRenew` while preserving access until period end). Existing invoices and tenant data are never deleted.
- **Refunds**: Two-step governance (`REQUESTED` -> `APPROVED`/`PROCESSED`), bounded strictly so cumulative refunds cannot exceed `payment.amount`. Processed refunds update payment status (`REFUNDED` / `PARTIALLY_REFUNDED`) and mark the linked invoice `CREDITED` without deleting financial history.

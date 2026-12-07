# OPTICA — Daily Operations Checklist

## Opening Checklist
- [ ] Verify `/organization/analytics/pilot` loads and check today's booked appointments (`/organization/clinic/appointments`).
- [ ] Review low-stock alerts (`/organization/inventory/low-stock`) and overdue lab orders (`/organization/lab-orders`).

## During Business Hours
- [ ] Check in arriving patients in `/organization/clinic/queue`.
- [ ] Complete POS bills with accurate customer/payer selection and payment method (`/organization/pos`).
- [ ] Inspect incoming lab orders and record QC before assembly/delivery (`/organization/orders/quality-check`).

## Closing Checklist
- [ ] Reconcile daily cash & UPI/card totals against `/organization/sales/payments`.
- [ ] Post approved sales/supplier vouchers to accounting (`/organization/accounting/vouchers`).
- [ ] Review failed notifications (`/organization/notifications/history`) and retry if needed.
- [ ] Verify automated nightly PostgreSQL backup completed.

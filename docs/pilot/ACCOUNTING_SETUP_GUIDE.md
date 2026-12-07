# OPTICA — Accounting Setup Guide

1. Navigate to `/organization/accounting` and click **Initialize Accounting**.
2. Verify the standard Indian Chart of Accounts (`18` groups, `19` system ledgers including Cash, Bank, Sundry Debtors/Creditors, Stock-in-Hand, COGS, Lab Expenses, Output/Input CGST/SGST/IGST) and the current Financial Year (Apr–Mar) are created.
3. Configure voucher approval rules and thresholds at `/organization/accounting/settings` if dual-control approval is required.
4. Enter opening balances for Cash, Bank, Receivables, Payables, and Capital against `3001 - Opening Balance Equity` (`POST /api/v1/accounting/opening-balances`).
5. Lock closed months under `/organization/accounting/settings` to prevent back-dated postings.

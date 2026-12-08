# Indian GST Billing Configuration

- **Configurable Entity**: Platform legal name, billing address, state code, GSTIN, HSN/SAC (`998314` default), GST enablement, and configurable `gstRatePercent` live in `SubscriptionBillingConfig`.
- **Tax Treatment**:
  - **Intra-state** (`orgStateCode === platformStateCode` or unspecified): Splits `totalTaxAmount` equally into `cgstAmount` and `sgstAmount` (`igstAmount = 0`).
  - **Inter-state** (`orgStateCode !== platformStateCode`): Applies full `igstAmount` (`cgstAmount = 0`, `sgstAmount = 0`).
- **Tax Review Note**: Default SAC `998314` and 18% GST are configurable placeholders; a qualified Indian Chartered Accountant / tax professional must review GSTIN, Place of Supply rules, and invoice numbering before live commercial billing.

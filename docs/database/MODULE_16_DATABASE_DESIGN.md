# Module 16 Database Design (`0016_module16_customer_portal`)

- **Enums**: `PortalAccountStatus`, `PortalSupportCategory`, `PortalSupportStatus`, `PortalSenderType`.
- **Tables Added**:
  - `customer_portal_accounts`
  - `customer_portal_links` (`@@unique([portalAccountId, organizationId])`, `@@unique([organizationId, customerId])`)
  - `customer_portal_sessions`
  - `customer_portal_invitations`
  - `customer_portal_support_tickets`
  - `customer_portal_support_messages`
- Zero duplication of `User`, `Customer`, `Patient`, `Appointment`, `Prescription`, `SpectacleOrder`, `SalesInvoice`, `SalePayment`, or `Notification`.

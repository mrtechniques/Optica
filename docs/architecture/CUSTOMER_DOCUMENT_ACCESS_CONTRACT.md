# Customer Document Access Contract (Module 16)

- **Service**: `CustomerPortalDocumentsService.requestDocumentAccess(organizationId, customerId, documentId)`.
- **Authorization**: Validates `CustomerPortalAccessService.assertPatientAccess` for `ClinicalDocument` and customer/payer ownership for `SalesInvoice` before issuing a 5-minute HMAC-SHA256 signed access token.
- **Security**: Raw `storageReference` paths are never returned to clients; documents without a valid storage reference fail explicitly (`503`). Future Module 19 object-storage adapters plug into this contract cleanly.

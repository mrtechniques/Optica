# Marketing Consent & Privacy (Module 17)

- **Consent Enforcement**: `executeCampaign` inspects `CustomerConsent` (`marketingConsentStatus === 'OPTED_IN'` and channel-specific flags `emailMarketing`, `smsMarketing`, `whatsappMarketing`) and skips non-consenting customers before dispatch.
- **RBAC Isolation**: `17` `marketing.*` staff permissions (`OPTICA_PERMISSIONS`) remain strictly isolated from `2` `portal.loyalty.*` customer permissions (`PORTAL_PERMISSIONS`).
- **India Compliance Note**: Commercial SMS/DLT template registration and WhatsApp Business template approvals must be configured in Module 11 provider settings before live external campaign broadcasts.

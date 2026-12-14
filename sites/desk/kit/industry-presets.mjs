// Fictional starter presets for adopting RightsMesh across industries.
// All data categories, sharing flags, and retention periods are starter examples,
// not legal advice or claims about real companies.

export const INDUSTRY_PRESETS = Object.freeze({
  saas: Object.freeze({
    id: "saas",
    label: "SaaS / Cloud Software",
    originId: "acme_saas",
    companyName: "Acme Cloud Workspace (Starter Template)",
    policyVersion: "saas-starter-2026.1",
    ticketPrefix: "SAAS-DSAR",
    servicePromiseDays: 14,
    servicePromiseNote: "Example 14-calendar-day company service promise counted from submission; separate from statutory deadlines calculated by StatuteClock.",
    legalRetentionException: null,
    dataCategories: [
      {
        id: "account_profile",
        label: "Account Profile & Workspace Roles",
        purpose: "Sign-in authentication and workspace membership management.",
        sharedWithThirdParties: false
      },
      {
        id: "usage_analytics",
        label: "Product Usage Analytics",
        purpose: "Product improvement and error diagnosis.",
        sharedWithThirdParties: true
      },
      {
        id: "support_tickets",
        label: "Customer Support Tickets",
        purpose: "Resolving customer support requests.",
        sharedWithThirdParties: false
      }
    ],
    retentionSummary: "Account profiles are deleted 30 days after account closure, usage analytics expire on a rolling 13-month window from event recording, and support tickets are purged 2 years after ticket closure.",
    retentionSchedules: [
      {
        categoryId: "account_profile",
        retentionPeriod: "Active account + 30 days after closure",
        startsWhen: "Account closure starts the 30-day period.",
        deletionMethod: "Primary record purge and key erasure"
      },
      {
        categoryId: "usage_analytics",
        retentionPeriod: "13 months rolling",
        startsWhen: "Date each event is recorded.",
        deletionMethod: "Automated TTL partition drop"
      },
      {
        categoryId: "support_tickets",
        retentionPeriod: "2 years after closure",
        startsWhen: "Date the support ticket is closed.",
        deletionMethod: "Scheduled hard-delete and attachment scrub"
      }
    ],
    dsarChecklist: [
      "Confirm the account profile and workspace roles held under my account.",
      "List categories of product analytics recipients and whether data is shared with third parties.",
      "State the retention period and start event for each category of workspace data."
    ]
  }),

  adtech: Object.freeze({
    id: "adtech",
    label: "AdTech & Digital Media",
    originId: "acme_adtech",
    companyName: "Acme AdNetwork (Starter Template)",
    policyVersion: "adtech-starter-2026.1",
    ticketPrefix: "AD-DSAR",
    servicePromiseDays: null,
    servicePromiseNote: "No separate faster company service promise. Statutory deadlines are estimated separately by StatuteClock.",
    legalRetentionException: null,
    dataCategories: [
      {
        id: "device_identifiers",
        label: "Device & Ad Identifiers",
        purpose: "Ad delivery, attribution, and frequency capping.",
        sharedWithThirdParties: true
      },
      {
        id: "campaign_measurement",
        label: "Campaign Measurement Logs",
        purpose: "Aggregated campaign reporting to advertisers.",
        sharedWithThirdParties: true
      },
      {
        id: "consent_records",
        label: "Consent & Opt-Out Records",
        purpose: "Proving consent choices and enforcing opt-out preferences.",
        sharedWithThirdParties: false
      }
    ],
    retentionSummary: "Device identifiers expire on a rolling 90-day window from last ad impression, campaign measurement logs expire 12 months after campaign end, and consent records are kept 3 years from consent or withdrawal.",
    retentionSchedules: [
      {
        categoryId: "device_identifiers",
        retentionPeriod: "90 days rolling",
        startsWhen: "Date of last ad impression.",
        deletionMethod: "Automated streaming expiration"
      },
      {
        categoryId: "campaign_measurement",
        retentionPeriod: "12 months after campaign end",
        startsWhen: "Campaign end date.",
        deletionMethod: "Scheduled bucket purge"
      },
      {
        categoryId: "consent_records",
        retentionPeriod: "3 years for compliance proof",
        startsWhen: "Date consent was given or withdrawn.",
        deletionMethod: "Scheduled expiry after proof window"
      }
    ],
    dsarChecklist: [
      "Confirm all device or pseudonymous identifiers linked to my browser or profile.",
      "Name the categories of advertising partners or third-party recipients.",
      "Confirm my consent and opt-out record, including the withdrawal date."
    ]
  }),

  ecommerce: Object.freeze({
    id: "ecommerce",
    label: "E-Commerce & Retail",
    originId: "acme_commerce",
    companyName: "Acme Retail Market (Starter Template)",
    policyVersion: "ecommerce-starter-2026.1",
    ticketPrefix: "SHOP-DSAR",
    servicePromiseDays: 14,
    servicePromiseNote: "Example 14-calendar-day company service promise counted from submission; separate from statutory deadlines calculated by StatuteClock.",
    legalRetentionException: "Tax and accounting invoices tied to completed orders may be retained for statutory bookkeeping periods even after account deletion.",
    dataCategories: [
      {
        id: "order_history",
        label: "Order & Delivery History",
        purpose: "Order fulfilment, returns, and warranty handling.",
        sharedWithThirdParties: true
      },
      {
        id: "payment_references",
        label: "Payment & Refund References",
        purpose: "Payment confirmation and refunds (no full card numbers stored).",
        sharedWithThirdParties: true
      },
      {
        id: "browsing_recommendations",
        label: "Browsing & Product Recommendations",
        purpose: "Personalised storefront suggestions.",
        sharedWithThirdParties: false
      }
    ],
    retentionSummary: "Order history is kept 5 years from delivery, payment references 5 years from transaction date, and browsing recommendations expire on a rolling 6-month window from last visit.",
    retentionSchedules: [
      {
        categoryId: "order_history",
        retentionPeriod: "5 years from delivery",
        startsWhen: "Order delivery date.",
        deletionMethod: "Scheduled archive purge after warranty and tax window"
      },
      {
        categoryId: "payment_references",
        retentionPeriod: "5 years from transaction",
        startsWhen: "Transaction date.",
        deletionMethod: "Scheduled ledger purge"
      },
      {
        categoryId: "browsing_recommendations",
        retentionPeriod: "6 months rolling",
        startsWhen: "Date of last storefront visit.",
        deletionMethod: "Immediate profile unlink and TTL expiry"
      }
    ],
    dsarChecklist: [
      "Confirm order history and delivery/logistics recipients.",
      "Confirm payment or refund references held (without exposing full card numbers).",
      "Delete or reset my browsing and personalised recommendation profile."
    ]
  }),

  fintech: Object.freeze({
    id: "fintech",
    label: "Fintech & Payments",
    originId: "acme_fintech",
    companyName: "Acme Pay Ledger (Starter Template)",
    policyVersion: "fintech-starter-2026.1",
    ticketPrefix: "FIN-DSAR",
    servicePromiseDays: null,
    servicePromiseNote: "No separate faster company service promise. Statutory deadlines are estimated separately by StatuteClock.",
    legalRetentionException: "Legal-retention exception: KYC identity records and transaction ledgers required by anti-money-laundering or financial regulations cannot be deleted before the statutory retention period ends; responses must state this plainly instead of promising blanket erasure.",
    dataCategories: [
      {
        id: "identity_verification",
        label: "Identity Verification (KYC) Records",
        purpose: "Know-Your-Customer verification and fraud prevention.",
        sharedWithThirdParties: true
      },
      {
        id: "transaction_ledger",
        label: "Transaction & Dispute Ledger",
        purpose: "Payment processing, statements, and dispute handling.",
        sharedWithThirdParties: false
      },
      {
        id: "marketing_preferences",
        label: "Marketing & Product Update Preferences",
        purpose: "Optional product updates the customer opted into.",
        sharedWithThirdParties: false
      }
    ],
    retentionSummary: "KYC records are retained 5 years from account closure and transaction ledgers 7 years from transaction date under legal-retention rules; marketing preferences are deleted within 30 days of consent withdrawal.",
    retentionSchedules: [
      {
        categoryId: "identity_verification",
        retentionPeriod: "5 years after account closure (legal-retention exception applies)",
        startsWhen: "Account closure date.",
        deletionMethod: "Encrypted archive expiry once AML retention duty ends"
      },
      {
        categoryId: "transaction_ledger",
        retentionPeriod: "7 years from transaction (legal-retention exception applies)",
        startsWhen: "Transaction date.",
        deletionMethod: "Scheduled purge after financial recordkeeping period"
      },
      {
        categoryId: "marketing_preferences",
        retentionPeriod: "Until consent withdrawal + 30 days",
        startsWhen: "Date marketing consent is withdrawn.",
        deletionMethod: "Automated suppression and record purge"
      }
    ],
    dsarChecklist: [
      "Confirm identity verification (KYC) records and any verification providers that received them.",
      "List transaction records held, their legal basis, and any statutory AML retention period that restricts early deletion.",
      "Withdraw marketing consent and confirm the deletion date for optional marketing data."
    ]
  }),

  healthcare: Object.freeze({
    id: "healthcare",
    label: "Healthcare & Telemedicine",
    originId: "acme_health",
    companyName: "Acme Care Portal (Starter Template)",
    policyVersion: "healthcare-starter-2026.1",
    ticketPrefix: "CARE-DSAR",
    servicePromiseDays: null,
    servicePromiseNote: "No separate faster company service promise. Statutory deadlines are estimated separately by StatuteClock.",
    legalRetentionException: "Legal-retention exception: clinical notes retained under medical-record law may be restricted from deletion while that statutory duty applies; access and correction requests are addressed first and any refusal reason is stated plainly, never a blanket deletion promise.",
    dataCategories: [
      {
        id: "appointment_records",
        label: "Appointment & Scheduling Records",
        purpose: "Appointment booking and care coordination.",
        sharedWithThirdParties: false
      },
      {
        id: "clinical_notes",
        label: "Clinical & Treatment Notes",
        purpose: "Treatment continuity kept by the care team.",
        sharedWithThirdParties: false
      },
      {
        id: "billing_references",
        label: "Billing & Insurance Claim References",
        purpose: "Invoicing and insurer claim settlement.",
        sharedWithThirdParties: true
      }
    ],
    retentionSummary: "Appointment records are kept 5 years from last appointment, clinical notes are kept for the statutory medical-record period from last treatment date, and billing references are kept 5 years from claim settlement.",
    retentionSchedules: [
      {
        categoryId: "appointment_records",
        retentionPeriod: "5 years from last appointment",
        startsWhen: "Last appointment date.",
        deletionMethod: "Scheduled encrypted record purge"
      },
      {
        categoryId: "clinical_notes",
        retentionPeriod: "Statutory medical-record period (legal-retention exception applies)",
        startsWhen: "Last treatment date.",
        deletionMethod: "Restricted archival until statutory medical-record duty ends"
      },
      {
        categoryId: "billing_references",
        retentionPeriod: "5 years from claim settlement",
        startsWhen: "Insurance claim settlement date.",
        deletionMethod: "Scheduled billing ledger purge"
      }
    ],
    dsarChecklist: [
      "Confirm appointment and billing or insurance claim records held.",
      "Provide access to clinical notes or process correction of factual errors.",
      "Identify which records are subject to statutory medical-record retention and until what date."
    ]
  })
});

export const VALID_INDUSTRIES = Object.freeze(Object.keys(INDUSTRY_PRESETS));

export function getIndustryPreset(id) {
  if (typeof id !== "string" || !Object.prototype.hasOwnProperty.call(INDUSTRY_PRESETS, id)) {
    return null;
  }
  return INDUSTRY_PRESETS[id];
}

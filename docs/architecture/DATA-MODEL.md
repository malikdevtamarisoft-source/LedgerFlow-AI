# Data model

```mermaid
erDiagram
    USER ||--o{ SESSION : authenticates
    USER ||--o{ MEMBERSHIP : holds
    ORGANIZATION ||--o{ MEMBERSHIP : grants
    ORGANIZATION ||--o{ CUSTOMER : owns
    ORGANIZATION ||--o{ INVOICE : owns
    ORGANIZATION ||--o{ INVOICE_SEQUENCE : numbers
    ORGANIZATION ||--o{ PAYMENT : owns
    ORGANIZATION ||--o{ AUDIT_EVENT : owns
    CUSTOMER ||--o{ INVOICE : billed_on
    INVOICE ||--|{ INVOICE_LINE : contains
    INVOICE ||--o{ PAYMENT : settles_through
    PAYMENT ||--o| PAYMENT_REVERSAL : corrected_by
    USER ||--o{ AUDIT_EVENT : performs
    USER ||--o{ PAYMENT : records
    USER ||--o{ PAYMENT_REVERSAL : reverses
```

Membership uses an organization/user composite primary key. Customers, invoices, and payments expose tenant-and-ID unique keys for compound references. These keys ensure a line, invoice or payment cannot refer to a parent in another organization. An invoice number is unique per organization. A payment idempotency key is unique per organization and invoice, and a payment has at most one reversal.

Financial fields use `NUMERIC(20,2)`. Quantities use `NUMERIC(12,3)` and tax rates `NUMERIC(5,2)`. The migration adds checks for totals, lifecycle consistency, currency, and positive payment values. Tenant-prefixed indexes support date and state filters, customer history, payment history, and audits. Initial substring search favors implementation simplicity and may require trigram indexes for large datasets.

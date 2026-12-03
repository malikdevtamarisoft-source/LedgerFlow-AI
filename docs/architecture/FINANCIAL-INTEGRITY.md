# Financial integrity

The API uses decimal.js with 40 significant digits and half-up rounding. It rounds each line subtotal to cents, applies the tax rate to that rounded subtotal, then rounds tax to cents. Invoice subtotal, tax, and total are sums of the line values. The API serializes money as fixed two-decimal strings. Date-only fields and overdue checks use UTC. Quantity is bounded to five integral digits and three fractional digits, and unit prices and submitted payments to ten integral digits and two fractional digits.

Business writes lock the organization-scoped invoice row using PostgreSQL `FOR UPDATE` before checking or updating lifecycle and balance. Under Read Committed, a concurrent transaction reads the latest committed version after it acquires the lock. Customer issuance locks the customer row in share mode, so archive or billing edits conflict with the snapshot read. The sequence upsert locks its organization/year row and increments in the same transaction as issuance. The sequence uses the invoice issue date’s year. An issue that rolls back leaves no visible number. Cancellation preserves numbers.

```mermaid
sequenceDiagram
    participant C as Client
    participant A as Invoice service
    participant D as PostgreSQL
    C->>A: Issue draft
    A->>D: Begin and lock scoped invoice
    A->>D: Validate lines and read billing details
    A->>D: Upsert organization/year sequence
    A->>D: Persist issued invoice and audit
    A->>D: Commit
    A-->>C: Number and issued record
```

```mermaid
sequenceDiagram
    participant C as Client
    participant A as Payment service
    participant D as PostgreSQL
    C->>A: Record external payment with idempotency key
    A->>D: Begin and lock scoped invoice
    A->>D: Check key and normalized request fingerprint
    alt Existing equivalent request
        A-->>C: Original payment
    else New valid payment
        A->>D: Insert payment, update amount paid, append audit
        A->>D: Commit
        A-->>C: Created payment
    end
```

A payment reversal inserts a unique correction and decrements the stored effective amount paid under the same invoice lock. Financial audit events commit with the operation. Reports remove reversed payments from the original payment month, which restates prior collections. Ledger history retains both events.

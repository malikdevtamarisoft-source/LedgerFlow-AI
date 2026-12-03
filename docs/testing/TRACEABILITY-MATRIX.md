# Requirements-to-tests traceability

| Rule        | Unit test                                          | PostgreSQL integration                                                             | Browser                                          |
| ----------- | -------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------ |
| BR-CUS-001  | —                                                  | Searches, updates, and archives customers                                          | Creates a billing contact                        |
| BR-INV-001  | Rounding, fixed point validation, line/date checks | Rejects empty or invalid invoice lines                                             | Saves a validated draft                          |
| BR-INV-002  | —                                                  | Concurrent sequence, immutable issued record, snapshot, duplication, and valid PDF | Issues and downloads invoice                     |
| BR-INV-003  | Lifecycle-derived balances                         | Blocks cancellation with money and rejects later payment on cancelled invoice      | —                                                |
| BR-INV-004  | Independent payment and overdue states             | Lists overdue partially paid invoice                                               | Verifies fully paid state                        |
| BR-PAY-001  | Positive fixed-point amount                        | Draft and overpayment rejection, partial and full payment                          | Settles in two payments                          |
| BR-PAY-002  | —                                                  | Concurrent overpayment guard, concurrent duplicate replay, payload conflict        | Payment form sends an idempotency key            |
| BR-PAY-003  | Administrator assertion                            | Reversal, balance and audit restoration, repeats and member denial                 | —                                                |
| BR-DASH-001 | Exact aging boundaries                             | Aggregate, monthly collections, aging, excluded lifecycle states                   | Verifies invoice and collection totals           |
| BR-SEC-001  | —                                                  | Auth, logout, CSRF, tenant IDs, PDF authorization                                  | Session redirects, login, and logout             |
| BR-SEC-002  | Administrator assertion                            | Member permissions and final administrator rule                                    | Organization setup via registration              |
| BR-AI-001   | Strict input schemas and demo planner              | Tenant-scoped invoice lookup, overdue references, extra-field rejection            | Live demo financial answer and invoice reference |

Test sources are [unit](../../apps/api/test/domain.unit.spec.ts), [integration](../../apps/api/test/receivables.integration.spec.ts), and [browser](../../apps/web/test/journey.spec.ts).

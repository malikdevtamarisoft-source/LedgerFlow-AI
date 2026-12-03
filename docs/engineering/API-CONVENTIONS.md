# API conventions

Business REST routes are under `/api/v1`. Swagger UI uses `/api-docs` and the OpenAPI document uses `/api-docs-json` on the API origin. Swagger is read-only on purpose. Use the same-origin web client or an HTTP client to retain cookies and supply headers.

Sessions use the `ledgerflow_session` cookie. For a non-default membership, send `X-Organization-Id`. Include `X-LedgerFlow-Request: 1` for mutations and a UUID `Idempotency-Key` when recording a payment. A new payment returns 201 and an equivalent retry returns 200. A changed payload with the same key returns 409.

Paginated responses include `items`, `total`, `page`, and `limit`. Pages start at 1, default to 20 records, and support up to 100. Lists use stable sorts with an ID tie-breaker. Invoice filters distinguish lifecycle, payment status, and overdue. Date filters are inclusive and apply to the invoice issue date. PATCH routes use full edit-form payloads. Customer and organization optional text fields default to empty strings.

Amounts are decimal strings such as `"120.00"`. Business dates use `YYYY-MM-DD`, and timestamps use an ISO 8601 UTC representation. Validation errors return 400 and may include field details. Authentication, forbidden operations, missing tenant-scoped resources, conflicts, rate limits, and unavailable dependencies use the corresponding 401, 403, 404, 409, 429, and 5xx status codes. Error bodies contain `statusCode`, `message`, and `requestId`.

```sh
curl -c cookies.txt -H 'Content-Type: application/json' -H 'X-LedgerFlow-Request: 1' \
  -d '{"email":"admin@arden.example","password":"LedgerFlow-Demo-2026!"}' \
  http://localhost:3001/api/v1/auth/login
curl -b cookies.txt 'http://localhost:3001/api/v1/invoices?status=ISSUED&overdue=true'
```

PowerShell users can run these commands with `curl.exe` or use `Invoke-RestMethod` with a web session. Remove the local cookie file after testing.

# AI assistant

The provider interface returns proposed tool names and input arguments. The default demo planner maps supported questions to tools deterministically. OpenAI-compatible mode and compatible Ollama models use the Chat Completions tool selection shape. The external provider sees the user’s question, a routing instruction, and tool schemas. A user may include personal information in their question. Record content, organization identifiers, tool results, and customer notes stay in LedgerFlow.

The server runs at most three allowlisted tool calls per request. Strict schemas reject undeclared fields and bound list sizes. Tools receive the authenticated actor and call the existing dashboard, customer, and invoice services. Server templates render verified totals and record links. This also prevents text returned by the provider from introducing invented financial values, HTML, or side effects. The UI conversation is local to the current workspace view, and each question is handled independently.

```mermaid
sequenceDiagram
    participant W as Browser
    participant A as Assistant service
    participant P as Planner
    participant F as Financial services
    W->>A: Question with session cookie
    A->>A: Validate session and membership
    A->>P: Question with allowlisted tools
    P-->>A: Proposed tool names and arguments
    A->>A: Validate and cap tool calls
    A->>F: Execute with authenticated actor
    F-->>A: Verified organization records and totals
    A-->>W: Formatted answer and internal references
```

Structured tool calling supports exact balances, date boundaries, and record references. Vector retrieval would add infrastructure without improving these scoped numeric queries. The external planner has a 12-second timeout. Provider failures return a clear error. Unknown questions or insufficient arguments return prompts for supported information. Payments, issuance, cancellation, and email sending are unavailable to the assistant.

# How the workspace fits together

[Project overview](../README.md) · [Local setup](setup.md) · [User guide](workflow.md)

## Application

```mermaid
flowchart TD
    UI[React client] -->|Project requests| API[Express API]
    API --> A[Session and project permissions]
    A --> W[Testing workspace]
    W -->|Prisma| DB[(SQLite)]
    W --> E[Private screenshot storage]
    A -->|Optional question| AI[QuickTest AI]
    AI --> P[Gemini or Groq]
```

The browser displays project records, charts and reports. The API checks who can view or change each record. SQLite stores testing records and attachment references. The server keeps the screenshot files in private storage. Back up both together.

## What a passing test means

```mermaid
flowchart TD
    R[Requirement] --> T[Test case]
    P[QA plan] --> S[Test suite]
    S --> T
    T --> A[Attempt 1 · Fail]
    A --> B[Defect]
    T --> C[Attempt 2 · Pass]
    B -->|Fix ready for review| C
    C --> D[Reviewer decision]
```

A case holds the current instructions. Each execution keeps the instructions, observations and result from that attempt. Editing an expected result can flag the case for retesting while leaving both attempts visible. A completed plan preserves its own scope and results.

## QuickTest AI

The assistant panel supports requirements, test design, defect reports and QA analysis. Selecting a project alone does not attach its records. Review any selected record or metrics before sending.

The server can send the question, recent conversation and selected text or metrics to an external provider. Screenshots are excluded. Use sample data and leave out passwords, keys and private student information. Check proposed rules and thresholds against the specification before adopting them.

Manual testing requires no provider configuration. If you enable the integration, keep credentials on the server and out of browser variables and commits.

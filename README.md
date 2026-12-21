# QuickTest Hub

[![Verify QuickTest Hub](https://github.com/AmirSaad1417/QuickTestHub/actions/workflows/verify.yml/badge.svg)](https://github.com/AmirSaad1417/QuickTestHub/actions/workflows/verify.yml)

![A login test misses its two-second target. The team records a defect and verifies the fix at 1.65 seconds.](docs/quicktest.svg)

<p align="center">
  <a href="https://quicktesthub-production.up.railway.app"><strong>Live demo</strong></a> · <a href="#getting-started">Run locally</a> ·
  <a href="#workspace-tour">Screenshots</a> ·
  <a href="docs/workflow.md">User guide</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

I built **QuickTest Hub** so students and QA teams can trace a requirement from the first manual test to a verified fix.

Use fictional data in the demo. QuickTest AI is enabled, so leave personal information and credentials out of prompts.

## The problem

A requirement lives in a document, the result goes into a spreadsheet and the screenshot ends up in a group chat. When the requirement changes, the spreadsheet can still say “Passed.”

QuickTest Hub keeps the original evidence with each run, flags tests that need repeating and shows which requirements still need review.

[![QA overview for a university portal with 20 cases, 90% execution coverage and 42% requirement verification](docs/screenshots/dashboard.webp)](docs/screenshots/dashboard.webp)

**Why 90% coverage and only 42% verified?** The team ran 18 of 20 cases. Only 5 of 12 requirements had a current pass for every eligible linked case.

## How testing works

```mermaid
flowchart LR
    A[Requirement] --> B[Test case]
    B --> C[Manual run]
    C -->|Pass| D[Review coverage]
    C -->|Fail| E[Defect]
    E -->|Fix proposed| F[Retest]
    F -->|Pass| D
    F -->|Fail| E
    C -->|Blocked or skipped| G[Follow up]
```

Take a login page that must open in **less than two seconds**. At 2.00 seconds, the test fails. After a fix, it passes at 1.65 seconds. The current result is **Passed**, while the history still shows one pass in two attempts. A reviewer can open both records before closing the defect.

[Try this example from start to finish →](docs/workflow.md#exercise-a-two-second-login-target)

## Workspace tour

| Task | What you can do |
|---|---|
| Plan a test cycle | Set scope, dates and exit criteria. Schedule work on a Gantt chart before cases are ready. |
| Design tests | Link each case to its requirements and suite. Add preconditions, order steps, duplicate cases or import a CSV. |
| Run a test | Record each outcome, actual behaviour, build, browser and environment. Attach screenshot evidence. |
| Review a defect | Assign a developer, propose a resolution, retest a fix and close or reopen with a reason. |
| Check coverage | Follow links in the requirements traceability matrix (RTM). Compare current results with all attempts. |
| Work as a team | Assign project roles, find records by reference with Ctrl+K or Command+K, and review activity. |
| Share results | Export execution data to CSV, print a report to PDF and preserve the results of a completed plan. |

| Test steps | Execution history |
|:---:|:---:|
| [![Ordered steps and expected results grouped by case](docs/screenshots/steps.webp)](docs/screenshots/steps.webp) | [![Separate attempts with links to saved snapshots](docs/screenshots/executions.webp)](docs/screenshots/executions.webp) |
| **Requirement traceability** | **Reports** |
| [![Coverage and outcomes for each requirement](docs/screenshots/rtm.webp)](docs/screenshots/rtm.webp) | [![Historical outcomes and requirements awaiting review](docs/screenshots/reports.webp)](docs/screenshots/reports.webp) |

The screenshots show the local university portal demo with sample data.

## QuickTest AI

These sample conversations show how the four assistants support manual testing. Review suggestions against your specification before using them. The age examples propose test data and error messages.

| Requirements Analysis | Defect Evaluation |
|:---:|:---:|
| [![Registration rules for credit hours and outstanding fees](docs/screenshots/ai-requirements.webp)](docs/screenshots/ai-requirements.webp) | [![Checking account lockout on the fifth failed attempt](docs/screenshots/ai-defects.webp)](docs/screenshots/ai-defects.webp) |
| **Test Case Design** | **QA Metrics and Analysis** |
| [![Proposed tests for ages below, within and above the inclusive range of 18 to 60](docs/screenshots/ai-cases.webp)](docs/screenshots/ai-cases.webp) | [![Calculating execution coverage and checking a strict response time limit](docs/screenshots/ai-analysis.webp)](docs/screenshots/ai-analysis.webp) |

Gemini and Groq are optional. Manual testing works without an AI account. [See what information is shared](docs/architecture.md#quicktest-ai).

## Technology

| Area | Tools |
|---|---|
| Web client | React 19, TypeScript, Vite, Tailwind CSS, Radix UI |
| State, tables and charts | Redux Toolkit Query, TanStack Table, Recharts |
| API and validation | Node.js, Express 5, Zod |
| Data and evidence | Prisma 6, SQLite, Sharp |
| Development | pnpm, GitHub Actions |

## Getting started

Install Node.js 26.13.0 and pnpm 11.25.0. Follow the [first-time setup](docs/setup.md#install) to install dependencies, create the local database and build the API.

From the repository root, start each process in a separate terminal.

| Process | Command |
|---|---|
| API | `pnpm --dir server start` |
| Web client | `pnpm --dir client dev` |

Open [QuickTest Hub](http://127.0.0.1:5174), register and create a project.

[Setup and troubleshooting](docs/setup.md) · [Team permissions](docs/workflow.md#team-permissions) · [CSV template example](docs/workflow.md#import-cases)

## Contributing

Found a case where the dashboard and a report disagree? Include the smallest example that reproduces it, the counts you expected and what you saw. Use fictional data and remove account details from screenshots. For code changes, follow the [contributor guide](CONTRIBUTING.md).

**Amir Saad** · [GitHub](https://github.com/AmirSaad1417) · [Portfolio](https://amirsaad.online)

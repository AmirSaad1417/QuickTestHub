# QuickTest Hub

**A manual testing workspace for students and small QA teams.** Write a requirement, run its tests, report a defect and show the evidence that the fix worked.

**Live demo** · [https://quicktesthub-production.up.railway.app](https://quicktesthub-production.up.railway.app)

![A login test misses its two-second target. The team records a defect and verifies the fix at 1.65 seconds.](docs/quicktest.svg)

[Features](#key-features) · [Screenshots](#workspace-tour) · [QuickTest AI](#quicktest-ai) · [Run locally](#getting-started) · [User guide](docs/workflow.md) · [Contribute](CONTRIBUTING.md)

Use fictional data in the public demo. Keep passwords and personal information out of prompts and screenshots.

## The problem

A software testing project often lasts longer than a free trial. Students may need to revisit a lab exercise weeks later to prepare for an exam. Small teams may need to compare a reported defect with a fix delivered in the next release.

Without a university licence or a budget for paid seats, teams often rely on free plans. Limits on collaborators, projects or test history can make it difficult to answer a basic question months later. **What failed, what changed and how do we know the fix worked?**

**QuickTest Hub** keeps each test run’s instructions, observations and screenshots together. Teams can compare a retest with the original failure, even after the test case changes. A local installation has no trial expiry or per-seat subscription.

<details>
<summary><strong>Compare free plans, trials and pricing across six tools</strong></summary>

Jira covers issue tracking and Trello covers task management. The other four tools focus on test management. Prices are in USD and were checked in December 2026. Follow the vendor links for current terms.

| Tool | Free access or trial | Example paid plan |
|---|---|---|
| [Jira](https://www.atlassian.com/software/jira/pricing) | Free for up to 10 users. [Standard trial](https://www.atlassian.com/software/jira/standard) for 7 days for new customers or 14 for existing customers. | Standard estimate $8.48 per user/month. Pricing varies by team size. |
| [Trello](https://trello.com/pricing) | Free for up to 10 collaborators and 10 boards per workspace. [14-day Premium trial](https://trello.com/en-US/free-trial). | Standard $5 and Premium $10 per user/month billed annually. Monthly billing is $6 and $12.50 respectively. |
| [TestRail](https://www.testrail.com/pricing/) | 30-day trial | Essentials $22 per user/month billed annually, up to 5 users |
| [Testomat.io](https://testomat.io/pricing/) | Free for 2 users and 2 projects. [30-day trial](https://testomat.io/) with a further 14-day option. | Professional $30 per user/month or $27 billed annually |
| [Qase](https://qase.io/pricing/) | Free for 2 projects with 30 days of test history. Teams trial for 14 days. | Teams $42 per user/month or $35 billed annually |
| [Testmo](https://www.testmo.com/pricing/) | [21-day trial](https://manage.testmo.com/trial) | Team $59/month including 5 users |

For a four-person lab group, TestRail Essentials at the annual rate comes to **$1,056 a year**. When comparing plans, check whether the whole group can participate and how long test results remain available.

With a local QuickTest Hub installation, you control how long you keep the records. Back up both the database and the evidence folder. Hosting and external AI services may have their own costs and limits.

</details>

## Objectives

- Give students a project they can revisit from the first lab to the final assessment.
- Help testers and developers agree on the evidence needed to close a defect.
- Show reviewers which requirements still need work, even when most tests have run.

## Key features

| Area | What you can do |
|---|---|
| Projects and teams | Owners manage membership, QA Testers design and run tests, and Developers work on assigned defects. |
| QA plans | Define scope, dates, risks and exit criteria. Schedule work on a Gantt chart and preserve the results of a completed plan. |
| Requirements and suites | Describe the expected behaviour, group related cases into suites and link suites to a plan. |
| Test cases and steps | Link cases to requirements, set preconditions and pair each action with an expected result. Duplicate cases or import a CSV. |
| Executions and evidence | Record the build, environment and browser. Mark each step **Pass**, **Fail**, **Blocked** or **Skip**. Attach observations and screenshots to the run. |
| Defects and retests | Report a failure from a run or create a standalone defect. Assign a developer, review the proposed resolution and close or reopen the defect with a reason. |
| Traceability | Follow a requirement through its cases, results and outstanding defects in the requirements traceability matrix (RTM). |
| Dashboard and reports | Compare current results with historical attempts, export execution data as CSV or print a report to PDF. |
| Search and activity | Use **Ctrl+K** or **⌘K** to find records by reference. Review changes by project, module or date. |

## How testing works

A student portal must open the dashboard in **less than two seconds** after login. Does a result of exactly 2.00 seconds pass?

| Attempt | Observation | Decision |
|---|---|---|
| First run | Dashboard opens in **2.00 s** | **Fail.** The requirement excludes exactly two seconds. Attach the screenshot and report the defect. |
| Retest after the fix | Dashboard opens in **1.65 s** | **Pass.** Review the new evidence alongside the original failure before closing the defect. |

The case now passes. Its history still shows **one pass in two attempts**. If a tester later changes the expected result, **Retest Required** can flag the case while preserving both earlier runs.

```mermaid
flowchart TD
    A[Requirement] --> B[Linked test case]
    B --> C{Manual run}
    C -->|Pass| D[Review requirement coverage]
    C -->|Fail| E[Record defect and evidence]
    C -->|Blocked or skipped| F[Follow up]
    F --> C
    E --> G[Developer proposes a fix]
    G --> H{Retest}
    H -->|Fail| I[Reopen with findings]
    I --> G
    H -->|Pass| J[Review and close]
    J --> D
```

[Follow the login exercise step by step →](docs/workflow.md#exercise-a-two-second-login-target)

## Workspace tour

These screenshots use a sample university portal. Select any image to enlarge it.

[![QA overview for a university portal with 20 cases, 90% execution coverage and 42% requirement verification](docs/screenshots/dashboard.webp)](docs/screenshots/dashboard.webp)

**Why is execution coverage 90% while verification is 42%?** The team ran 18 of 20 cases. Only 5 of 12 requirements had every eligible linked case marked Ready with a current passing result. A requirement with three passes and one untested case still needs review.

| Test steps | Execution history |
|:---:|:---:|
| [![Ordered steps and expected results grouped by case](docs/screenshots/steps.webp)](docs/screenshots/steps.webp) | [![Separate attempts with links to saved snapshots](docs/screenshots/executions.webp)](docs/screenshots/executions.webp) |
| **Requirement traceability** | **Reports** |
| [![Coverage and outcomes for each requirement](docs/screenshots/rtm.webp)](docs/screenshots/rtm.webp) | [![Historical outcomes and requirements awaiting review](docs/screenshots/reports.webp)](docs/screenshots/reports.webp) |

[How coverage, pass rates and plan results are calculated →](docs/workflow.md#reading-the-numbers)

## QuickTest AI

Four assistants help review requirements, design tests, evaluate defects and interpret QA metrics. Ask a question on its own or select a record to give the assistant context.

<details>
<summary><strong>Explore the four assistants and sample conversations</strong></summary>

| Assistant | Example question |
|---|---|
| Requirements | Students may take up to 18 credits and cannot register with unpaid fees. Write these rules as two testable requirements. |
| Test Cases | Applicants must be 18–60 inclusive. Which ages represent the valid and invalid partitions? |
| Defects | The account locks on the fifth failed attempt, as specified. Should I report a defect? |
| QA Analysis | We ran 50 of 80 cases and retested 10. What is our execution coverage? |

| Requirements Analysis | Defect Evaluation |
|:---:|:---:|
| [![Registration rules for credit hours and outstanding fees](docs/screenshots/ai-requirements.webp)](docs/screenshots/ai-requirements.webp) | [![Checking account lockout on the fifth failed attempt](docs/screenshots/ai-defects.webp)](docs/screenshots/ai-defects.webp) |
| **Test Case Design** | **QA Metrics and Analysis** |
| [![Proposed tests for ages below, within and above the inclusive range of 18 to 60](docs/screenshots/ai-cases.webp)](docs/screenshots/ai-cases.webp) | [![Calculating execution coverage and checking a strict response time limit](docs/screenshots/ai-analysis.webp)](docs/screenshots/ai-analysis.webp) |

Check proposed wording and assumptions against your specification, especially the example error messages.

</details>

Manual testing works without AI credentials. When enabled, Gemini or Groq may receive your question, recent conversation and selected text or metrics. Screenshots are excluded. [Review data sharing](docs/architecture.md#quicktest-ai).

## Architecture

```mermaid
flowchart TD
    UI[React workspace] --> API[Express API]
    API --> P[Session and project permissions]
    P --> DB[(SQLite via Prisma)]
    P --> E[Private screenshot storage]
    P -->|Optional| AI[QuickTest AI]
    AI --> M[Gemini or Groq]
```

## Technology

| Area | Tools |
|---|---|
| Web client | React 19, TypeScript, Vite, Tailwind CSS, Radix UI |
| State, tables and charts | Redux Toolkit Query, TanStack Table, Recharts |
| API and validation | Node.js, Express 5, Zod |
| Data and evidence | Prisma 6, SQLite, Sharp |
| Development | pnpm, GitHub Actions |

[Architecture and data flow](docs/architecture.md) · [Project roles](docs/workflow.md#team-permissions)

## Getting started

<details>
<summary><strong>Install, configure and run QuickTest Hub locally</strong></summary>

Install Node.js 26.13.0 and pnpm 11.25.0. Follow the [first-time setup](docs/setup.md#install) to install dependencies, create the local database and build the API.

Keep local settings in `server/.env`. AI is disabled by default for local installations.

From the repository root, start each process in a separate terminal.

| Process | Command |
|---|---|
| API | `pnpm --dir server start` |
| Web client | `pnpm --dir client dev` |

Open [QuickTest Hub](http://127.0.0.1:5174), register and create a project.

[Setup and troubleshooting](docs/setup.md) · [Team permissions](docs/workflow.md#team-permissions) · [CSV template example](docs/workflow.md#import-cases)

</details>

## Contributing

Found a case where the dashboard and a report disagree? Include the smallest example that reproduces it, the counts you expected and what you saw. Use fictional data and remove account details from screenshots. For code changes, follow the [contributor guide](CONTRIBUTING.md).

**Amir Saad** · [GitHub](https://github.com/AmirSaad1417) · [Portfolio](https://amirsaad.online)

[![Verify QuickTest Hub](https://github.com/AmirSaad1417/QuickTestHub/actions/workflows/verify.yml/badge.svg)](https://github.com/AmirSaad1417/QuickTestHub/actions/workflows/verify.yml)

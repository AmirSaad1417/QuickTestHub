# Manual testing guide

[Overview](../README.md) · [Setup](setup.md) · [Architecture](architecture.md)

## Exercise a two-second login target

Use a practice project and a synthetic account. The following observations are examples for a classroom exercise. Use actual measurements on a real assignment.

1. **Projects** — Create Student Portal. Keep its generated code. Use the project filter to limit the workspace.
2. **QA Plans** — Save a draft titled Login check. To activate it, set the dates, objective, scope, strategy and exit criteria. For this exercise, require all login tests to pass and no outstanding login defects. Link the suite when it exists.
3. **Requirements** — Add “The portal shall show the dashboard in less than two seconds after a registered student submits valid credentials.” Agree on the test device and the point at which the dashboard counts as visible.
4. **Test Suites** — Create Authentication and link it to the plan. A suite organizes reusable cases. The plan defines which work belongs to this review.
5. **Test Cases** — Create Login response time, link the requirement and suite, and set the precondition to “The student is registered and signed out.” Add the steps below, then mark the case Ready.

| Step | Action | Expected result |
|---|---|---|
| 1 | Open the login page. | Email, password and sign-in controls are visible. |
| 2 | Enter the practice account credentials. | The form accepts both fields and masks the password. |
| 3 | Submit and measure from submission until the dashboard heading appears. | The correct dashboard appears in less than 2 seconds. |

6. **Executions** — Choose the case and record the build, environment and browser. Mark each step Pass, Fail, Blocked or Skip. At exactly 2.00 seconds, step 3 fails. Save the observation and attach a sanitized screenshot if useful.
7. **Defects** — Report the failure from the execution. Include the measured time, build, expected threshold and reproducible steps. Assign a developer. Keep the original failed attempt.
8. **Retest** — After a Fixed proposal, run the same case on the new build. A 1.65-second result meets the threshold. A permitted reviewer checks the evidence and closes the defect or reopens it with a reason.
9. **Traceability and Reports** — Confirm the requirement has a current passing case. With exactly these two attempts, the current pass rate is 100% and the historical pass rate is 50%. Export CSV for attempt-level analysis or print the report to PDF. Complete the plan after reviewing the exit criteria.

## Design and history

- **Edit** updates a case under its existing reference. **Duplicate** creates a separate Draft when saved. The copy starts without execution history, defects or evidence.
- **Test Steps** groups actions and expected results by case. A zero-step case remains visible. Edit the parent case to add or reorder steps.
- A change to executable instructions or preconditions can make a previous result stale. **Retest Required** signals that the old run cannot establish the current result. The original snapshot remains available.
- Search with Ctrl+K or Command+K. Use a full reference such as `USPT-TC-005` to distinguish projects. Renaming a project preserves its code. Deleted numbers stay unused.
- Use the Activity log to review authorized changes by project, module, date or reference.

## Team permissions

| Role | Typical work |
|---|---|
| Owner | Manage the project and roster, perform QA work and review resolutions. |
| QA Tester | Design tests, execute cases, assign defects and review eligible proposals. |
| Developer | Read shared testing records and work on assigned defects. A developer cannot close a defect. |

The Owner adds an existing account by registered email. Project members can see the roster. Removing a member revokes project access and clears assignments.

## Defect decisions

```mermaid
flowchart LR
    O[Open] --> P[In progress]
    P --> R[Resolved]
    R --> V{Review}
    V -->|Accept| C[Closed]
    V -->|Return with reason| U[Reopened]
    C -->|Issue recurs| U
    U --> P
```

The status describes progress. The resolution explains the proposed decision.

| Resolution | Evidence for review |
|---|---|
| Fixed | A fresh applicable passing retest for a linked execution, or manual verification notes for a standalone fix |
| Duplicate | The original defect in the same project and an explanation. Self-links and duplicate chains are rejected. |
| Not a Bug | The expected behaviour that explains the observation |
| Cannot Reproduce | Conditions investigated and results observed |
| Won’t Fix | Business or technical justification and Owner approval |

In a team, someone other than the proposer reviews the decision. A solo Owner can review their own proposal. For a team’s Won’t Fix decision, a QA Tester or assigned Developer proposes it so the Owner can review it. Closing a non-fix decision leaves the original test outcome intact.

An Owner or QA Tester can correct the case link of an Open standalone defect with no resolution history. A defect raised from an execution retains its original link.

## Import cases

Choose **Test Cases → Import CSV**, select the project and download its template. Keep the headers. This example creates one two-step Draft with no suite or requirement link.

```csv
Case Key,Title,Description,Preconditions,Priority,Suite,Requirements,Step,Action,Expected Result
L1,Open the portal,,Signed out,Medium,,,1,Open the home page,Sign in is visible
L1,,,,,,,2,Select Sign in,The login form opens
```

Keep each case’s rows together. Start step numbers at 1. Place case details on the first row. Use existing suite references and separate multiple requirement references with semicolons. For a case without steps leave all three step columns empty.

Use UTF-8 and stay within 2 MiB, 200 cases, 2,000 nonblank data rows and 200 steps per case. Review row errors and duplicate warnings. An invalid batch saves nothing. Check Activity before repeating an interrupted submission.

## Reading the numbers

| Question | How to read it |
|---|---|
| Did we design a test? | Design coverage counts requirements with eligible linked cases. A Draft can contribute. |
| Did we run it? | Case coverage counts distinct tested cases. Requirement execution coverage counts requirements with executed linked tests. |
| Is it verified? | Every eligible linked case must be Ready with an applicable passing result that recorded that link. |
| What passes now? | Overview counts current applicable passes across eligible cases. |
| What happened over time? | Reports count every recorded attempt, including retests, blocked and skipped outcomes. |
| What did this plan achieve? | Plan results use the latest recorded run per linked case within its dates. Recorded pass rate uses executed cases. Check revision indicators separately. |

In the [sample overview](../README.md), 13 current passes out of 20 cases give 65%. The plan’s 13 passes out of 18 executed cases give 72% after rounding. A resolved defect awaiting review remains outstanding. Check open risks separately from test results.

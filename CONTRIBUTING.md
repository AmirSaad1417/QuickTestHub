# Contributing to QuickTest Hub

[Overview](README.md) · [Set up locally](docs/setup.md) · [Explore the workflow](docs/workflow.md)

Useful contributions include a reproducible bug report, a clearer example in the user guide, a keyboard accessibility fix or a test for a missed edge case.

## Reporting a problem

Include the page, browser, project role, smallest reproduction, expected result and actual result. For a calculation issue, include the number of distinct cases and the number of attempts. Remove private details from images and use fictional records. Keep credentials and sensitive security reports out of public issues.

## Proposing a change

1. Fork the repository and create a branch from the version you tested.
2. Reproduce the problem locally. Keep changes focused on one behaviour.
3. Add a regression test where practical. Include before-and-after screenshots for visible changes.
4. Run the checks below after [local setup](docs/setup.md). State which checks you ran in your pull request.

```powershell
foreach ($package in 'client','server') {
  foreach ($step in 'typecheck','lint','test','build') {
    pnpm --dir $package run $step
    if ($LASTEXITCODE) { throw "$package $step failed" }
  }
}
git diff --check
```

Use a disposable database for testing. Keep environment files, local databases, private evidence and generated output out of commits. When editing a test case workflow, check that previous executions still show the original instructions.

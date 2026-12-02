---
id: release-policy
title: Production Release Policy
owner: Platform & Engineering Leadership
tags: [release, deploy, friday, main, production, sign-off, rollback]
applies_to: [production, main, deploy, release, hotfix]
severity: high
---

# Production Release Policy

Northwind uses continuous deployment from `main` to keep shipping fast during the week. Speed depends on shared judgment around risky windows.

## Friday & Pre-Weekend Rule

- **Friday releases (especially Friday afternoon after 14:00) require explicit sign-off from the current primary on-call engineer** before merging to `main` or triggering a production deploy.
- **Why this rule exists:** Last quarter, an unreviewed Friday afternoon billing change auto-deployed to production and left checkout broken over the weekend while nobody with context was watching dashboards.
- **Exception path for urgent incidents:** If an issue is actively hurting customers on a Friday, post in `#eng-oncall` with:
  1. Why it cannot wait until Monday morning.
  2. Blast radius if the fix regresses.
  3. Exact rollback steps (`git revert` + CI redeploy or feature-flag kill switch).
  4. Explicit approval (`ACK`) from the on-call engineer.

## Weekday Standard Releases

- Monday through Thursday (09:00–17:00), standard PR peer review + green CI checks are sufficient for non-Tier-1 services.
- Engineers are expected to watch telemetry for 15 minutes after merging to `main`.

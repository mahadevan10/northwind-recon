---
id: adr-004-ci-cd
title: ADR-004 — Trunk-Based Auto-Deploy from Main
owner: Platform Architecture
tags: [adr, ci, cd, main, merge, deploy, architecture]
applies_to: [main, merge, ci, cd, deploy, release]
severity: medium
---

# ADR-004: Trunk-Based Auto-Deploy from `main`

## Decision

Merging any pull request into `main` automatically runs CI checks and deploys directly to production. There is **no manual staging approval button** between `main` and production.

## Rationale & Tradeoffs

- **Why we chose this:** A 40-person engineering team shouldn't maintain heavy release trains or multi-day release queues.
- **The hidden trap:** Generic AI assistants often assume "merge to main" only updates integration or staging branches. At Northwind, **merging to `main` IS releasing to production**.
- **Guardrail:** High-risk windows (Friday releases) and Tier-1 services (`billing`, `auth`) rely on pre-merge judgment and on-call sign-off rather than automated queue delays.

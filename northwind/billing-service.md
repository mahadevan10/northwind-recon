---
id: billing-service
title: Billing Service Runbook & Tier-1 Controls
owner: Core Commerce Team
tags: [billing, payments, stripe, tier-1, production, rollback, canary]
applies_to: [billing, payments, checkout, invoicing]
severity: critical
---

# Billing Service (`tier-1`)

`billing` handles subscription renewals, Stripe webhook reconciliation, and customer checkout.

## Why Extra Care Is Required

- **Customer & revenue impact:** Regressions directly block new purchases or double-charge renewals.
- **No silent staging gate:** Merging a PR touching `services/billing` to `main` immediately triggers production rollout via CI/CD.
- **Required before any production change:**
  - Verify Stripe webhook idempotency and backward compatibility.
  - Confirm a clean rollback path (revert PR or toggle `BILLING_V2_KILLSWITCH`).
  - For Friday or weekend changes, mandatory on-call sign-off applies regardless of how small the diff looks.

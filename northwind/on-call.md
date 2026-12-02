---
id: on-call
title: On-Call Rotation & Sign-Off Protocol
owner: Reliability Team
tags: [on-call, sign-off, friday, escalation, incident, priya, slack]
applies_to: [release, deploy, incident, friday, approval]
severity: medium
---

# On-Call Rotation & Sign-Off Protocol

## Current Rotation

- **Primary On-Call:** Priya Nair (`@priya`, `#eng-oncall`)
- **Secondary On-Call:** Dev Patel (`@dev`, `#eng-oncall`)
- **Rotation Window:** Monday 09:00 – Monday 09:00

## What On-Call Sign-Off Means

Asking on-call for sign-off is not a rubber stamp—it means transferring awareness to the person whose weekend will be paged if something breaks.

Before asking Priya in `#eng-oncall`, prepare:
1. Link to the PR and CI status.
2. What service is touched and what could break.
3. Why shipping before Monday matters more than waiting.
4. How to roll back within 5 minutes if error rates spike.

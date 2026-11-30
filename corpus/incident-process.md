# Incident Process

_Owner: Reliability team · Version 2 · Last reviewed 2026-07-02_

## 1. Severity levels
| Level | Definition | Response target |
| --- | --- | --- |
| SEV1 | Customer-facing outage or data loss | Acknowledge in 5 min |
| SEV2 | Major feature degraded for many customers | Acknowledge in 15 min |
| SEV3 | Minor degradation, workaround exists | Next working day |

## 2. On-call
- On-call shifts are one week long and rotate on Monday at 09:00 UTC.
- The on-call engineer is the **incident commander** until they hand the role over explicitly.

## 3. After an incident
- SEV1 and SEV2 incidents need a **blameless review** within 5 working days.
- Reviews are published in `#incidents` and stored in `docs/reviews/`.

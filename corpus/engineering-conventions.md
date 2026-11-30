# Engineering Conventions

_Owner: Platform team · Version 3 · Last reviewed 2026-09-14_

## 1. Branching
- Branch from `main`. Name branches `<type>/<ticket>-<slug>`, for example `feat/NW-412-export-csv`.
- Allowed types: `feat`, `fix`, `chore`, `docs`, `spike`.
- `spike/*` branches are never merged. Their findings are written up in a decision record instead.

## 2. Code review
- Every change needs **one** approving review. Changes under `billing/` or `auth/` need **two**.
- Reviewers respond within **one working day**. After that, the author may ask in `#eng-review`.
- Authors merge their own pull requests after approval. Reviewers do not merge.

## 3. Releases
- Production releases go out **Tuesdays and Thursdays** at 10:00 UTC.
- Friday releases need sign-off from the on-call engineering lead.
- Every release has a changelog entry written in plain language for customers.

## 4. Decision records
- Significant technical decisions are written as **NDRs** (Northwind Decision Records) in `docs/ndr/`.
- An NDR is "accepted" once two senior engineers have approved it.

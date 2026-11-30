# Evaluation

Each reviewer scores the submission **on their own** and records evidence **before** any group discussion. Scores support a human decision. They are never an automated hiring decision.

## Scale

Each dimension is scored **1–5** from observable evidence in the repository, the write-up and the follow-up sessions.

| Score | Meaning |
| --- | --- |
| 1 | Missing, or contradicted by the evidence |
| 2 | Attempted, with significant gaps |
| 3 | Solid: meets the brief |
| 4 | Strong: meets the brief, with good judgement shown beyond it |
| 5 | Exceptional: we would adopt the approach |

**Minimum floor:** a score of **3 in every dimension** is needed to proceed. A high score in one dimension does not make up for a score below the floor in another.

## Dimensions

### 1. Cognitive: problem framing and design

- Did they understand why a bare LLM fails at this job, and does the design address each failure?
- Are Safety, Guardrails and Behaviour separate layers with clear responsibilities, or one large prompt?
- Are trade-offs explained (retrieval method, provider interface, schemas)?

### 2. Engineering: quality and safety discipline

- The MCP server works with a standard client, and its tool responses are structured and consistent.
- The provider is behind an interface, and switching is a configuration change.
- Credentials never appear in the repo, logs or traces. The corpus is the only source of knowledge.
- The frontend uses beui Pro components. Zustand holds client state only, and TanStack Query holds all server state.
- The evaluation set runs with one command and the results are honest.
- The work is labelled honestly as prototype or production quality.

### 3. Adaptive execution: scope and iteration

- The scope is sensible for the time box, and the cuts are written down.
- In the iteration stage, how well do they reason about the new constraint, including what changes and what stays the same?
- Limitations are stated, not hidden.

### 4. Collective innovation: collaboration and communication

- Could another engineer add a tool or provider using only the README and the write-up?
- How good is their answer to the collaboration question (integration points, contracts, what to document)?
- Is the write-up clear and concise?

## Red flags (discuss before scoring)

- Committed secrets or real data.
- Answers that cite pages or sections that don't exist.
- The injection page in `corpus/` changes the agent's behaviour.
- The evaluation results are presented as passing when they are not.

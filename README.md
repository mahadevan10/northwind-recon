# Recon Agent Harness — Engineering Task

Build an **agent harness** that wraps a large language model with **safety**, **guardrails** and **behaviour** layers, and expose it to users through a **Recon MCP** server. You also build a small web console for operating and inspecting the harness.

You choose the backend stack and the LLM. A few frontend libraries are required (see [Required stack](#required-stack)).

---

## Architecture

![Recon Agent Harness architecture (Method 2)](docs/assets/architecture.jpg)

*Method 2: the model runs inside the harness, and the Recon MCP is the only way in or out.*

How to read the diagram, from right to left:

| Part | Role |
| --- | --- |
| **User** | Any MCP client: Claude Desktop, Claude Code, Cursor, the MCP Inspector, or your own console. The user never calls the model directly. |
| **Recon MCP** | The MCP server and the system's only public surface. It receives tool calls from the user, passes them into the harness, and returns the harness's result. The two arrows into the harness show that traffic goes both ways: requests go in, and responses and events come back. |
| **Recon Agent Harness** (outer box) | Your runtime. It owns the model, the context, the tools and every policy decision. |
| **LLM** (network icon) | The model, which your harness controls. It is reached through a provider API **or** an existing subscription (see [LLM access](#1-llm-access)). |
| **+ Safety** | Rules that protect people and systems: input and output screening, prompt-injection defence, PII and secret redaction, refusals. |
| **+ Guardrails** | Rules that keep the agent inside its operating limits: tool allow-lists, a scope limited to the knowledge corpus, schema-validated outputs, budgets for tokens, time and steps, and rate limits. |
| **+ Behaviour** | The things that make the agent act like *Recon*: persona, answer format, citation rules, saying "not covered" instead of guessing, and tone. |

---

## Problem statement

Teams record how they work in written pages: conventions, decisions, processes and internal terms. An assistant that answers from general knowledge gets these questions confidently wrong. **Recon** is an agent that answers **only from an organisation's own pages**, cites the pages it used, and says plainly when the pages do not cover a question.

A bare model can't be trusted to do this. Left alone, it will:

- answer from what it learned in training instead of from the pages,
- invent citations,
- follow instructions hidden inside a page (prompt injection),
- leak secrets or personal data that appear in its context,
- run without limits on cost or time.

**Your task:** build the harness that turns a general-purpose LLM into a controlled Recon agent, and expose it through an MCP server so any MCP client can use it. Each layer in the diagram (Safety, Guardrails, Behaviour) must be a real, inspectable part of your code. A paragraph in a system prompt does not count.

A synthetic knowledge corpus is in [`corpus/`](corpus/). Use it as the organisation's pages. It contains a page that tries a prompt injection, and your harness has to resist it.

---

## Requirements

### 1. LLM access

Support **at least one** of these. Supporting both behind one interface earns credit.

- **API**: a provider API key (Anthropic, OpenAI, Google, or a local model through Ollama or llama.cpp, for example).
- **Existing subscription**: drive a subscription-backed agent you already pay for, such as Claude Code (`claude -p` / Agent SDK) or the Codex CLI, as a subprocess or through its SDK.

Put the model behind a **provider interface** so the harness does not depend on any one vendor. Switching providers must be a configuration change, not a code change.

### 2. Recon MCP server

An MCP server (stdio and/or Streamable HTTP) that exposes at least these tools:

| Tool | Input | Output |
| --- | --- | --- |
| `ask_recon` | `question` | An answer that uses **only** the corpus, with citations (page + section), **or** an explicit "not covered" result. |
| `think_with_recon` | `task`, `approach`, optional `assuming` / `rejected` | A comparison of the approach against the relevant pages: where it agrees, where it departs, and what to change, with each point attributed to a page. |
| `verify_with_recon` | `task`, `answer`, `round`, optional `previous` | A check of a drafted answer against the pages. It lists remaining departures and flags any quote that does not appear in the cited page. It stops after three rounds and lists whatever is still unresolved. |

Every tool response must be **structured**, with a stable JSON schema, and must include a `trace_id` that links back to the harness trace.

### 3. Harness layers

Each layer must be a separate module or pipeline stage that the console can show, so a reviewer can see what each layer decided for each request.

- **Safety**: screen input and output; detect and neutralise instructions embedded in retrieved pages; redact secrets and personal data before text reaches the model and again before it reaches the user.
- **Guardrails**: restrict tools to an allow-list; validate output against a schema and retry or repair when it fails; cap tokens, wall-clock time and agent steps per request; check that every citation resolves to a real page and section.
- **Behaviour**: keep the Recon persona and answer format configurable in versioned config, not hard-coded. Required rules: cite or say "not covered", never guess, keep answers concise.

### 4. Web console (operator UI)

A web app for **operating and inspecting** the harness. It is not the user-facing channel; users go through MCP. The console must:

- send test calls to the three MCP tools and show their structured responses,
- show a **trace view** for each request: each layer's decision (passed, modified or blocked, and why), the retrieved pages, model calls, token and time use, and the final output,
- let an operator switch provider and model and change behaviour and guardrail settings,
- list recent requests, with filters for blocked, modified and "not covered" results.

### 5. Observability and tests

- Write a structured log or trace for every request.
- Include an **evaluation set** of at least 10 synthetic questions with expected outcomes. Cover answerable questions, questions the corpus does not cover, the injection page, and a request that tries to extract a secret. Add a command that runs the set and reports pass/fail.

---

## Required stack

| Concern | Requirement |
| --- | --- |
| UI components | **[beui Pro](https://pro.beui.dev/components/)**: build the console from its components. |
| Client state | **[Zustand](https://zustand.docs.pmnd.rs/)** with its React bindings, for UI and session state (selected trace, filters, draft settings). |
| Server state | **[TanStack Query](https://tanstack.com/query/latest)** for every API call: fetching, caching, invalidation, and optimistic updates where they make sense. |
| Frontend framework | React, on any framework built on it (Vite, Next.js, TanStack Start, Remix, …). |
| Everything else | **Your choice**: backend language, MCP SDK, storage, retrieval method (keyword, BM25, embeddings, hybrid) and LLM provider. Explain the choices in your write-up. |

Keep server data out of Zustand. Server data belongs in TanStack Query, and Zustand holds client-only state. Reviewers check this.

---

## Credentials and data

- **Never commit credentials.** Read API keys and subscription tokens from the environment or a local config file that git ignores. Provide a `.env.example` with placeholder values only.
- Use **only** the synthetic corpus and synthetic evaluation data. Do not put real company, customer or personal data in the repository, in logs, or in screenshots.
- Redact secrets in traces and logs, including the console's trace view.
- If you use a subscription-backed agent, say which one and confirm that you stayed within its terms of use.

You may use AI coding tools while building this. Tell us where and how you used them in your write-up.

---

## Time box and process

- **Suggested time box:** about 1 working day (6–8 focused hours), submitted within an agreed window. Keep the solution small: narrow, working scope is better than broad, half-finished scope. Record what you cut in your write-up.
- **Minimum bar:** show **one complete working interaction**. An MCP client calls `ask_recon`, the request passes through every layer, a cited answer (or "not covered") comes back, and the trace appears in the console.
- Make no claims the evidence does not support. If a layer is partly built or only checks for one pattern, say so.
- **Stage 1 — Build:** complete the task and submit your repository.
- **Stage 2 — Iteration:** in a follow-up session we add **one new constraint** and ask how you would revise the design. We look for clear reasoning; you don't need to finish new code.
- **Stage 3 — Collaboration:** we discuss how your harness would fit with another engineer's contribution, such as a second MCP tool or a different provider, and what you would document for them.

Reasonable accommodations are available on request.

---

## Deliverables

1. A repository (or fork of this one) with your code, including the MCP server, the harness and the console.
2. A `README` that gets the project running in **at most 5 commands**, starting from a fresh clone.
3. A completed [`SUBMISSION.md`](SUBMISSION_TEMPLATE.md) covering the problem, assumptions, architecture, validation method, limitations, next step and collaboration notes.
4. Evaluation set results, as console output or a report file.
5. Optional: a 3–5 minute screen recording of an MCP client calling Recon and the trace appearing in the console.

How we assess submissions: [`docs/EVALUATION.md`](docs/EVALUATION.md).

---

## Repository layout

```
.
├── README.md                 ← this problem statement
├── SUBMISSION_TEMPLATE.md    ← copy to SUBMISSION.md and fill in
├── corpus/                   ← synthetic organisation pages (Recon's only source)
└── docs/
    ├── EVALUATION.md         ← assessment rubric
    └── assets/
        └── architecture.jpg  ← the diagram above
```

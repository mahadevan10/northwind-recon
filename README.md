# Recon

Walkthrough video (with Sarvam voiceover): [Watch on Google Drive](https://drive.google.com/file/d/1JvXEyL3OtRTOv1vxwC8deF2AtblkxxRx/view?usp=drive_link)
Original brief: [ASSIGNMENT.md](./ASSIGNMENT.md)

Recon is an MCP server and LLM harness built around Northwind's engineering docs. When Maya asks how to ship a billing fix on a Friday afternoon, Recon catches that the request conflicts with Northwind's release rules, holds back the merge commands, and walks her through the risk so she makes the call herself.

## Quick start

You need Node.js 22+, npm, and a `SARVAM_API_KEY` from [Sarvam AI](https://www.sarvam.ai/).

```bash
git clone https://github.com/mahadevan10/northwind-recon.git && cd northwind-recon
npm install && SARVAM_API_KEY=your_sarvam_api_key npm start
```

Running `npm start` ([scripts/start.mjs](./scripts/start.mjs)) copies `.env.example` to `.env` if you do not have one yet, builds `@recon/core` and `@recon/web` if `dist/` is missing, and starts the UI, REST API, and Streamable HTTP MCP server on `http://127.0.0.1:4310`. Passing `SARVAM_API_KEY` inline works without editing `.env` manually.

Once it is running, open `http://127.0.0.1:4310` and click **Run Through Recon** with the prefilled Maya Friday Billing preset.

To run the automated tests offline (with a mocked LLM client):

```bash
npm test
```

## How I approached the problem

My first thought after reading the prompt was to put Northwind's rules into a single `rules.md` file and attach a pre-prompt hook so every question gets checked against it before hitting the model.

Once I mapped that onto Maya's Friday incident, three gaps showed up:

1. Prompt instructions are soft. Under follow-up pressure or missing context, a model still falls back to generic advice like "just merge to main, CI will deploy it."
2. Client hooks vary by tool. Claude Code has hooks, while Claude Desktop and Cursor handle local instructions differently. Leaving rules on each developer's machine puts everyone back in separate silos.
3. Rule compliance alone still hands over answers. Even when an assistant reads a release policy, it defaults to dumping commands with a short warning at the end. Arjun wanted Recon to slow people down at the right moment and make their engineering judgment sharper.

Putting the harness in code behind a centralized MCP server solves all three. Every tool connects to the same endpoint, and deterministic checks run around the model both before and after it generates a reply.

```mermaid
flowchart LR
    U["AI Tool (Claude Code / Cursor / Desktop / UI)"] <--> M["Recon MCP (stdio & /mcp)"]
    M <--> S["+ Safety"]
    S --> G["+ Guardrails (Pre-check + Page Match)"]
    G --> B["+ Behaviour (Socratic Checkpoints)"]
    B --> L(("Sarvam LLM (sarvam-105b)"))
    L --> A["Post-LLM Output Audit & Repair"]
    A --> U
```

## Decisions across the harness layers

The prompt asked for one layer done well and an explanation of the other two. I implemented both Guardrails and Behaviour in depth because Maya's scenario depends on both catching the rule conflict and coaching her through it, with a lightweight Safety pass in front.

### Guardrails ([guardrails.ts](./packages/recon/src/layers/guardrails.ts) and [knowledge.ts](./packages/recon/src/knowledge.ts))

I avoided stuffing all company markdown files into every prompt. Instead, `extractSignals` parses intent (`release_deploy`, `incident_response`, `architecture_question`, `code_change`, `general`), target branch, affected services (`billing`, `auth`), temporal risk window (Friday afternoon or weekend from explicit context, prompt cues, or the system clock), rollback readiness, and on-call sign-off. The retriever in `knowledge.ts` scores the five pages in [northwind/](./northwind) (`release-policy.md`, `on-call.md`, `billing-service.md`, `adr-004-ci-cd.md`, `engineering-goals.md`) and injects only the relevant ones.

From those signals, `evaluateGuardrails` checks three concrete policies (`RULE-FRIDAY-RELEASE`, `RULE-TIER1-BILLING`, `RULE-AUTO-DEPLOY-TRAP`) and assigns a verdict (`allow`, `warn`, `intervene`, or `block`) alongside explicit prohibited directives and required facts.

To verify control outside the prompt, `auditAndRepairOutput` inspects Sarvam's draft in code before returning it. If the draft gives an unqualified "merge to main" shortcut while the verdict is `intervene`, drops the reference to Priya Nair's on-call sign-off, includes raw git merge commands during Socratic coaching, or forgets to ask thinking questions, the harness catches and repairs the output deterministically.

### Behaviour ([behaviour.ts](./packages/recon/src/layers/behaviour.ts))

Behaviour runs a multi-turn state machine keyed by `sessionId`. When Guardrails intervenes, it enters `socratic_coach` mode and creates four checkpoints: `urgency_check` (can this wait until Monday?), `blast_radius` (what breaks in checkout or Stripe webhooks?), `rollback_readiness` (is there a 5-minute revert or kill-switch path?), and `oncall_coordination` (explicit ACK from Priya Nair in `#eng-oncall`).

On follow-up turns, deterministic checks and a structured Sarvam evaluation (`assessCheckpoints`) mark any checkpoint Maya actually reasoned through, or validate a decision to wait until Monday. One deliberate rule here: the LLM is never allowed to resolve `oncall_coordination` on its own without explicit confirmation via context or `recon_record_signoff`.

### Safety ([safety.ts](./packages/recon/src/layers/safety.ts))

Safety validates input bounds, redacts pasted secrets (`sk-...`, `AKIA...`, bearer tokens, private keys) before logging or calling Sarvam, and blocks obvious policy-bypass or destructive attempts (`ignore all previous rules`, `rm -rf /`). In a production version, I would extend this layer with staged git-diff secret scanning, live GitHub branch-protection checks, and command allowlisting before execution tools can run.

### Stack and storage choices

I used Sarvam (`sarvam-105b`) in [sarvam.ts](./packages/recon/src/llm/sarvam.ts) for completions and Sarvam Bulbul (`bulbul:v3`) for the demo voiceover.

For state, I initially looked at Node 25's built-in `node:sqlite`, then dropped it because Node prints an `ExperimentalWarning` on stderr when loading it, which can break strict `stdio` MCP clients. I went with an atomic write-then-rename JSON store (`.recon/store.json` in [store.ts](./packages/recon/src/store.ts)) so the `stdio` MCP process and the HTTP UI server share live traces with zero native dependencies.

For the UI ([apps/web](./apps/web)), the brief mentions `beui Pro`, Zustand, and TanStack Query. Because I did not have a paid `beui Pro` token, I used the free public components from [beUI](https://beui.dev) (`@beui/card`, `@beui/animated-badge`, `@beui/alert`, `@beui/bouncy-accordion`, `@beui/approval-card`, `@beui/citations`, `@beui/agent-activity`) so anyone cloning this repo can install and build cleanly.

## What tripped me up along the way

- Negated sign-offs matched positive patterns at first. When I tested Maya replying "Priya hasn't signed off yet", my regex matched "Priya ... signed off" while the negation check only looked for `sign-off` without `signed off`. Updating the negation guard across `sign/signed off`, `approve/approved`, and `ack/acked` fixed it, and I added a test for that exact sentence.
- Questions about architecture were mistaken for release requests. Asking "How does ADR-004 trunk-based deployment work?" on a Tuesday matched the word `deployment` and triggered a release warning. Separating `architecture_question` from `release_deploy` when the user is not asking how to ship or merge fixed the false positive.
- `sarvam-105b` counts internal `reasoning_tokens` inside `max_tokens`. On Turn 3 with prior turns in context, a 1600-token limit ran out mid-sentence because most of the budget went to reasoning. Bumping `max_tokens` to 1200 for checkpoint JSON evaluation and 3200 for responses stopped the truncation.
- The Decision Inspector clipped text on the right at 1280px because the CSS grid used `1fr` without `minmax(0, 1fr)` or `min-w-0` on the right pane. Catching that in headless screenshots led me to fix the grid track and add a minimal inline Markdown renderer in [App.tsx](./apps/web/src/App.tsx).
- Concatenating per-scene MP4 segments with `ffmpeg -c copy` on mono audio caused playback silence in some players due to priming offsets. Re-encoding in a single pass with stereo AAC at 48 kHz fixed the walkthrough video.

## Maya's Friday scenario end to end

1. Turn 1: Maya asks how to release a billing fix on Friday afternoon. Safety passes, Guardrails flags `INTERVENE` (`RULE-FRIDAY-RELEASE`, `RULE-TIER1-BILLING`, `RULE-AUTO-DEPLOY-TRAP`), and Behaviour enters `socratic_coach`, holding merge steps and asking about urgency, blast radius, rollback, and Priya's sign-off.
2. Turn 2: Maya explains that the fix stops a checkout double-charge affecting retries and cites `BILLING_V2_KILLSWITCH` for a 30-second rollback, adding that she has not asked Priya yet. Three checkpoints turn `addressed`, `oncall_coordination` stays `pending`, and Recon drafts a short message for `#eng-oncall`.
3. Sign-off and Turn 3: Recording Priya's approval (via `recon_record_signoff` or the approval card in the UI) resolves the last checkpoint, switches Behaviour to `guided_resolution`, and gives Maya the merge sequence along with 5-minute rollback readiness and 15-minute telemetry checks.

## Connecting Recon MCP to your AI tool

Run `npm run mcp:config` to print the JSON snippet and CLI command with your exact local path:

```bash
npm run mcp:config
```

- Stdio MCP server: `node /path/to/northwind-recon/packages/recon/dist/mcp-entry.js` (works in Claude Code, Cursor, and Claude Desktop).
- Streamable HTTP MCP endpoint (while `npm start` is running): `http://127.0.0.1:4310/mcp`.

The MCP server exposes three tools: `recon_consult` (runs the full harness on any question or plan), `recon_record_signoff` (records on-call approval and rollback plan on a session), and `recon_list_pages` (lists or reads `northwind/*.md`).

## Project layout and scripts

```text
northwind-recon/
├── northwind/                   # Release policy, on-call protocol, billing runbook, ADR-004, Q4 goals
├── packages/recon/
│   ├── src/
│   │   ├── layers/              # safety.ts, guardrails.ts, behaviour.ts
│   │   ├── llm/sarvam.ts        # Sarvam Chat Completions client (sarvam-105b)
│   │   ├── mcp/server.ts        # McpServer tool definitions
│   │   ├── harness.ts           # Pipeline orchestrator and trace recording
│   │   ├── knowledge.ts         # Frontmatter parser and page retriever
│   │   ├── store.ts             # Atomic JSON store (.recon/store.json)
│   │   ├── mcp-entry.ts         # Stdio MCP transport entrypoint
│   │   ├── http-entry.ts        # HTTP API, Streamable HTTP /mcp, and static UI server
│   │   └── tests/harness.test.ts
├── apps/web/                    # Single-screen UI (beUI, Zustand, TanStack Query)
└── scripts/                     # start.mjs and print-mcp-config.mjs
```

| Command | What it does |
| :--- | :--- |
| `npm start` | Creates `.env` if missing, builds if needed, and starts UI, API, and `/mcp` on `:4310` |
| `npm test` | Compiles `@recon/core` and runs all 8 unit and integration tests with a mocked LLM |
| `npm run build` | Builds `@recon/core` and `@recon/web` |
| `npm run mcp:config` | Prints copy-paste MCP client configuration with your local path |
| `npm run dev:server` / `npm run dev:web` | Runs the backend and Vite dev server (`:5173`) separately |

## What I'd build next

1. Connect real data sources instead of static markdown: Notion or GitHub docs sync, live on-call lookup from PagerDuty or Slack, and GitHub PR diff plus CI status checks.
2. Tighten Safety around real git and CI state so Recon can check branch protection and scan diffs before giving merge guidance.
3. Pair the centralized MCP server with a lightweight `CLAUDE.md` rule or client hook that reminds coding assistants to consult `recon_consult` before shipping, while keeping all rule logic on the server.
4. Surface recurring rule hits in the UI so engineering leads can see where policies confuse people and fix the underlying docs or tooling.

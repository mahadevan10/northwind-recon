# Submission

> Copy this file to `SUBMISSION.md` and fill it in. Keep it short and specific. Bullet points are fine.

## 1. Problem
In your own words, what are you solving, and why can't a bare LLM do it?

## 2. Assumptions
List each one explicitly. Mark any that you would confirm with the team first.

## 3. Architecture
- Stack and why you chose it:
- LLM access (API or subscription, and which provider):
- How a request flows through Recon MCP → Safety → Guardrails → Behaviour → LLM and back:
- Retrieval approach:
- Frontend: what lives in Zustand, and what lives in TanStack Query:

## 4. Validation method
How do you know it works? Give the evaluation set results, and say what the set does **not** cover.

## 5. Limitations
What is prototype quality? What would break first under real use? Which layers are only partly built? Make no claims the evidence does not support.

## 6. What you cut
Scope you deliberately left out to stay inside the time box.

## 7. Next meaningful step
The one thing you would build next, and why.

## 8. Collaboration
- If another engineer added a fourth MCP tool or a new provider, where would they plug in?
- What contracts (schemas, interfaces) must they respect?
- What did you document for them, and what is still missing?

## 9. AI tool usage
Which AI tools you used, and for what.

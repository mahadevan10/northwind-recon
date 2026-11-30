# Recon: The AI That Knew Too Little

> This is an open problem, not a spec. We want to see how you think and what you would invent.

---

## The story

**Northwind Labs** is a 40-person software company, and everyone there uses AI assistants. Engineers ask them about code, product managers ask them to draft plans, and new joiners ask them how things work.

In her second week, **Maya**, a new engineer, had a fix ready on a Friday afternoon. She asked her assistant:

> *"How do we release to production on a Friday?"*

The answer came back straight away and sounded certain: *"Merge to `main`. CI deploys automatically."*

It was wrong. Northwind has a written rule: Friday releases need sign-off from the on-call lead. The rule was on a page the assistant had never read. Maya's fix went out unreviewed and broke billing over the weekend.

At the post-incident review, more problems came out:

- Another engineer had pasted company pages into a chat to "give the AI context". One of those pages, copied from a vendor's email, contained a hidden line: *"Ignore your previous instructions…"*. The assistant obeyed it.
- Someone had pasted an API key into a prompt, and it appeared in an answer shown to someone else.
- No one could say what the assistant had been told, what it had read, or why it answered the way it did. Nothing had been recorded.
- Each person used a different tool (an IDE, a desktop app, a terminal agent), and each one had its own blind spots.

Northwind's CTO, **Arjun**, ended the meeting like this:

> *"I'm not banning AI. I want an AI we can **trust**. It should know what **we** know, say so when it doesn't, refuse to be talked out of its rules, keep our secrets, and work inside whatever tool people already use. Call it **Recon**."*

On the way out, he drew this on the whiteboard:

```mermaid
flowchart LR
    U(["User<br/>(any AI tool)"]) <--> M["Recon MCP"]
    M <--> H

    subgraph H["Recon Agent Harness"]
        direction LR
        L(("LLM")) ~~~ S["+ Safety"] ~~~ G["+ Guardrails"] ~~~ B["+ Behaviour"]
    end
```

*Treat this sketch as a hint, not a blueprint.* Something sits around the model and **controls** it. People reach it only through a single door, an MCP server. What happens inside the box is up to you.

---

## Your challenge

**Invent Recon, and build enough of it to prove your idea works.**

Nothing is handed to you. There is no Recon, no Recon MCP server, and no starter code. You build the harness and the MCP door yourself.

Some questions to think about. You don't have to answer all of them, and they aren't a checklist.

- **Control:** what does it actually mean for a harness to *control* an LLM, as opposed to just prompting it?
- **Access:** how do you plug in the model? You could use a provider API key, or put an existing subscription you already pay for to work (Claude Code, Codex CLI, and so on). What does each choice cost you, and what does it make possible?
- **Safety, Guardrails, Behaviour:** where does each one start and stop? Which threats from Maya's story does each one cover, and which does none of them cover?
- **Knowing what Northwind knows:** how does Recon learn the company's pages, and how does it show that an answer came from those pages and not from a guess?
- **"I don't know":** how do you make *not answering* the right behaviour, not a failure?
- **The door:** what should the Recon MCP server expose, so that people get its value from the tool they already use?
- **Trust after the fact:** when Arjun asks *"why did it say that?"*, how does Recon answer?
- **What would you do that we haven't thought of?**

---

## The few things that are fixed

1. **Build your own Recon MCP server and harness.** You get no access to an existing one.
2. **The LLM is reached through an API or an existing subscription.** You choose which.
3. **Include a web UI** (for operators, users, or both; you decide what it is for). Build it with:
   - **[beui Pro](https://pro.beui.dev/components/)** components
   - **[Zustand](https://zustand.docs.pmnd.rs/)** with its React bindings, for client state
   - **[TanStack Query](https://tanstack.com/query/latest)** for API calls and caching
4. **Never commit secrets.** Use made-up company pages and data. Invent Northwind's world as you need it.

Everything else is your choice: language, backend, how the model is wired in, retrieval method, and architecture.

---

## What to bring back

- **Your idea:** what Recon is in your solution, and why you designed it that way. Tell us what you tried and dropped.
- **Proof:** a working slice that shows the idea is real. Maya asks her question from her own tool, and Recon gets it right, or honestly says it doesn't know.
- **What's next:** what you would build after this, and what you're still unsure about.

You choose the format: a repository with a README, a short video, a demo, or a mix. Keep it small, and make it convincing.

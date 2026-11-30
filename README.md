# Recon

This isn't a spec. It's a problem we have, and we want to see how you'd solve it.

## What happened

Northwind is a small software company. About 40 people work there, and pretty much all of them use AI assistants every day.

Maya joined two weeks ago. On a Friday afternoon she had a fix ready, so she asked her AI assistant how to release on a Friday. It told her, very confidently, "just merge to main, CI will deploy it."

That was wrong. Northwind has a rule that Friday releases need a sign-off from whoever is on call. It's written down on a page, but the AI had never seen that page. So the fix went out with no one checking it, and billing was broken all weekend.

When the team looked into it, they found more problems:

- Someone had pasted a bunch of company pages into a chat to give the AI some context. One of them was copied from a vendor email, and it had a hidden line in it saying "ignore your previous instructions". The AI did exactly that.
- Someone else had pasted an API key into a prompt, and it later turned up in an answer to a different person.
- Nobody could explain why the AI said what it said, because nothing was logged.
- Everyone uses a different tool (an IDE, the desktop app, a terminal agent), so every tool had its own blind spots.

Arjun, the CTO, said this at the end of the meeting:

> "I'm not banning AI. I just want one we can trust. It should know our stuff, admit when it doesn't know, not get tricked out of its rules, and not leak our secrets. And it should work inside the tools people already use. Let's call it Recon."

Then he drew this on the whiteboard:

```mermaid
flowchart LR
    U(["User<br/>(any AI tool)"]) <--> M["Recon MCP"]
    M <--> H

    subgraph H["Recon Agent Harness"]
        direction LR
        L(("LLM")) ~~~ S["+ Safety"] ~~~ G["+ Guardrails"] ~~~ B["+ Behaviour"]
    end
```

The drawing is only a hint. The idea is that something wraps the LLM and controls it, and people only reach it through an MCP server. What goes inside that box is up to you.

## What we want from you

Come up with your version of Recon and build a small piece of it, just enough to show the idea works.

You'll need to build it yourself, because we're not giving you access to any existing Recon or Recon MCP server.

We don't expect a finished product. Keep it small:

- **An MCP server** with at least one tool that someone can call from their AI tool, such as Claude Code, Cursor or Claude Desktop.
- **A harness around an LLM.** You can use an API key or an existing subscription you already pay for, like Claude Code or Codex. It's your call.
- **One layer done well.** Pick Safety, Guardrails or Behaviour, whichever you find most interesting, and actually build it. For the other two, just tell us how you'd approach them.
- **One simple screen of UI.** It could show what Recon did and why, or anything else you think is useful. Use [beui Pro](https://pro.beui.dev/components/) for the components, [Zustand](https://zustand.docs.pmnd.rs/) for state, and [TanStack Query](https://tanstack.com/query/latest) for API calls.

Make up Northwind's pages and data yourself. A few short pages is plenty. Just don't commit any real keys or real data.

The rest is up to you: language, framework, how you hook up the model, all of it.

## Some things to think about

You don't have to answer these. They're just to get you thinking.

- What does it actually mean to *control* an LLM, compared with just writing a good prompt?
- How would Recon know when to say "I don't know"?
- How would it handle a page that's trying to trick it?
- What would the MCP server expose, so it's actually useful from someone's own tool?
- When Arjun asks "why did it say that?", how would Recon answer?
- Is there something we haven't thought of?

## What to send us

- Your idea: how you thought about it, what you tried, and what you dropped.
- The working piece: show us Maya asking her question and Recon getting it right, or honestly saying it doesn't know.
- What you'd do next if you had more time.

Send it however you like: a repo with a README, a short video, or both.

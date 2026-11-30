# Recon

## What happened

Northwind is a small software company. About 40 people work there, and pretty much all of them use AI assistants every day.

Maya joined two weeks ago. On a Friday afternoon she had a fix ready, so she asked her AI assistant how to release on a Friday. It told her, very confidently, "just merge to main, CI will deploy it."

That was wrong. Northwind has a rule that Friday releases need a sign-off from whoever is on call. It's written down on a page, but the AI had never seen that page. So the fix went out with no one checking it, and billing was broken all weekend.

When the team talked it through, they realised Maya's case wasn't a one-off. It was happening everywhere:

- Everyone was using AI in their own way. Each person had their own prompts, their own tools and their own habits, and none of it was connected to how Northwind actually works.
- The AI would happily help anyone do anything. It never asked "is this how we do things here?" or "does this match what the team agreed?"
- People were handing over their thinking instead of getting better at it. They took the answer and moved on, without learning why it was right or wrong for Northwind.
- The company had goals, decisions and ways of working, but none of that reached the conversations people were having with AI.

Arjun, the CTO, said this at the end of the meeting:

> "I'm not banning AI. But right now everyone's AI is pulling in a different direction. I want something that knows how we work and what we're trying to do. When someone's about to do something that doesn't fit, it should notice, tell them, and help them think it through instead of just doing what they asked. It should make our people sharper, not lazier. And it has to work inside the tools they already use. Let's call it Recon."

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

Make up Northwind's pages and data yourself. A few short pages is plenty.

The rest is up to you: language, framework, how you hook up the model, all of it.

## Some things to think about

You don't have to answer these. They're just to get you thinking.

- What does it actually mean to *control* an LLM, compared with just writing a good prompt?
- How does Recon know how Northwind works and what it's trying to achieve?
- How would it notice that someone is heading in a direction that doesn't fit?
- When it does notice, what should it do? Block them, warn them, ask them questions, or something else?
- How do you help someone think better rather than just giving them the answer?
- What would the MCP server expose, so it's actually useful from someone's own tool?
- Is there something we haven't thought of?

## What to send us

- Your idea: how you thought about it, what you tried, and what you dropped.
- The working piece: show us Maya asking her Friday release question, and Recon catching that it goes against how Northwind works and helping her think it through.
- What you'd do next if you had more time.

Send it however you like: a repo with a README, a short video, or both.

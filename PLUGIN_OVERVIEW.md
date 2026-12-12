Hand off a task to a new thread on any model in one click, nested under the current thread without waking its
agent.

## What you get

- A **Handoff** button in every thread's composer. It lists the models of every provider installed on the
  thread's machine, for example Claude Code and Antigravity.
- Pick a model, and your draft starts a new thread on that model in the same environment, with
  `Continue from @thread:<id>` prepended to the first message, and bb opens it.
- The new thread is nested under the source thread with parent notifications off, so it works standalone even
  without `bb-plugin-handoff-nesting`.

## Limits

- The draft must not be empty, and attachments are not carried over: remove them or use bb's own handoff.
- The new thread keeps the current thread's permission mode and starts with the chosen model's default
  reasoning level.
- A provider that is not installed on the thread's machine, or whose models fail to load, is not listed.

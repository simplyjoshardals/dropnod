<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Settled decisions: read before changing anything

- `docs/DECISIONS.md` records why things are as they are. Do not undo a decision while building something else. If a task seems to need it, say so and ask first.
- Screen wording and the "one fact once" rules are settled in DECISIONS 049; large text and forms in 050. `docs/DESIGN.md` is the source for what each screen says. Where an older line in any doc differs, these hold.
- Docs change in the same patch as the code (DECISIONS 030).

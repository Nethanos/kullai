<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Design system (required for any UI work)

Before creating or changing anything visual (pages, components, styles, copy on screen), read `docs/design-system/README.md` and `docs/design-system/components.md`, and follow them.

- Colours come only from the theme tokens in `src/app/globals.css` (`concreto`, `papel`, `grafite`, `lapis`, `linha`, `interdicao`, `prumo`, `trena` and their `-claro` tints) as Tailwind classes. No raw hex, no default Tailwind palette (`gray-*`, `red-*`, `blue-*`…), no new colours.
- Signal colours carry meaning: `interdicao` = blocked/overdue/over budget/error, `prumo` = approved/done/success, `trena` = due soon/attention. Never decorative.
- Reuse the components listed in `docs/design-system/components.md` before writing new markup; new markup copies the recipes there.
- Font is Archivo only; titles and money use the `wide` utility with `tabular-nums`; money always goes through `formatBRL`.
- Borders, not shadows (shadows only for dropdowns and sheets). Touch targets ≥ 44px. Icons from `lucide-react` only. UI copy in pt-BR, sentence case.
- Changing a token or a pattern means updating `src/app/globals.css`, `docs/design-system/` (README, components.md, tokens.json) in the same change.

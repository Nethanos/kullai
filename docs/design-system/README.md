# kullAi

A construction-site design system for **kullAi**, the mobile-first PWA that audits a home renovation from its WhatsApp group. The interface borrows from the job site itself: a concrete-grey ground, paper-white cards, graphite ink, and three signal colours named after site tools and signage: *interdição* (barrier red), *prumo* (plumb-line green) and *trena* (tape-measure amber). Headings and money are set in Archivo stretched to 125%, like a hoarding sign.

Source of truth for values: the `@theme` block in `src/app/globals.css`. This document explains how to use them; `tokens.json` mirrors them for tools. Browsable version with previews: https://claude.ai/artifact/WjiKGdEwj1BksZuVc9sYtz (needs access to the owner's account; this folder is the copy agents should read).

## Principles

- **Calm ground, loud signals.** 90% of every screen is `concreto`, `papel`, `grafite` and `lapis`. Colour appears only when it means something: `interdicao` = blocked / overdue / over budget, `prumo` = approved / done / under budget, `trena` = due soon or needs attention. Never use a signal colour for decoration or branding.
- **Borders, not shadows.** Cards are `papel` with a 1px `linha` border on `concreto`. Shadows exist only for things that float (`shadow-dropdown`, `shadow-sheet`). Hover darkens the border to `grafite`.
- **Wide type for names and numbers.** Use the `.wide` utility (font-stretch 125%, bold, tracking-tight) for page titles, project names and every money amount, always with `tabular-nums`. Body text stays normal width.
- **Thumb first.** Touch targets are ≥ 44px (`control-h`); full-width primary actions are 48px (`control-h-lg`). Inputs are 16px so iOS never zooms. Bottom tab bar below `lg`, sidebar from `lg` (1024px).
- **One honest tone.** Copy is short pt-BR in the second person, sentence case, no exclamation marks: “Nada para revisar”, “Trava a etapa: Elétrica”, “Estourou R$ 1.200,00”.

## Colour

| Token | Role |
| --- | --- |
| `concreto` | Page ground; neutral chips; light bar track |
| `papel` | Cards, inputs, bars, sheets; text on `grafite` |
| `grafite` | Text, primary buttons, dark totals card, focus ring |
| `lapis` | Secondary text, labels, idle icons |
| `linha` | Borders and dividers (decorative) |
| `interdicao` / `interdicao-claro` | Blocker, overdue, error / its tint |
| `prumo` / `prumo-claro` | Approved, done, success, primary hover / its tint |
| `trena` / `trena-claro` | Due soon, attention / its tint |

Rules:
- Primary button: `grafite` fill, `papel` text, hover `prumo`. Secondary: `linha` border, `lapis` text, hover border and text `grafite`.
- Status tints pair with their own hue only (`prumo` on `prumo-claro`, etc.).
- On the dark `grafite` card, secondary text is `papel` at 70% opacity, hairlines `papel` at 15%.
- Focus: `outline: 2px solid grafite; outline-offset: 2px` on every interactive element.

**Contrast.** `trena` is `#8a5e05` (darkened from `#9a6a06`): 5.4:1 on `papel`, 4.7:1 on `trena-claro`, 4.5:1 on `concreto`. `interdicao` on `interdicao-claro` is 4.4:1, just below AA at 12–14px: keep it semibold. `linha` (1.5:1) must never be the only cue for a control.

## Typography

One family: **Archivo** (Google Fonts, variable `wdth` axis), loaded by `next/font` as `--font-archivo`. Load it elsewhere with `https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&display=swap`.

- Display styles (`amount-xl`, `auth-title`, `page-title`, `card-title`) use `font-stretch: 125%` and `letter-spacing: -0.025em`.
- Text styles: `section-title` 18/600, `body` 16, `nav` 15/500, `body-sm` 14 (the most used size), `caption` 12.
- Weights in use: 400, 500 (labels, nav), 600 (titles, buttons, badges), 700 (wide display only).
- Money is always `formatBRL` (“R$ 1.234,56”) with `tabular-nums`.

## Spacing, radius, layout

4px grid (Tailwind default). Card padding `space-4`, gutters `space-4`/`space-5`, list gap `space-3`, sections `space-6`. Radii: `radius-sm` badges, `radius-md` controls, `radius-lg` cards, `radius-xl` sheet tops, `radius-full` only for the budget bar. Content column `max-w-md` on mobile, `sm:max-w-xl`, `lg:max-w-6xl` with a sidebar.

## Signature patterns

- **Fita zebrada** (barrier tape): `repeating-linear-gradient(-45deg, interdicao 0 8px, papel 8px 16px)`, an 8px strip on the left edge of a task that blocks another stage, plus an `interdicao` border. Use only for blockers.
- **Triage inputs**: underline-only fields (`linha` bottom border, `grafite` on focus) with a 12px `lapis` label above, so an AI-extracted card reads like a filled form.
- **Dashed empty state**: `linha` dashed border, 32px Lucide icon in `lapis`, a semibold line and one sentence of guidance (max 32ch).

## Motion

Two entrance animations, both ease-out: `sheet-up` 180ms (bottom sheet from 100% Y) and `dropdown-in` 140ms (fade + 4px rise + scale .98). One loop: `skeleton` 3.2s ease-in-out, opacity 1 → .6 → 1, for loading placeholders only (never Tailwind's `animate-pulse`). Everything collapses under `prefers-reduced-motion`.

## Iconography

[Lucide](https://lucide.dev) only, outline, `currentColor`. Sizes: 14px in meta rows, 16px in buttons and alerts, 18–20px in navigation, 32px in empty states. Stroke 1.8 idle, 2.4 for the active nav item, 1.5 for empty states. Icons always sit beside a label or carry `aria-label`.

## Logo

The mark (`src/app/icon.svg`, React: `<AppMark />` in `src/components/app-mark.tsx`): a `grafite` rounded tile holding a speech bubble laid as a `papel` brick wall (two courses, four bricks, the tail on the bottom-left brick). The top-right brick is `interdicao`: the group message that just became a record. It is the one place a signal colour appears as identity rather than status; keep it to the mark. The wordmark is typed, never drawn: “kull**Ai**” in Archivo, written `kullAi`.

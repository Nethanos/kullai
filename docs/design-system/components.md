# Components and Tailwind recipes

How the design tokens are applied in code. Reuse the existing component before writing markup; when you must write new markup, copy the recipe here instead of inventing classes. Tokens are Tailwind theme colours (`bg-papel`, `text-lapis`, `border-linha`…); never write a raw hex or a default Tailwind palette colour (`gray-*`, `red-*`, `blue-*`…).

## Existing components (reuse first)

| Need | Use | File |
| --- | --- | --- |
| App mark | `<AppMark className="size-9" />` | `src/components/app-mark.tsx` |
| Section header in a project | `<SectionHeader title description />` | `src/components/page-header.tsx` |
| Nothing to show yet | `<EmptyState icon title>…</EmptyState>` | `src/components/empty-state.tsx` |
| Loading list | `<ListSkeleton rows={3} />` | `src/components/list-skeleton.tsx` |
| Budget meter | `<BudgetBar usage budget tone="light" \| "dark" />` | `src/components/budget-bar.tsx` |
| Event kind / media | `<TypeBadge type />`, `<MediaIcon type />` | `src/components/event-meta.tsx` |
| Task in Gargalos | `<BottleneckItem task today />` | `src/components/bottleneck-item.tsx` |
| Review card | `<TriageCard event context />` | `src/components/triage-card.tsx` |
| Review queue (one item at a time; queue + card from `lg`) | `<TriageQueue events context />` | `src/components/triage-queue.tsx` |
| Project navigation | `<BottomNav />` (< lg), `<SidebarLinks />` (≥ lg) | `src/components/bottom-nav.tsx` |
| Auth screens | `<AuthShell>` + `<AuthForm>` | `src/components/auth/` |
| Billing notice (read-only, trial ending) | `<AccountBillingNotice db />`, `<ProjectBillingNotice db projectId />` | `src/components/billing-notice.tsx` |
| Subscribe / manage buttons | `<SubscribeButton plan label primary />`, `<ManageSubscriptionButton label />` | `src/components/billing-forms.tsx` |

## Recipes

**Primary button** (one per screen or card):
`flex h-11 items-center justify-center gap-1.5 rounded-md bg-grafite px-5 text-sm font-semibold text-papel hover:bg-prumo disabled:opacity-50`
Main full-width action: `h-12 w-full rounded-md … font-semibold` (base size).

**Secondary button**:
`flex h-11 items-center justify-center gap-1.5 rounded-md border border-linha text-sm font-semibold text-lapis hover:border-grafite hover:text-grafite disabled:opacity-50`
In a pair, secondary left (`flex-1`), primary right (`flex-[1.6]`). Pending: replace the icon with `<LoaderCircle className="size-4 animate-spin" />`.

**Icon button**: `rounded-md p-2 text-lapis hover:bg-papel hover:text-grafite` + `aria-label`.

**Card**: `rounded-lg border border-linha bg-papel p-4`; as a link add `block hover:border-grafite`. Lists of rows: `divide-y divide-linha rounded-lg border border-linha bg-papel`.

**Dark totals card** (once per screen): `rounded-lg bg-grafite px-5 py-5 text-papel`; secondary text `text-papel/70`, divider `border-papel/15`, amount `wide text-[2.5rem] leading-none font-bold tracking-tight tabular-nums`.

**Titles**: page `wide text-[1.6rem] font-bold tracking-tight`; card name `wide text-lg font-bold tracking-tight`; section `text-lg font-semibold` + `text-sm text-lapis` description; day/group heading `text-sm font-semibold text-lapis`.

**Money**: always `formatBRL()` from `src/lib/format.ts`, with `tabular-nums` (and `wide` when it is the figure of the block).

**Boxed input** (auth, settings): label `block text-sm font-medium`, input `mt-1.5 h-12 w-full rounded-md border border-linha bg-papel px-3 text-base focus:border-grafite focus:outline-none`.

**Underline input** (inside cards): label `block text-xs text-lapis`, input `w-full rounded-none border-0 border-b border-linha bg-transparent px-0 py-1.5 text-[15px] focus:border-grafite focus:ring-0 focus:outline-none`.

**Badge**: `inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold` + one pair: `bg-trena-claro text-trena` (attention), `bg-prumo-claro text-prumo` (success), `bg-concreto text-grafite` / `text-lapis` (neutral), `bg-grafite text-papel` (strong).

**Inline error**: `role="alert"` + `text-sm text-interdicao`, or boxed `rounded bg-interdicao-claro px-3 py-2 text-sm text-interdicao`.
**Success notice**: `role="status"` + `rounded-lg border border-prumo/30 bg-prumo-claro px-4 py-3 text-sm text-prumo`.

**Read-only notice** (subscription blocks edits): `flex items-start gap-2 rounded-md bg-interdicao-claro px-3 py-2 text-sm font-medium text-interdicao` with `Lock`. **Trial ending**: same shape in `bg-trena-claro text-trena` with `Clock`, as a link to `/obras/assinatura`.

**Blocker**: `border-interdicao` on the item + `<span aria-hidden className="fita-zebrada w-2 shrink-0" />` on its left edge + `TriangleExclamationPoint` with `text-sm font-semibold text-interdicao`. The `fita-zebrada` utility is for blockers only.

**Due-date tone**: overdue `text-interdicao font-semibold`, today `text-trena font-semibold`, soon `text-trena`, later `text-lapis` (use `dueStatus()` from `src/lib/format.ts`).

**Floating menu**: `rounded-lg bg-papel p-1.5 shadow-[0_18px_40px_-16px_rgb(30_36_39/0.45)] ring-1 ring-linha motion-safe:animate-dropdown-in`.
**Bottom sheet**: native `<dialog>` with `rounded-t-xl bg-papel shadow-[0_-8px_32px_rgb(30_36_39/0.18)] backdrop:bg-grafite/40 open:animate-sheet-up`.

**Data table** (desktop only, `hidden lg:block`; the phone keeps the row list): wrapper `overflow-x-auto`, `<table className="w-full border-separate border-spacing-0 overflow-clip rounded-lg border border-linha bg-papel text-sm">`, header cells `border-b border-linha px-3 py-2.5 text-left text-xs font-semibold text-lapis`, body cells `border-b border-linha px-3 py-2.5` (none on the last row), the item name in `<th scope="row">`, figures `text-right tabular-nums`. One table per group, with the group title above it.

**Chat bubble** (a WhatsApp message as it arrived): `rounded-lg rounded-tl-sm bg-concreto px-3.5 py-2.5 text-[15px] leading-snug whitespace-pre-line`, sender and time above it in `text-xs text-lapis`.

**Disclosure**: `<details className="group">` with summary `flex cursor-pointer list-none items-center gap-1 text-sm text-lapis hover:text-grafite` and `ChevronDown` `group-open:rotate-180`.

## Layout

- Page column: `mx-auto max-w-md sm:max-w-xl lg:max-w-6xl lg:px-6`; gutters `px-4` (content) / `px-5` (headers); `space-y-3` between cards, `mt-6` / `space-y-6` between sections.
- Respect safe areas: `pt-[max(1.25rem,env(safe-area-inset-top))]`, `pb-[env(safe-area-inset-bottom)]`.
- Below `lg`: fixed bottom tab bar (leave room at the bottom). From `lg`: sidebar; multi-column grids (`lg:grid-cols-2 xl:grid-cols-3`).
- Desktop sidebar (`lg`): logo; with a project open, the project picker card at the top (`<ProjectSwitcher variant="sidebar" />`: grafite initials tile, name, address, `ChevronsUpDown`), then the sections, then “Todas as obras”. The project name is not repeated in the page header on desktop; each page's `<SectionHeader>` becomes its title (wide, 1.6rem). Phones keep the project name as the screen title.
- Sidebar items: `relative rounded-md px-3 py-2 text-[15px]`; current page `bg-papel font-semibold text-grafite`, idle `font-medium text-lapis hover:text-grafite` (hover never adds a fill, so it cannot look selected). Project sections sit in a list with a left rule (`ml-5 border-l border-linha pl-1.5`); the current one adds a 3px `grafite` bar over the rule (`absolute inset-y-1.5 -left-2 w-[3px] rounded-full bg-grafite`). No filled dark pill: grafite blocks belong to content (totals card, primary button).

## Icons

`lucide-react` only. `size-3.5` in meta rows, `size-4` in buttons/alerts, `size-5` / `size-[18px]` in navigation (`strokeWidth` 1.8 idle, 2.4 active), `size-8 strokeWidth={1.5}` in empty states. Decorative icons get `aria-hidden`; standalone icons get `aria-label`.

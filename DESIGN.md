# atomicmc design system

Source of truth for the frontend rebuild (Tauri + React + Tailwind v4 + shadcn/Radix). Visual reference: the HTML mockups in `design/`. The mockups are a reference for look, layout and behavior only. Never copy their inline styles or their JS row generators; build real React components that use the tokens below.

## Scope rules
- Frontend only. Never edit `src-tauri/`, `src/lib/*` (except additive changes to `src/lib/theme.ts`) or `src/i18n/*`.
- Keep all Tauri commands, routes and data flow. Replace components, pages, styles.
- No new dependency except `@fontsource/figtree`.

## Principles
- Confident, rich, not bland. Boldness lives in two places only: the instance tint and the single primary action per view.
- Solid surfaces. No blur, glass, gradients, decorative shadows.
- Hover and press never change size or position (no scale, no translate).
- Text always sits on an opaque surface. No letter-spacing anywhere.

## Colors (roles)
Mode = `.dark` class on `<html>`. Direction = `data-direction` on `<html>`: `patina` (default), `redstone`, `amethyst`. Light is default mode. Mode follows Windows by default (System / Light / Dark in Settings).

| role | patina light | patina dark | redstone light | redstone dark | amethyst light | amethyst dark |
|---|---|---|---|---|---|---|
| canvas (--background) | #E8EDEF | #101519 | #F0E7E4 | #171011 | #ECE8F5 | #130F1D |
| surface (--card, --popover) | #FFFFFF | #171E24 | #FFFFFF | #22181B | #FFFFFF | #1D1730 |
| sidebar | #DCE3E6 | #0C1013 | #E5D9D5 | #110B0C | #E0DAEF | #0E0B16 |
| text (--foreground) | #12202A | #E8EEF0 | #2A1613 | #F4EAE8 | #1B1430 | #EEEAF8 |
| muted text | #52636C | #90A1A9 | #6A534F | #AB9492 | #5A5276 | #9F97BA |
| accent (--primary, --ring) | #0B7A62 | #2FCBA4 | #C0231A | #FF5447 | #6440DB | #A58BFF |
| on-accent | #FFFFFF | #05241C | #FFFFFF | #2A0805 | #FFFFFF | #160B38 |

Shared per mode: hairline (--border, decorative dividers) light `rgba(0,0,0,.12)` / dark `rgba(255,255,255,.10)`; control-border (--input, any border that identifies a control) light `rgba(0,0,0,.45)` / dark `rgba(255,255,255,.36)` (3:1 minimum); selected (--muted, hover and selected fill) light `rgba(0,0,0,.07)` / dark `rgba(255,255,255,.08)`; danger light #B42318 / dark #FF8F8F; warning light #8A5A00 / dark #F2C94C.
Accent usage: about 10% of any screen. Play button, active nav icon, switch on, focus ring, update text, progress fill, selected-card outline. Never large fills.
Instance tint (all modes): tint-1 #4DA3FF, tint-2 #B58CFF, tint-3 #5FC96B, tint-4 #FF6B8A, tint-5 #F2C94C, tint-6 #F28C3C. Pick by hashing the instance id. Used for the 40px icon tile (text #101418) and the Continue-playing strip fill `color-mix(in srgb, tint 16%, surface)`. Nothing else is tinted.

## Typography
Figtree, static weights 400/500/600 only, bundled via `@fontsource/figtree` (never a CDN, never a variable font). Logs: Consolas, "Cascadia Mono", monospace 12/20.
Scale (size/line): 12/16 meta, 13/20 secondary, 14/20 body and controls, 18/26 section title, 22/32 page title, 26/36 setup titles. Titles weight 500. Body 400. Emphasis 500. Never uppercase labels, never tracking.

## Spacing, radius, targets
4/8 grid only: 4, 8, 12, 16, 24, 32, 40, 48. Page padding 16px 24px (16px when narrow). Page content max-width 960px, centered. Radius: 4 (segment inside group), 8 (controls, tiles), 12 (panels, cards, dialogs). Interactive controls are at least 40px high; hit areas at least 40x40 (the visible checkbox is 20px inside a 40px target).

## Shell
Custom title bar 40px (sidebar color, logo 18px in accent, "atomicmc" 13/500, window buttons 44px wide). Sidebar 176px: Instances, Accounts, Settings, About; default account at the bottom. Below 760px content width the sidebar collapses to 56px icons with tooltips. Active nav item: selected fill, text color, accent icon.

## Components
- Button: 40px high, padding 8px 12px, radius 8, 14px. Secondary = surface fill + control-border. Primary = accent fill + on-accent, 48px high for Play, 44px for setup CTAs; only one primary per view (the Play button; in forms the submit). Danger = danger text + danger border. Icon button = 40x40, tooltip on hover and focus, accessible name.
- Input/select: 40px, surface fill, control-border, radius 8. Visible label above (14/500). Required marked `*`, optional marked "(optional)". Placeholder is an example only. Search fields show a visible "Search" name plus a hint.
- Segmented control: control-border group, 4px padding, segments 8px 12px 13px; selected = selected fill + text color + 500.
- Switch 36x20, off = muted color solid, on = accent. Checkbox 20px, checked = accent fill, indeterminate shows a minus.
- Tabs/section nav inside an instance: vertical rail 176px (icons only at 48px when narrow), items 40px, count right-aligned. Horizontal tabs only for 5 or fewer sections.
- Table: hairline frame (radius 12, surface), rows min 64px, 16px gaps (8px when narrow), sticky header, names truncate with ellipsis on one line, never wrap. Columns drop by priority as width shrinks (version, then secondary line, "Update" text becomes an icon). Row = [checkbox][toggle][name + file][version][status][menu]. Bulk bar replaces the toolbar on selection ("N selected", actions, Remove in danger, Clear selection). Footer line: "Showing X to Y of Z ..." in a polite live region. Toolbar: Search, Filters (one button, active filters as removable chips), More actions menu, one primary action on the right.
- Dialog: surface, control-border, radius 12, padding 24, max-width 440, solid scrim `rgba(0,0,0,.6)`, no blur. Title names the object. Focus goes to the safe action (Cancel) in destructive confirms, or to the first field in forms. Escape closes; scrim click does not.
- Toast: inverted (text color background), bottom center, with Undo when the action is reversible.
- Progress: 8px bar, accent fill, role=progressbar.
- Scrollbar (global): 12px, transparent track, thumb muted at 55% (85% hover), 3px transparent border, no arrows. Never set scrollbar-width or scrollbar-color.

## Layout rules per pattern
- Instances: list/index. Header "Instances" + Import, New group, Create instance (secondary). Continue-playing strip (states Ready, Installing with progress, Running with Stop game). Toolbar Search/Filters/grid-list toggle. Card grid min 180px (list view is a table). Footer "N instances".
- Instance: detail. Header: tile 48 + name + "Minecraft X, N hours played" + folder icon button + Play. Vertical rail: Overview, Mods, Packs (resource packs / shaders switch), Worlds and servers (switch), Screenshots, Logs, Settings. The selected section lives in the URL.
- Add content: list/index. Breadcrumb, type switch (Mods, Resource packs, Shader packs, Datapacks), Search + Filters (loader and version preselected as chips), virtualized results (icon, name, author, summary, downloads, Install / Installed), real Modrinth icon with the letter tile as fallback.
- New instance: form, one page, max-width 640 column, sticky footer (Cancel, Create instance), source switch (From scratch / Import), blur-first validation, error summary on submit, warn before leaving with unsaved changes.
- Settings: sections General, Appearance (theme System/Light/Dark, color Patina/Redstone/Amethyst, Reduce animations), Java, Data. Each row: label + help + control. Instant controls save themselves.
- Accounts, About, first-run setup, installer: see mockups. First run: 5 steps (Welcome, Look, Player name, Java and memory, Done), skippable, shown once.

## States (every list and table)
Loading (skeleton rows, only after 100ms), empty (title, one sentence, primary CTA), no results (names the search, "Clear all filters"), error (plain words, what to do next, Reload + Copy error details). Errors never blame the user.

## Motion (core requirement: animation quality decides whether the app feels finished)
CSS only (transitions, keyframes, tw-animate-css). No animation library. Honor the `motion`, `transitions`, `reduced-motion` and `interaction-design` guidance.
Tokens in `index.css`: `--motion-100: 100ms; --motion-150: 150ms; --motion-200: 200ms; --motion-300: 300ms; --ease-out: cubic-bezier(0.16,1,0.3,1); --ease-in: cubic-bezier(0.7,0,0.84,0)`. No other durations. Enter = ease-out, exit = ease-in and faster than enter. No bounce, elastic or overshoot.
Allowed to animate: `transform` and `opacity`; `color`, `background-color`, `border-color` at 150ms or less. Never animate width, height, margin, padding, top or left (use `transform: translate/scaleX` with `transform-origin`). Never `transition: all`.
Text-clarity rule: hover and press never use transform on anything that contains text. Enter animations use `animation-fill-mode: backwards` (never `forwards` or `both`) so no transform stays on text afterwards. No `will-change: transform` on text containers.
Reduced motion: `@media (prefers-reduced-motion: reduce)` and `html[data-motion="reduced"]` (set by the in-app Reduce animations switch, stored in localStorage `atomicmc-reduce-motion`) remove all transforms and animations; state changes become instant or opacity-only at 100ms; skeletons become static; View Transitions are skipped. Every animated state also has a non-motion cue (text, icon, color).

Choreography:
- Route/page content: enters `opacity 0 to 1` + `translateY(8px) to 0`, 200ms ease-out. Outgoing content swaps instantly. Instance section changes (rail) use the same enter, from below when moving down the rail, from above when moving up.
- Sidebar and instance rail active highlight: one `selected` element behind the items that moves between them with `transform: translateY`, 200ms ease-out. Icon and text color change in 150ms. Text itself never moves.
- Hover (buttons, rows, cards, nav): color/background/border change in 150ms, no transform. Cards: border goes to control-border and the Play icon button fills with accent (icon in on-accent) in 150ms. Press: background steps one shade in 100ms, no scale.
- Checkbox: box fills in 100ms, check mark draws with SVG `stroke-dashoffset` in 150ms. Switch: knob `translateX` 150ms ease-out, track color 150ms. Segmented control and tabs: a single indicator moves with `translateX` + `scaleX` (measured, origin left), 200ms ease-out.
- Dialog: scrim opacity 0 to 1 in 150ms (solid, no blur); panel opacity + `translateY(8px) to 0` in 200ms ease-out; exit 150ms ease-in (opacity + `translateY(4px)`). Escape works during the animation. Popovers, menus, tooltips: opacity + `translateY(4px) to 0`, 150ms; tooltip delay 400ms, 0ms when moving between tooltips.
- Toast: enter `translateY(16px) to 0` + opacity 200ms; exit opacity 150ms.
- Tables and grids: on first load only, rows/cards stagger in (opacity + `translateY(4px)`, 150ms each, 20ms steps, max 8 items). Never stagger on search, filter, sort or re-render. Removed rows fade out in 150ms then leave. Bulk bar and toolbar crossfade in 150ms inside a fixed 40px slot (no layout jump).
- Loading: skeleton appears only after 100ms and stays at least 300ms; it pulses `opacity 0.5 to 1` over 1.2s (functional loop). Progress bars fill with `transform: scaleX` (origin left), 300ms ease-out; indeterminate is a moving segment (`translateX`, 1.2s loop). Spinners rotate at 800ms and are used only while work is running.
- Launch sequence (the signature moment): Play press shows the pressed color in 100ms, label crossfades to "Launching" with a spinner in 150ms; the strip's state (Ready, Installing, Running) crossfades in 200ms; Running shows an 8px accent dot with an `opacity` pulse (1.6s, live-activity loop), a live elapsed time, and Stop game fading in. The same dot appears on the instance's card tile and its sidebar entry while it runs.
- Opening an instance: the card's tile and name carry into the instance header with the View Transitions API (`document.startViewTransition`), 300ms ease-out. Documented optical exception: it animates snapshots, not layout. Fallback: the normal route enter.
- Theme/direction change: `document.startViewTransition` cross-fade of the root, 200ms. Fallback: instant.
- First-run setup: step content enters `translateX(16px) to 0` + opacity 200ms (reverse direction when going back), progress segments fill with `scaleX` 300ms, the final check-circle draws with `stroke-dashoffset` 300ms, the Welcome logo enters with opacity + `translateY(8px)` 300ms.

## Council amendments (design-council review; additive, the approved look is unchanged)
- Mods table: the row checkbox column keeps its 40px slot but the checkbox is invisible until the row is hovered or focused, or any row is selected (two controls at the left edge read as ambiguous otherwise). Fade 100ms.
- Instance card: the card opens the instance (pointer cursor, border highlight); the Play icon is a separate button with its own hover fill and tooltip "Play <name>". Both are keyboard reachable in that order.
- "Update" in a table row is a real button (hover background selected, accessible name "Update <mod name>").
- Accent means "act or active" and nothing else. Dim by default, full strength on hover, focus and active.
- Every state has a designed exit (loading, empty, no results, error, offline, running, installing).

## Accessibility
WCAG AA. Text contrast 4.5:1, control borders 3:1, visible focus ring on every control, full keyboard access, tooltips on icon-only buttons, no information by color alone (status words next to colors).

## Do-not list (grep before finishing a phase)
`tracking-`, `backdrop-`, `blur`, `hover:scale`, `active:scale`, `transition-all`, `animation-fill-mode: forwards|both`, `will-change`, animating width/height/margin/padding, durations other than 100/150/200/300ms, `font-bold`, `text-[`, gradients, box-shadow, `title=` tooltips, fixed pixel widths that can overflow.

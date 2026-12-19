# Vendored React Bits components

Source copied from [React Bits](https://reactbits.dev) on 2026-12-19. See
`LICENSE.md` in this folder for the license (MIT + Commons Clause). Only free
components are used; anything from React Bits Pro is not used.

React Bits was surveyed against `docs/DESIGN.md` (tokens only, no blur or
gradients on app surfaces, no bounce or overshoot, no hover transforms on text,
Lucide icons only, and reduced-motion support). Components are vendored into
this folder, adapted to the design tokens, and used from here rather than
copied into other folders. Where a slot had two candidates, the first runs in
the real UI and the second is a demo in `src/pages/DevComponentsPage.tsx`.

## First wave

| File | Source | Local changes | Used by |
| --- | --- | --- | --- |
| `ClickSpark.tsx` | https://reactbits.dev/r/ClickSpark-TS-TW | Spark colours accept `var(--token)` values resolved at click time; no `spring` easing; no reduced-motion burst (clicks stay still when Reduce animations is on); root is `inline-flex` so wrapping a button never changes layout; default colour is `var(--primary)`. | The Play button in the Continue-playing strip and the instance page header. 300ms burst. |
| `LatticeLoader.tsx` | https://reactbits.dev/micro/lattice-loader | Token defaults (`currentColor`, `--primary`, `--danger`); no glow, blur or letter-spacing; label crossfade is opacity only; one fixed 1.2s cell loop; honours `prefers-reduced-motion` and the in-app Reduce animations switch; optional `announce` so a parent live region can own the spoken status. | The update-check status on the About page (checking → up to date → failed). |
| `HoldButton.tsx` | https://reactbits.dev/micro/hold-button | Trimmed to a destructive-confirm button styled with the existing `.btn-danger` tokens; no press scale, glow, wave or blur; hold progress is a danger-tinted fill growing with `scaleX`; keyboard hold works; Escape, blur and pointer drift cancel. | Confirm buttons in the dialogs that delete or remove saved data (instances, groups, worlds, mods, packs, screenshots, servers, snapshots, skins, accounts). |

## Second wave

New dependencies used by this wave: `motion` (WarmTooltip, JellyRadio,
RubberSegment, WakeSlider, ScrubField, StatusMark, SwipeToast, DecryptedText,
ChapterRail, TimeWheel, FlipCard), `@hugeicons/react` +
`@hugeicons/core-free-icons` (AnimatedList, Stepper, FuseButton, CodeSlots,
SwipeToast, Masonry, Carousel, ElasticSlider, ProfileCard) and `three` +
`@react-three/fiber` + `@react-three/drei` (ModelViewer). `gsap` is not used.

### Phase 1 — Shell and navigation

| File | Source | Local changes | Used by |
| --- | --- | --- | --- |
| `LineSidebar.tsx` | https://reactbits.dev/r/LineSidebar-TS-TW | Items accept `{ label, icon, href, count, ariaLabel }`; controlled `activeIndex` and `renderItem` so real router links, icons and counts stay; default colours are tokens (`--primary`, `--muted-foreground`, `--border`); no text shift (`maxShift={0}`) or letter-spacing; the pointer-proximity warm-up stands still when Reduce animations is on. | The main sidebar, the instance rail and the Settings rail: labels near the pointer warm toward the text colour while the sliding selected highlight still marks the active item. |
| `PillNav.tsx` | https://reactbits.dev/r/PillNav-TS-TW | Flat token styling: no backdrop blur, drop shadows or gradients; surface, pill and ink come from CSS variables passed by the caller; durations use the 150/200ms tokens; no letter-spacing; honours the in-app Reduce animations switch; 40px `sm` height. | The top-level content tabs on the Add content page (Mods, Resource packs, Shader packs, Datapacks); collapses to its menu button when the row is too narrow. |
| `GooeyNav.tsx` | https://reactbits.dev/r/GooeyNav-TS-TW | None (gallery demo only). | Dev gallery demo; not used in the launcher UI. |
| `WarmTooltip.tsx` | https://reactbits.dev/r/WarmTooltip-TS-TW | Solid token surface (no drop shadow, blur, lean or letter-spacing); `useAppReducedMotion` combines `prefers-reduced-motion` with the in-app Reduce animations switch; the shell mounts one `WarmTooltipGroup` so moving between tooltips skips the 400ms delay. | `src/components/shell/ShellTip.tsx`, which wraps the title-bar window controls plus the sidebar, instance rail and Settings rail icon labels (the rail tooltips only show while collapsed to icons). |

### Phase 2 — Instances

| File | Source | Local changes | Used by |
| --- | --- | --- | --- |
| `PixelTransition.tsx` | https://reactbits.dev/r/PixelTransition-TS-TW | Root fills its container (`w-full`, 8px radius) so it can act as a view wipe; controlled use (`active` set) is decorative with no focus ring, keyboard handler or pointer state; honours both `prefers-reduced-motion` and the in-app Reduce animations switch (instant swap); no shadows or blur. | `PixelWipe.tsx` (below). |
| `PixelWipe.tsx` | Built on the vendored `PixelTransition.tsx` | Not an upstream component: a pointer-transparent `inset-0` overlay that plays one `dither`/`fade` wipe over its area whenever `signal` changes. | The grid/list toggle on the Instances page and the section area of the instance page (wipes when the rail tab changes). |
| `PixelCard.tsx` | https://reactbits.dev/r/PixelCard-TS-TW | Fills its parent instead of a fixed 300×400 box; flat `--card` surface with a hairline `--border` rim (no gradients or drop shadows); pixel colours accept `var(--token)` values resolved before drawing; ease-out presence (no overshoot); canvas stops when both reduced-motion sources are on. | The surface of each instance card in the grid (`InstanceCard.tsx`): a quiet pixel shimmer on hover. |
| `TiltedCard.tsx` | https://reactbits.dev/r/TiltedCard-TS-TW | Flat token styling: no glare, edge gradients or blurred drop shadow (hairline `--border` rim instead); `scaleOnHover`/`glare`/`shadow` default to 1/0/0; honours the in-app Reduce animations switch; pointer motion over an element marked `data-no-tilt` settles the card flat. | Each instance card (`InstanceCard.tsx`): a small pointer tilt (3°). The Play button and actions menu are marked `data-no-tilt`, so tilt is off in the control area. |
| `SpotlightCard.tsx` | https://reactbits.dev/r/SpotlightCard-TS-TW | Surface, border and rim use design tokens; no drop shadow, built-in radius or padding; honours the in-app Reduce animations switch; grain and flare are off by default in usage. | The Continue-playing strip (`ContinueHeroBanner.tsx`): a soft token spotlight follows the pointer over the strip. |
| `BorderGlow.tsx` | https://reactbits.dev/r/BorderGlow-TS-TW | None (gallery demo only). | Dev gallery demo; not used in the launcher UI. |
| `GlareHover.tsx` | https://reactbits.dev/r/GlareHover-TS-TW | None (gallery demo only). | Dev gallery demo; not used in the launcher UI. |
| `AnimatedList.tsx` | https://reactbits.dev/r/AnimatedList-TS-TW | Token surfaces and hairline borders (no blur, gradients or drop shadows); 200ms ease-out motion instead of springs; honours the in-app Reduce animations switch; new `selectable={false}` mode drops the listbox role, ring, keyboard roving and hover selection so it can wrap real interactive rows; default content wrapped in an inner tile. | The instance list view (`InstanceListView.tsx`): each group's rows fade in inside one list. |
| `Counter.tsx` | https://reactbits.dev/r/Counter-TS-TW | No motion blur (off by default), no overshoot (`bounce` defaults to 0), no `will-change`; honours the in-app Reduce animations switch alongside `prefers-reduced-motion` (snaps instantly). | Play time on the instance Overview; the instance count footer on the Instances page; download counts in the Add-content search results. |
| `SpecularButton.tsx` | https://reactbits.dev/r/SpecularButton-TS-TW | Primary-button sizing and 8px radius; flat token fill with no drop shadow, backdrop blur, letter spacing or press scale; colours accept `var(--token)` values resolved before WebGL probes; 150ms colour transition; honours the in-app Reduce animations switch; falls back to a flat token button when WebGL2 is unavailable. | The Play buttons in the Continue-playing strip and the instance page header (still wrapped in ClickSpark). |
| `StarBorder.tsx` | https://reactbits.dev/r/StarBorder-TS-TW | None (gallery demo only). | Dev gallery demo; not used in the launcher UI. |

### Phase 3 — Setup and new instance

| File | Source | Local changes | Used by |
| --- | --- | --- | --- |
| `Stepper.tsx` | https://reactbits.dev/r/Stepper-TS-TW | Flat token frame, tile and track surfaces with hairline borders (no glass blur, gradients or drop shadows); primary step colour from `--primary`; no spring overshoot or press scale; transitions use the 150/200ms tokens; honours the in-app Reduce animations switch; panes fill the available height so step footers stay at the bottom. | The first-run setup flow (`FirstRunSetup.tsx`): the bars header replaces the old five-segment progress strip and the steps fade between panes. |
| `JellyRadio.tsx` | https://reactbits.dev/r/JellyRadio-TS-TW | Token defaults for chip, active fill and ink; no chip drop shadow, letter spacing or press scale; `jelly` and `bounce` default to 0 (no overshoot); honours the in-app Reduce animations switch. | The Color direction choices on the Look step of first-run setup (`SetupLookStep.tsx`); the Light/Dark/System theme picker stays a `SegmentedControl`. |
| `WakeSlider.tsx` | https://reactbits.dev/r/WakeSlider-TS-TW | Token defaults for fill and track; no inset shadow, letter spacing or gradient bars (crest colour off unless passed); honours the in-app Reduce animations switch. | The Java memory slider on the Java and memory step of first-run setup (`SetupJavaStep.tsx`). |
| `ScrubField.tsx` | https://reactbits.dev/r/ScrubField-TS-TW | Token defaults for accent and chip; no drop shadow, letter spacing or press scale; colours accept `var(--token)` values; honours the in-app Reduce animations switch. | The memory MB value beside the WakeSlider on the Java and memory step (`SetupJavaStep.tsx`). |
| `RubberSegment.tsx` | https://reactbits.dev/r/RubberSegment-TS-TW | Token defaults for track, thumb and ink; no inset shadow, letter spacing or press scale; no momentum overshoot; honours the in-app Reduce animations switch. | The From scratch / Import source switch at the top of the New instance page (`NewInstanceSourceList.tsx`). |
| `LogoLoop.tsx` | https://reactbits.dev/r/LogoLoop-TS-TW | No letter spacing, `will-change` or native title tooltips on logo images; fade-out mask is off in usage (`fadeOut={false}`); honours the in-app Reduce animations switch (the loop holds still). | The supported mod loader names on the Welcome step (`SetupWelcomeStep.tsx`). |
| `PixelSnow.tsx` | https://reactbits.dev/r/PixelSnow-TS-TW | `color` accepts `var(--token)` values resolved before going to WebGL; honours the in-app Reduce animations switch alongside `prefers-reduced-motion`; a `paused` prop holds the simulation still without restarting it. | The Welcome step backdrop only (`SetupWelcomeStep.tsx`); paused when Reduce animations is on. |
| `ElasticSlider.tsx` | https://reactbits.dev/r/ElasticSlider-TS-TW | None (gallery demo only). | Dev gallery alternate for WakeSlider; not used in the launcher UI. |
| `DotGrid.tsx` | https://reactbits.dev/r/DotGrid-TS-TW | None (gallery demo only). | Dev gallery alternate for PixelSnow; not used in the launcher UI. |

### Phase 4 — Mods, downloads and notifications

| File | Source | Local changes | Used by |
| --- | --- | --- | --- |
| `StatusMark.tsx` | https://reactbits.dev/r/StatusMark-TS-TW | Token defaults for the done and failed colours (`--primary`, `--danger`); no letter spacing; honours the in-app Reduce animations switch alongside `prefers-reduced-motion`. | The action column of the Add content search results (`BrowseModsPage.tsx`): a ring fills while the mod downloads (progress comes from the `mods` install events) and the row settles to a check mark with "Installed". |
| `CodeSlots.tsx` | https://reactbits.dev/r/CodeSlots-TS-TW | Token defaults for slot, ink, digit and status colours; hairline token border on the group and flat slots (no inset shadows); `bounce` defaults to 0; 150ms colour transition; honours the in-app Reduce animations switch. | The optional six-digit two-factor code field in the "Add Ely.by account" panel (`AddAuthlibAccountSlideOver.tsx`). |
| `DecryptedText.tsx` | https://reactbits.dev/r/DecryptedText-TS-TW | 200ms settle transitions; honours the in-app Reduce animations switch alongside `prefers-reduced-motion` (the text appears at once). | The "Checking for updates…" status on the About page and the "Searching Modrinth…" status line under the Add content results. |
| `FuseButton.tsx` | https://reactbits.dev/r/FuseButton-TS-TW | Token defaults and hairline border; no drop shadow, glow, blur, letter spacing or press scale (crossfades are opacity only); new `autoArm` prop starts the fuse on mount, turning the control into a countdown Undo button for a toast. | Inside Undo toasts in the toast host. Removing mods on the Mods tab parks the files by disabling them and shows "Removed …"; pressing Undo re-enables them, and when the fuse ends (or the toast is dismissed) the deletion commits. |
| `SwipeToast.tsx` | https://reactbits.dev/r/SwipeToast-TS-TW | Token defaults for surface, ink and fuse; hairline border with no drop shadow, solid token fuse bar (no gradient), letter spacing or press scale; 200ms slide and no settle bounce; honours the in-app Reduce animations switch; new `children` slot renders a custom action control. | `src/components/ui/toaster.tsx` (below). |
| `toaster.tsx` (`src/components/ui/`) | Built on the vendored `SwipeToast.tsx` and `FuseButton.tsx` | Not an upstream component: replaces the Sonner toaster with a bottom-centre stack of inline SwipeToasts. Keeps the `toast.success/error/info/warning` API plus `description`, `id` and `action`, and adds an `undo` option that renders the countdown FuseButton and commits the pending change if the toast is swiped away, dismissed or times out. `sonner` was removed. | Every toast in the launcher (`Toaster` in `App.tsx`). |

Each file keeps the React Bits API where practical. Use them from
`src/components/reactbits/` rather than copying them into other folders.

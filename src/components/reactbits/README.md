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

Each file keeps the React Bits API where practical. Use them from
`src/components/reactbits/` rather than copying them into other folders.

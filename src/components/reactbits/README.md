# Vendored React Bits components

Source copied from [React Bits](https://reactbits.dev) on 2026-12-19. See
`LICENSE.md` in this folder for the license (MIT + Commons Clause). Only free
components are used; nothing from React Bits Pro is required.

React Bits was surveyed against `docs/DESIGN.md` (no animation library, tokens
only, no glow/blur/gradients, no springs or overshoot, no hover transforms,
Lucide icons only, and reduced-motion support). Most of the catalog is
landing-page eye candy or depends on `motion`, `gsap`, `three`, `ogl` or
Hugeicons, so it is intentionally not vendored. These three fit:

| File | Source | Local changes | Used by |
| --- | --- | --- | --- |
| `ClickSpark.tsx` | https://reactbits.dev/r/ClickSpark-TS-TW | Spark colours accept `var(--token)` values resolved at click time; no `spring` easing; no reduced-motion burst (clicks stay still when Reduce animations is on); root is `inline-flex` so wrapping a button never changes layout; default colour is `var(--primary)`. | The Play button in the Continue-playing strip and the instance page header. 300ms burst. |
| `LatticeLoader.tsx` | https://reactbits.dev/r/LatticeLoader-TS-TW | Token defaults (`currentColor`, `--primary`, `--danger`); no glow, blur or letter-spacing; label crossfade is opacity only; one fixed 1.2s cell loop; honours `prefers-reduced-motion` and the in-app Reduce animations switch; optional `announce` so a parent live region can own the spoken status. | The update-check status on the About page (checking → up to date → failed). |
| `HoldButton.tsx` | https://reactbits.dev/r/HoldButton-TS-TW | Trimmed to a destructive-confirm button styled with the existing `.btn-danger` tokens; no press scale, glow, wave or blur; hold progress is a danger-tinted fill growing with `scaleX`; keyboard hold works; Escape, blur and pointer drift cancel. | Confirm buttons in the dialogs that delete or remove saved data (instances, groups, worlds, mods, packs, screenshots, servers, snapshots, skins, accounts). |

Each file keeps the React Bits API where practical. Use them from
`src/components/reactbits/` rather than copying them into other folders.

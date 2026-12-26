# Vendored React Bits components

Source copied from [React Bits](https://reactbits.dev) on 2026-12-19 (the
original seven) and 2026-12-22 (the rest). See `LICENSE.md` in this folder for
the license (MIT + Commons Clause).

| File | Source | Local changes |
| --- | --- | --- |
| `SplitText.tsx` | https://reactbits.dev/r/SplitText-TS-TW | Added a `display` prop so hero lines can be blocks. |
| `AnimatedContent.tsx` | https://reactbits.dev/r/AnimatedContent-TS-TW | Added an `as` prop (`div`, `ul`, `ol`) so list markup stays semantic. |
| `ClickSpark.tsx` | https://reactbits.dev/r/ClickSpark-TS-TW | Spark colours accept `var(--token)` values and are resolved from the active theme when a burst starts. |
| `DotGrid.tsx` | https://reactbits.dev/r/DotGrid-TS-TW | Canvas is `aria-hidden`. Colours are passed in as concrete hex values by `HeroBackdrop` (the shader cannot read CSS variables), refreshed on theme change. |
| `TargetCursor.tsx` | https://reactbits.dev/r/TargetCursor-TS-TW | None. `CtaCursor` scopes it to the CTA buttons, only mounts it for fine pointers, and skips it under reduced motion. |
| `CurvedLoop.tsx` | https://reactbits.dev/r/CurvedLoop-TS-TW | Full-width band (no `min-h-screen`), decorative `aria-hidden`, sentence case, and reduced motion is watched live through the site hook so the loop stops. |
| `PixelCard.tsx` | https://reactbits.dev/r/PixelCard-TS-TW | Fills its parent, uses the flat `--card` surface with a hairline `--border` rim (no `data-theme` on the card, so it follows the page theme), accepts `var(--token)` pixel colours, eases out, and is skipped entirely under reduced motion. |
| `Aurora.tsx` | https://reactbits.dev/r/Aurora-TS-TW | None. Used in `LightweightBand.tsx`, which skips it under reduced motion and passes the inverted band's concrete palette colours. |
| `BlurText.tsx` | https://reactbits.dev/r/BlurText-TS-TW | None. Used in `Hero.tsx` for the subhead; gated by the site reduced-motion hook. |
| `CircularText.tsx` | https://reactbits.dev/r/CircularText-TS-TW | None. Decorative spinning seal in `LightweightBand.tsx` (`draggable={false}`). |
| `CountUp.tsx` | https://reactbits.dev/r/CountUp-TS-TW | None. Used for the 3.7 MB figure and the step numbers. |
| `DecryptedText.tsx` | https://reactbits.dev/r/DecryptedText-TS-TW | None. Scrambles in Crash Doctor finding titles. |
| `ElectricBorder.tsx` | https://reactbits.dev/r/ElectricBorder-TS-TW | None. Wraps the Crash Doctor result card; only mounted when motion is allowed. |
| `FadeContent.tsx` | https://reactbits.dev/r/FadeContent-TS-TW | None. Used by `Reveal.tsx`, which renders a plain div under reduced motion before mounting it. |
| `GlareHover.tsx` | https://reactbits.dev/r/GlareHover-TS-TW | None. Glare sweep on the Also inside rows and the roadmap card. |
| `GooeyNav.tsx` | https://reactbits.dev/r/GooeyNav-TS-TW | Added an `ariaLabel` prop forwarded to the root `<nav aria-label>`. |
| `GradualBlur.tsx` | https://reactbits.dev/r/GradualBlur-TS-TW | None. Fades the bottom edge of the Crash Doctor log panel. |
| `LightRays.tsx` | https://reactbits.dev/r/LightRays-TS-TW | None. Backdrop of the final call to action; skipped under reduced motion. |
| `Magnet.tsx` | https://reactbits.dev/r/Magnet-TS-TW | None. Pulls the primary CTA toward the pointer; disabled under reduced motion. |
| `RippleGrid.tsx` | https://reactbits.dev/r/RippleGrid-TS-TW | None. Backdrop of the trust strip; skipped under reduced motion. |
| `RotatingText.tsx` | https://reactbits.dev/r/RotatingText-TS-TW | None. Idle hint in the Crash Doctor picker; the call site swaps it for static text under reduced motion. |
| `ScrollFloat.tsx` | https://reactbits.dev/r/ScrollFloat-TS-TW | Added an `id` prop forwarded to the `<h2>`. |
| `ScrollReveal.tsx` | https://reactbits.dev/r/ScrollReveal-TS-TW | Added an `id` prop forwarded to the `<h2>`. |
| `SplitFlapText.tsx` | https://reactbits.dev/r/SplitFlapText-TS-TW | None. Minimal-style status word in the Crash Doctor result header. |
| `SpotlightCard.tsx` | https://reactbits.dev/r/SpotlightCard-TS-TW | None. Trust cards and download cards; the site passes token colours through its CSS variables. |
| `StarBorder.tsx` | https://reactbits.dev/r/StarBorder-TS-TW | None. Star trail on the primary CTA (the button metrics come from `.btn.btn-star` in `index.css`). |
| `TextType.tsx` | https://reactbits.dev/r/TextType-TS-TW | None. Types the "Reading the log…" line in Crash Doctor. |
| `TrueFocus.tsx` | https://reactbits.dev/r/TrueFocus-TS-TW | Added `as` (`div` or `h2`), `id`, `className` and `wordClassName` props so the final call to action can use it as the section heading with the site's display type. Also inserts a space text node between word spans: flex layout ignores it visually, but the heading's accessible name keeps its word breaks. |

Each file keeps its React Bits API. Use them from `src/components/` rather
than editing copy in other folders.

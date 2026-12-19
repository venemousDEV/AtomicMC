# Vendored React Bits components

Source copied from [React Bits](https://reactbits.dev) on 2026-12-19. See
`LICENSE.md` in this folder for the license (MIT + Commons Clause).

| File | Source | Local changes |
| --- | --- | --- |
| `SplitText.tsx` | https://reactbits.dev/r/SplitText-TS-TW | Added a `display` prop so hero lines can be blocks. |
| `AnimatedContent.tsx` | https://reactbits.dev/r/AnimatedContent-TS-TW | Added an `as` prop (`div`, `ul`, `ol`) so list markup stays semantic. |
| `ClickSpark.tsx` | https://reactbits.dev/r/ClickSpark-TS-TW | Spark colours accept `var(--token)` values and are resolved from the active theme when a burst starts. |

Each file keeps its React Bits API. Use them from `src/components/` rather
than editing copy in other folders.

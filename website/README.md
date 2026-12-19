# AtomicMC website

The marketing site for AtomicMC. It is a small, separate React app: one page,
anchor navigation, no backend. Nothing here touches the launcher in the repo
root.

## Run it

You need Node.js 20.19 or newer (22.12 or newer also works).

```powershell
cd website
npm install
npm run dev      # local dev server, usually http://localhost:4300
npm run build    # type-check + production build into website/dist
npm run preview  # serve the built site locally
```

## Put it online

Upload the contents of `website/dist/` to any static host (Netlify, Cloudflare
Pages, GitHub Pages, S3, a plain web server). The build assumes the site lives
at the domain root (`/`). If you host it in a subfolder, set `base` in
`vite.config.ts`.

## Common changes

| I want to… | Edit |
| --- | --- |
| Change the download file, version, size or button label | `download` in `src/data/content.ts`, and replace the file in `public/downloads/` |
| Change headlines, feature copy, FAQ, steps or trust points | `src/data/content.ts` |
| Swap in the real logo | `src/components/Logo.tsx` (the `LogoMark` component) and `public/favicon.svg` |
| Adjust colors, type scale or animation timing | `src/index.css` |
| Change section order | `src/App.tsx` |

### Replacing the installer

The launcher is closed source, so the built Windows installer ships as a plain
file next to the site:

```powershell
# after building a new launcher release
Copy-Item ..\src-tauri\target\release\bundle\nsis\atomicmc_<version>_x64-setup.exe `
  public\downloads\AtomicMC-<version>-setup.exe -Force
```

Then update `href`, `fileName`, `version` and `size` in the `download` object in
`src/data/content.ts` (and delete the old installer from `public/downloads/`).
Every "Get AtomicMC" button on the page reads from that one object.

## How it is built

- **Vite + React + TypeScript**, styled with **Tailwind CSS v4**. All design
  tokens (colors, type sizes, motion timings) live in `src/index.css`, using the
  patina palette from `docs/DESIGN.md`.
- **Light and dark theme.** The chosen theme is stored in `localStorage` under
  `atomicmc-site-theme`. With no saved choice the site follows the computer's
  setting. A tiny inline script in `index.html` sets the theme before paint so
  the page never flashes. When View Transitions are supported, the switch
  expands as a circle from the toggle button; otherwise it switches instantly.
- **Motion.** `motion` (the `motion/react` package) handles the hero entrance,
  section reveals and the feature story crossfade. CSS handles the small state
  transitions. Visitors who ask for reduced motion get instant state changes and
  no sliding or fading.
- **React Bits.** Three animated components are vendored in
  `src/components/reactbits/` (source copied from
  [React Bits](https://reactbits.dev), MIT + Commons Clause; license and
  source links are in that folder):
  - `SplitText` lifts the two hero headline lines in word by word.
  - `AnimatedContent` staggers the scenario cards, the three steps and the
    trust points into view. It renders a `ul` / `ol` here so the lists stay
    semantic.
  - `ClickSpark` adds a short patina spark burst to the hero and final
    "Get AtomicMC" buttons. Its colours come from `--primary` and
    `--primary-foreground`, so it follows the theme, and it is off for reduced
    motion.

  These components need `gsap` and `@gsap/react` (both in `package.json`). The
  only local changes are a `display` prop on `SplitText`, an `as` prop on
  `AnimatedContent`, and resolving CSS variables to concrete canvas colours in
  `ClickSpark`.
- **Interactive preview.** `src/components/LauncherMockup.tsx` is a coded
  preview of the launcher. Its Play button runs a short fake launch: ready →
  checking Java → verifying files → starting game → running with a timer → stop.
  Only that button is real; the rest of the window is decorative.
- **Feature story.** On large screens the left column tells five short stories
  while the preview on the right sticks and changes as you scroll. On smaller
  screens each story carries its own preview.
- **No images or icon fonts.** Product previews are built from HTML and CSS and
  icons come from `lucide-react`, so the site stays sharp at any zoom level.

## Files worth knowing

```
index.html                  page shell + pre-paint theme script
public/downloads/           the installer linked by every "Get AtomicMC" button
public/favicon.svg          placeholder favicon (mirrors the placeholder logo)
src/data/content.ts         all copy, links and the download config
src/index.css               design tokens, themes and shared component styles
src/hooks/useTheme.ts       theme state + circular reveal
src/hooks/useScrollSpy.ts   highlights the current nav item
src/components/             header, hero, section and mockup components
src/components/reactbits/   vendored SplitText, AnimatedContent and ClickSpark
src/components/SparkCta.tsx the "Get AtomicMC" button + spark burst
```

The logo in `Logo.tsx` and `favicon.svg` is a placeholder and should be replaced
with the final AtomicMC mark.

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
npm test         # unit tests for the Crash Doctor rules and OS detection
npm run build    # type-check + production build into website/dist
npm run preview  # serve the built site locally
```

## Put it online

Upload the contents of `website/dist/` to any static host (Netlify, Cloudflare
Pages, GitHub Pages, S3, a plain web server). The site must live at the domain
root (`/`): the download link, logo, favicon and social preview image all use
root-absolute paths, so hosting it in a subfolder is not supported.

### Deploy to Vercel

The site is a plain static build, so it fits Vercel's free plan. The repo
contains both the launcher and the website, so Vercel must be told to build
only the `website` folder.

**From the Vercel website (recommended):**

1. Commit and push this repository to GitHub.
2. Open [vercel.com/new](https://vercel.com/new) and import the `AtomicMC`
   repository.
3. On the configure screen, click **Edit** next to **Root Directory** and
   select `website`. Vercel then fills in the Vite defaults: Build Command
   `npm run build` and Output Directory `dist`.
4. Click **Deploy**. Every later push to the production branch redeploys the
   site automatically.

**From the command line:** `cd website`, run `npx vercel login` once, then
`npx vercel` for a preview link or `npx vercel --prod` to publish. The
`vercel.json` in this folder sets the framework, build command, output
folder and long-lived caching for the hashed files in `assets/`.

`package.json` asks for Node 22.x because Vite 8 needs Node 20.19+ or
22.12+ and 22.x is the current Vercel runtime.

## Common changes

| I want to… | Edit |
| --- | --- |
| Change the download file, version, size or button label | `download` in `src/data/content.ts`, and replace the file in `public/downloads/` |
| Update the installer checksum | `sha256` in `download` in `src/data/content.ts` |
| Change the lightweight band copy or its three points | `lightweight` in `src/data/content.ts` |
| Change the Crash Doctor playground samples | `src/data/crashSamples.ts` |
| Change headlines, feature copy, FAQ, steps or trust points | `src/data/content.ts` |
| Update the logo / favicon | Replace `public/atomicmc.png` (a copy of the repo-root `atomicmc.png`), then run `scripts/make-favicon.ps1` and `scripts/make-og-image.ps1` |
| Adjust colors, type scale or animation timing | `src/index.css` |
| Change section order | `src/App.tsx` |
| Change the social preview image | `scripts/make-og-image.ps1` (writes `public/og-image.png`) |

### Replacing the installer

The launcher is closed source, so the built Windows installer ships as a plain
file next to the site:

```powershell
# after building a new launcher release
Copy-Item ..\src-tauri\target\release\bundle\nsis\atomicmc_<version>_x64-setup.exe `
  public\downloads\AtomicMC-<version>-setup.exe -Force
```

Then compute the new checksum and update `href`, `fileName`, `version`, `size`
**and** `sha256` in the `download` object in `src/data/content.ts` (and delete
the old installer from `public/downloads/`):

```powershell
(Get-FileHash .\public\downloads\AtomicMC-<version>-setup.exe -Algorithm SHA256).Hash
```

Every "Get AtomicMC" button on the page reads from that one object, and the
"Verify your download" panel shows the same `sha256`.

## What's on the page

The page leads with "extremely lightweight" and runs in this order: hero (with
the 3.7 MB callout), the inverted **Light by design** band (3.7 MB on disk and
around 7 MB of memory while idle), four scenario cards, the feature story, the
Crash Doctor playground, also-inside row, three-step strip, trust points,
what's new + roadmap, FAQ, headline loop, download & verify panel, and the
final call to action. The header nav points at Features and Download; the
footer repeats those two plus the download link in one row.

- **Lightweight band.** `LightweightBand.tsx` uses the `.band-invert` scope in
  `index.css`, which flips the patina tokens locally (dark on the light theme,
  pale on the dark theme). It overrides both the raw `--*` tokens used by
  `.btn-*` and the `--color-*` tokens used by Tailwind utilities, so buttons,
  icons and focus rings follow the band automatically.
- **Crash Doctor playground.** `CrashDoctorPlayground.tsx` runs the same
  pattern matching as the launcher's Crash Doctor in the browser, against four
  sample logs taken from `src-tauri/tests/fixtures/crash/`. No text is sent
  anywhere and the advice lines are illustrative. The rules in
  `src/lib/crashDoctor.ts` mirror `src-tauri/src/crash_doctor/rules.json`; when a
  launcher rule changes, update both. `npm test` checks the rules against the
  samples.
- **Download & verify.** `DownloadTrust.tsx` shows the installer name, size and
  SHA-256 hash, a copy button (with an `execCommand` fallback when the async
  clipboard is blocked), the PowerShell `Get-FileHash` command, and a plain note
  about the first-run SmartScreen prompt.
- **OS note.** `OsNote.tsx` shows a gentle "needs Windows" line only when
  `detectVisitorOs` classifies the browser's user agent as non-Windows. Windows
  and empty/unknown user agents see nothing.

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
- **React Bits.** 30 animated components are vendored in
  `src/components/reactbits/` (source copied from
  [React Bits](https://reactbits.dev), MIT + Commons Clause; license and
  source links are in that folder). Wherever something moves, a React Bits
  component drives it, with colours from the theme tokens and reduced-motion
  fallbacks:
  - **Hero.** `SplitText` lifts the two headline lines in word by word,
    `BlurText` brings in the subhead, and
    `DotGrid` (behind `HeroBackdrop.tsx`) is the quiet dot lattice. Dots lean
    away from the pointer and ripple on click; its colours are read from
    `--muted-foreground` and `--primary` and refreshed when the theme changes.
  - **Primary CTA (`SparkCta.tsx`).** A `StarBorder` star trail wraps the solid
    patina button, `Magnet` gives it a gentle pull toward the pointer, and
    `ClickSpark` adds a short spark burst on click. Colours follow the theme
    (and the inverted band), and all three are off for reduced motion.
  - **Header.** `GooeyNav` runs the desktop navigation: the patina pill moves
    with scroll spy and melts into particles on hover. Under reduced motion a
    plain static nav is rendered instead.
  - **Lightweight band.** `Aurora` washes the inverted band, `CountUp` rolls
    the "3.7 MB" and "~7 MB idle" figures, and `CircularText` is a slowly
    spinning seal around a feather icon. The CTA switches to the inverted
    palette.
  - **Crash Doctor.** `ScrollFloat` floats the heading in, `GradualBlur` fades
    the bottom edge of the log, `ElectricBorder` arcs around the result card,
    `SplitFlapText` flips the status word, `TextType` types the "Reading the
    log…" line, `DecryptedText` scrambles the finding titles in, and
    `RotatingText` cycles the idle hint under the Diagnose button.
  - **Trust strip.** `RippleGrid` slowly pulses behind the section,
    `ScrollReveal` scrubs the heading as you scroll, and `SpotlightCard` lights
    each card near the pointer.
  - **Also inside, What's new, Download trust.** `AnimatedContent` staggers the
    lists into view (rendered as `ul` / `ol` so lists stay semantic),
    `GlareHover` sweeps a glare across the feature rows and the roadmap card,
    and `SpotlightCard` adds a soft spotlight to the two download cards.
  - **Steps.** `CountUp` counts each step number (1, 2, 3) into view.
  - **Final CTA.** `LightRays` fans out behind the section and `TrueFocus`
    underlines each word of the heading in turn.
  - **Page-wide.** `FadeContent` powers every `Reveal`; `TargetCursor` (inside
    `CtaCursor.tsx`) turns the pointer into a small patina reticle over the
    "Get AtomicMC" buttons on fine pointers only; `CurvedLoop` (in
    `LoopBand.tsx`) is the slow headline wave between the FAQ and the final
    call to action; `PixelCard` shimmers the four scenario cards on hover
    (keyboard focus uses the normal focus ring instead of the shimmer).
  - **Reduced motion.** The canvases and loops listed above are skipped or
    stilled (Aurora, RippleGrid, LightRays, ElectricBorder, Magnet,
    ClickSpark, BlurText, TrueFocus, RotatingText, TargetCursor,
    CurvedLoop, PixelCard), Reveal skips FadeContent, and the header falls
    back to the static nav. Components with
    their own `prefers-reduced-motion` handling (`ScrollReveal`, `ScrollFloat`,
    `CountUp`, `DecryptedText`, `TextType`, `SplitFlapText`, `StarBorder`,
    `SpotlightCard`, `GlareHover`) also respect it.

  `FadeContent`, `ScrollFloat`, `ScrollReveal`, `TextType`, `SplitText` and
  `AnimatedContent` use `gsap` (and `SplitText` uses `@gsap/react`), all in
  `package.json`; the rest only need `motion` or a canvas. Local changes are
  small and listed in `src/components/reactbits/README.md`: a `display` prop
  on `SplitText`, an `as` prop on `AnimatedContent`, an `id` on `ScrollFloat`
  and `ScrollReveal`, `as` / `id` / `className` / `wordClassName` on
  `TrueFocus` (plus a space between word spans so the heading's accessible
  name keeps its word breaks), an `ariaLabel` prop on `GooeyNav`, and theme
  colours resolved to plain values for the canvases. Shared helpers in
  `src/hooks/useDocumentTheme.ts` and `src/hooks/useReducedMotion.ts` keep
  canvas colours and motion settings up to date when the theme or the system's
  reduce-motion setting changes while the page is open.
- **Interactive launcher preview.** `src/components/LauncherMockup.tsx` is a
  coded preview of the launcher, slightly tilted (`mock-3d` in `index.css`) so
  it reads as a 3D window. Everything in it works: the sidebar switches between
  Instances, Accounts, Settings and About; instances can be selected, launched
  and stopped (ready → checking Java → verifying files → starting game →
  running with a timer → stop), and new ones created; memory is kept per
  instance; settings have working switches; the account can switch between
  offline and Ely.by; and About can check for updates. Every launch and check
  is simulated in the browser and skips its waiting state under reduced motion.
- **Feature story.** On large screens the left column tells five short stories
  while the preview on the right sticks and changes as you scroll. On smaller
  screens each story carries its own preview. Each window gets a 3D tilt
  (`mock-3d` in `index.css`): tipped back at the top (`rotateX`), its right
  side brought forward (`rotateY`) and turned slightly clockwise (`rotateZ`),
  with a soft depth shadow. The angles are kept moderate so Chromium's
  perspective resampling doesn't soften the text too much. All five previews
  are interactive and animate tab changes, filtering, expanding panels and
  install/restore states with `motion` (and skip the motion and waiting states
  under reduced motion):
  - **Instances** — collapse either group, select a card, play or stop any
    instance, and create a new instance inline.
  - **Mods & Modrinth** — switch between Mods, Resource packs, Shaders and
    Datapacks, search the list, open Filters, and install or remove content.
    Every entry shows its real Modrinth icon from `public/mods/`.
  - **Time Machine** — restore any snapshot; a safety snapshot is added first
    and the storage figures update.
  - **Crash Doctor** — expand the log evidence, apply the memory fix, change
    memory under Java settings, install Fabric API and read the driver note.
  - **Sharing & accounts** — toggle what is shared, add or remove instances,
    create and switch groups, and switch the account between offline and
    Ely.by.
- **Brand mark and images.** Product previews are built from HTML and CSS and
  icons come from `lucide-react`, so the site stays sharp at any zoom level.
  The logo and favicon use the AtomicMC mark (`atomicmc.png` from the repository
  root, copied to `public/atomicmc.png`): `Logo.tsx` paints it as a CSS mask in
  the current text colour so it follows both themes, and the favicon and social
  preview are generated from it by `scripts/make-favicon.ps1` and
  `scripts/make-og-image.ps1` with Windows' built-in drawing tools.
  `index.html` points `og:image` / `twitter:image` at `/og-image.png` for now;
  make that an absolute URL once the final domain is known, since most social
  sites ignore relative image paths.
- **Meta tags.** `index.html` carries the lightweight-focused description,
  Open Graph and Twitter card tags, light/dark `theme-color` tags, and the
  `<title>` / social titles are simply "AtomicMC".

## Files worth knowing

```
index.html                  page shell, meta tags + pre-paint theme script
public/downloads/           the installer linked by every "Get AtomicMC" button
public/atomicmc.png         AtomicMC mark (copy of repo-root atomicmc.png)
public/favicon.png          256x256 favicon (generated from the mark)
public/apple-touch-icon.png 180x180 touch icon (generated from the mark)
public/og-image.png         1200x630 social preview (generated)
public/mods/                real Modrinth icons used by the Mods mockup
scripts/make-favicon.ps1    regenerates favicon.png and apple-touch-icon.png
scripts/make-og-image.ps1   regenerates public/og-image.png
src/data/content.ts         all copy, links and the download config
src/data/crashSamples.ts    sample crash logs for the playground
src/index.css               design tokens, themes, band scope, component styles
src/lib/crashDoctor.ts      playground crash rules (mirrors launcher rules.json)
src/lib/visitorOs.ts        user-agent OS classification
src/lib/*.test.ts           Node tests (npm test)
src/hooks/useTheme.ts       theme state + circular reveal
src/hooks/useDocumentTheme.ts  watches <html data-theme> for canvas colours
src/hooks/useReducedMotion.ts  live "reduce motion" setting for React + canvas
src/hooks/useVisitorOs.ts   reads the visitor OS once on mount
src/hooks/useScrollSpy.ts   highlights the current nav item
src/components/             header, hero, section and mockup components
src/components/LightweightBand.tsx    inverted "Light by design" band
src/components/CrashDoctorPlayground.tsx  sample crash log diagnostics
src/components/AlsoInside.tsx         skins, worlds & screenshots, Java row
src/components/WhatsNew.tsx           v0.1.0 highlights + roadmap card
src/components/DownloadTrust.tsx      download, SHA-256 verify steps, first run
src/components/CopyButton.tsx         copy hash button with fallback
src/components/OsNote.tsx             non-Windows note
src/components/reactbits/   30 vendored React Bits components (see its README)
src/components/SparkCta.tsx the "Get AtomicMC" button: StarBorder trail, Magnet
                            pull and ClickSpark burst
src/components/HeroBackdrop.tsx  hero dot lattice (DotGrid)
src/components/CtaCursor.tsx     reticle cursor over CTA buttons (TargetCursor)
src/components/LoopBand.tsx      headline wave band (CurvedLoop)
```

The logo, favicon and social preview all come from the AtomicMC mark
(`public/atomicmc.png`, copied from the repo-root `atomicmc.png`).

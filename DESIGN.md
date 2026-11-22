---
name: "AtomicMC"
description: "Apple-native, calm, spacious, utilitarian dark and light desktop design system for the AtomicMC Minecraft launcher."
---

## Overview

AtomicMC is a calm, utilitarian Windows desktop application for managing Minecraft instances, mods, and accounts. The visual language follows Apple-native desktop principles: spacious layouts, soft layered surfaces, minimal copy, thin Lucide outline icons, and `12px` corner radii on cards, buttons, and dialogs. Decorative illustrations, neon borders, and rainbow gradients are excluded.

---

## 1. Colors

The strict brand palette is centered on four core hues:
- **Primary Navy:** `#1B365D`
- **Secondary Blue:** `#005A9C`
- **Ice Cyan Accent:** `#60C1E5`
- **Soft Ice Tint:** `#A0E0EF`

Only one non-palette functional hue is permitted: **Destructive Red** (`#C93C3C` for solid fills with `#FFFFFF` text; `#FF8A8A` in dark theme and `#B42323` in light theme for error text, icons, and invalid input borders).

### Token Table (Dark & Light Themes)

| Role | Token | Dark Theme Hex | Light Theme Hex | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Background** | `surface` | `#0A1424` | `#FFFFFF` | Main window & content canvas |
| **Surface (Sidebar / Subtle)** | `surface-variant` | `#102038` | `#F2FAFD` | Translucent sidebar & card surface in light mode |
| **Elevated Surface** | `surface-container` | `#152844` | `#EBF7FC` | Cards, inputs, framed tables, recessed groups |
| **Elevated Surface (Hover)** | `surface-container-high` | `#1D3558` | `#DCF1F9` | Hover fills & nested controls |
| **Decorative Border** | `outline` | `#23416B` | `#C4E4F0` | Cards, table frames, sidebars, dialogs |
| **Divider** | `outline-variant` | `#172E4E` | `#DCF0F8` | Table row & section dividers |
| **Control Border** | `control-border` | `#5B7FA8` | `#6B88A6` | `1px` border on inputs, selects, textareas, checkboxes, radios, segmented tracks, off toggles (≥ 3:1 contrast) |
| **Text (Primary)** | `on-surface` | `#FFFFFF` | `#1B365D` | Headings, body copy, labels |
| **Muted Text (Secondary)** | `on-surface-variant` | `#A0E0EF` | `#47658A` | Captions, metadata, placeholders |
| **Primary Button Fill** | `primary-btn` | `#005A9C` | `#1B365D` | Paired with `#FFFFFF` text |
| **Secondary Button Fill** | `secondary-btn` | `#152844` | `#F2FAFD` | `1px` `outline` border, `on-surface` text |
| **Link & Selected Text** | `link` / `selected-text` | `#60C1E5` | `#005A9C` | `#60C1E5` is never used for text in Light mode |
| **Focus Ring** | `focus-ring` | `#60C1E5` | `#005A9C` | `2px` ring on keyboard focus (≥ 3:1 non-text contrast) |
| **Selected State Fill** | `selected-bg` | `#005A9C` | `#D7EFF8` | Paired with `3px` left indicator bar (`#60C1E5` dark / `#005A9C` light) |
| **Progress Bar & Indicator Fill** | `indicator` | `#60C1E5` | `#005A9C` | Track uses `surface-container` |
| **Destructive Fill** | `destructive` | `#C93C3C` | `#C93C3C` | Always paired with `#FFFFFF` text in both themes |
| **Destructive Text & Error Border** | `destructive-text` | `#FF8A8A` | `#B42323` | Error messages, invalid borders, destructive text links |
| **Success / Active Badge** | `status-active` | `#60C1E5` on `15%` `#60C1E5` | `#005A9C` on `#D7EFF8` | No green hue in strict palette |

```yaml
colors:
  primary: "#1B365D"
  secondary: "#005A9C"
  accent: "#60C1E5"
  accent-muted: "#A0E0EF"
  destructive: "#C93C3C"
  dark-destructive-text: "#FF8A8A"
  light-destructive-text: "#B42323"
  light-selected: "#D7EFF8"
  dark:
    primary: "#005A9C"
    on-primary: "#FFFFFF"
    surface: "#0A1424"
    surface-variant: "#102038"
    surface-container: "#152844"
    surface-container-high: "#1D3558"
    on-surface: "#FFFFFF"
    on-surface-variant: "#A0E0EF"
    outline: "#23416B"
    outline-variant: "#172E4E"
    control-border: "#5B7FA8"
    destructive-text: "#FF8A8A"
    focus-ring: "#60C1E5"
  light:
    primary: "#1B365D"
    on-primary: "#FFFFFF"
    surface: "#FFFFFF"
    surface-variant: "#F2FAFD"
    surface-container: "#EBF7FC"
    surface-container-high: "#DCF1F9"
    on-surface: "#1B365D"
    on-surface-variant: "#47658A"
    outline: "#C4E4F0"
    outline-variant: "#DCF0F8"
    control-border: "#6B88A6"
    selected: "#D7EFF8"
    destructive-text: "#B42323"
    focus-ring: "#005A9C"
```

### Developer Token Mapping (`shadcn/ui`)

Base radius: **`12px`** (`--radius: 0.75rem`).

| `shadcn/ui` Role | Dark Theme Hex | Light Theme Hex |
| :--- | :--- | :--- |
| `background` | `#0A1424` | `#FFFFFF` |
| `foreground` | `#FFFFFF` | `#1B365D` |
| `card` | `#152844` | `#F2FAFD` |
| `card-foreground` | `#FFFFFF` | `#1B365D` |
| `popover` | `#102038` | `#FFFFFF` |
| `popover-foreground` | `#FFFFFF` | `#1B365D` |
| `primary` | `#005A9C` | `#1B365D` |
| `primary-foreground` | `#FFFFFF` | `#FFFFFF` |
| `secondary` | `#152844` | `#EBF7FC` |
| `secondary-foreground` | `#FFFFFF` | `#1B365D` |
| `muted` | `#102038` | `#EBF7FC` |
| `muted-foreground` | `#A0E0EF` | `#47658A` |
| `accent` | `#1D3558` | `#D7EFF8` |
| `accent-foreground` | `#60C1E5` | `#005A9C` |
| `destructive` | `#C93C3C` | `#C93C3C` |
| `destructive-foreground` | `#FFFFFF` | `#FFFFFF` |
| `border` | `#23416B` | `#C4E4F0` |
| `input` | `#5B7FA8` | `#6B88A6` |
| `ring` | `#60C1E5` | `#005A9C` |

### Colors Appearing Outside the Core Palette (`#1B365D`, `#005A9C`, `#60C1E5`, `#A0E0EF`)

1. **Intentional System Neutrals & Functional Exceptions:**
   - `#FFFFFF` (white text in dark mode and on primary/destructive buttons; main background in light mode)
   - `#C93C3C` (destructive button fill), `#FF8A8A` (dark theme destructive/error text and invalid borders), `#B42323` (light theme destructive/error text and invalid borders)
   - `#5B7FA8` (dark `control-border`) and `#6B88A6` (light `control-border`) for ≥ 3:1 interactive control contrast
   - Derived dark/light navy & ice tints: `#0A1424`, `#102038`, `#152844`, `#1D3558`, `#23416B`, `#172E4E`, `#F2FAFD`, `#EBF7FC`, `#DCF1F9`, `#D7EFF8`, `#C4E4F0`, `#DCF0F8`, `#47658A`
2. **User Content Placeholders (Excluded from Theme):**
   - Pixel-art character avatars and world thumbnails represent real user data and are not part of the UI theme.

---

## 2. Typography

- **Primary Font Family:** `Lato` (all UI headings, body copy, labels, buttons, and navigation). Only **Lato Regular (`400`)** and **Lato Bold (`700`)** are bundled with the application; no other weights are used, and fonts are never loaded from a CDN.
- **Monospace Font Stack:** `"Cascadia Mono", Consolas, monospace` (logs console, UUIDs, device auth codes, and version/memory readouts). Monospace is **not** bundled; it is resolved from the system with `Consolas` as the Windows fallback.
- **Icons:** Lucide (`1.5px–1.75px` thin outline stroke)
- **Numerals:** `tabular-nums` on timestamps, memory readouts, download counts, and version numbers

| Style Token | Font Family | Size | Weight | Line Height | Letter Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `display-lg` | Lato | `32px` | `700` | `40px` | `-0.2px` |
| `headline-lg` | Lato | `24px` | `700` | `32px` | `-0.2px` |
| `headline-md` | Lato | `18px` | `700` | `24px` | `0px` |
| `title-md` | Lato | `15px` | `700` | `20px` | `0px` |
| `body-md` | Lato | `13px` | `400` | `18px` | `0px` |
| `body-sm` | Lato | `12px` | `400` | `16px` | `0px` |
| `label-md` | Lato | `13px` | `700` | `18px` | `0px` |
| `label-sm` | Lato | `12px` | `700` | `16px` | `0.2px` |

```yaml
typography:
  display-lg:
    fontFamily: "Lato"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: -0.2px
  headline-lg:
    fontFamily: "Lato"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Lato"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
  title-md:
    fontFamily: "Lato"
    fontSize: 15px
    fontWeight: 700
    lineHeight: 20px
  body-md:
    fontFamily: "Lato"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
  body-sm:
    fontFamily: "Lato"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
  label-md:
    fontFamily: "Lato"
    fontSize: 13px
    fontWeight: 700
    lineHeight: 18px
  label-sm:
    fontFamily: "Lato"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 16px
    letterSpacing: 0.2px
```

---

## 3. Spacing Scale

Built on a `4px` / `8px` grid:

| Token | Value | Common Usage |
| :--- | :--- | :--- |
| `gutter-xs` | `4px` | Icon-to-label tight gaps, segmented control inner padding |
| `gutter-sm` | `8px` | Inline button icon gaps, badge spacing |
| `gutter-md` | `12px` | Sidebar padding, card grid gaps, form field spacing |
| `gutter-lg` | `16px` | Card inner padding, section gaps |
| `gutter-xl` | `24px` | Page padding (`p-6`), major vertical section rhythm |
| `section` | `32px` | Wizard card padding (`p-7`/`p-8`) |
| `page-margin` | `24px` | Main content outer margin |

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 24px
```

---

## 4. Corner Radii

Base radius: **`12px`**.

| Token | Value | Usage |
| :--- | :--- | :--- |
| `sm` | `6px` | Small icon badges, segmented inner buttons, checkboxes, avatars |
| `DEFAULT` | `8px` | Nested list thumbnails |
| `md` | `12px` | **Standard (base radius):** cards, buttons, inputs, dialogs, slide-over panels, window frame |
| `lg` | `12px` | Matches `md` (`12px`) |
| `xl` | `16px` | Large standalone onboarding/feature containers |
| `full` | `9999px` | Status pills, version badges, toggle switches, scrollbars |

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 12px
  xl: 16px
  full: 9999px
```

---

## 5. Shadows, Blur & Performance

Blur is used **only** on the **sidebar**, **dialogs**, **slide-overs**, and the **docked progress panel**. Nothing else is glassy.

- **Reduce animations / Performance Rule:** When the **Reduce animations** setting is on, translucent blur is turned off and the sidebar, dialogs, slide-overs, and docked panels use solid surface colors (`surface-variant` for the sidebar, `surface` for dialogs, slide-overs, and docked panels) with the same borders and shadows.

| Surface | Blur (Default) | Background Opacity (Default) | Solid Fallback (`Reduce animations` on) | Shadow |
| :--- | :--- | :--- | :--- | :--- |
| **Left Sidebar (220px)** | `backdrop-blur-md` (`12px`) | Dark: `bg-dark-surface-variant/70`<br>Light: `bg-light-surface-variant/85` | Solid `surface-variant` | None |
| **Dialog Backdrop** | `backdrop-blur-sm` (`4px`) | Dark: `bg-dark-surface/75`<br>Light: `bg-primary/20` | Solid `surface` scrim (`85%` opacity) | None |
| **Dialog / Slide-over / Docked Progress Panel** | `backdrop-blur-md` (`12px`) | Dark: `bg-dark-surface/95`<br>Light: `bg-light-surface/95` | Solid `surface` | `shadow-2xl` (dark) / `shadow-xl` (light) |
| **App Window Frame** | None | Solid `surface` | Solid `surface` | `shadow-2xl` (dark) / `shadow-xl` (light) |
| **Cards & Inputs** | None | Solid `surface-container` / `surface-variant` | Solid `surface-container` / `surface-variant` | None (`1px` `outline` or `control-border`) |
| **Primary Buttons** | None | Solid fill | Solid fill | `shadow-sm` |

---

## 6. Component Rules

- **Buttons:** `12px` radius (`rounded-md`), `label-md` or `title-md` (`700` weight).
  - *Primary:* Dark `#005A9C` / Light `#1B365D` fill, `#FFFFFF` text; hover `90%` opacity; focus `2px` `#60C1E5` (dark) or `#005A9C` (light) ring; disabled `opacity-50 cursor-not-allowed`.
  - *Secondary:* `surface-container` / `surface-variant` fill, `1px` `outline` border; hover shifts to `surface-container-high`.
  - *Destructive:* `#C93C3C` fill with `#FFFFFF` text in both dark and light themes; focus `2px` `#FF8A8A` (dark) or `#B42323` (light) ring.
- **Inputs, Selects, Textareas, Checkboxes, Radios & Toggles:** `12px` radius (`6px` for checkboxes, `9999px` for radios and toggles), `1px` `control-border` (`#5B7FA8` dark / `#6B88A6` light), `surface-container` (dark) / `surface-variant` (light) background. Off-state toggle switches use `1px` `control-border`. Focus: `ring-2` `#60C1E5` (dark) or `#005A9C` (light). Error: `border-dark-destructive-text` (`#FF8A8A` in dark) or `border-light-destructive-text` (`#B42323` in light) with inline `body-sm` error text below.
- **Cards:** `12px` radius, `1px` decorative `outline` border, `14px–16px` padding. Hover subtly brightens border (`border-accent/40` in dark, `border-secondary/40` in light).
- **List Rows & Tables:** Contained in a single framed `12px`-radius box (`1px` `outline` border) with `1px` `outline-variant` horizontal dividers. Header row uses `label-sm` (`12px` / `700`) uppercase muted text. Hover fills row with `surface-container-high` (dark) or `surface-variant` (light). Selected list rows include the `3px` left indicator bar (`2px` radius) in `#60C1E5` (dark) or `#005A9C` (light).
- **Badges:** `rounded-full`, `label-sm` (`12px` / `700`). Status/Active badges use `#60C1E5` text on `15%` `#60C1E5` fill with a `6px` `#60C1E5` dot in dark mode, and `#005A9C` text on `#D7EFF8` fill with a `6px` `#005A9C` dot in light mode.
- **Tabs, Sidebar Items & Segmented Controls:** Selected sidebar items and vertical tabs use `12px` radius, `#005A9C` fill + `#FFFFFF` text (dark) or `#D7EFF8` fill + `#005A9C` text (light), **plus** a `3px` left indicator bar with `2px` radius (`#60C1E5` in dark, `#005A9C` in light) so selection never relies on fill color alone. Segmented control tracks use `1px` `control-border` with `p-0.5` outer `rounded-md` track and `rounded-sm` (`6px`) active thumb.
- **Dialogs & Slide-over Panels:** `12px` radius (`rounded-md`), `1px` `outline` border, `backdrop-blur-md` surface over a dimmed `backdrop-blur-sm` scrim (solid surfaces when Reduce animations is on). Cancel button sits left; primary or red destructive action sits right.
- **Toasts:** Docked bottom-right (`bottom-5 right-6`), `12px` radius, `1px` `outline` border, `body-sm` single-line message with leading Lucide icon.
- **Progress Bars & Spinners:** `8px` (`h-2`) `rounded-full` track in `surface-container` with `#60C1E5` fill in dark mode and `#005A9C` fill in light mode.

---

## 7. Layout Dimensions

- **Desktop App Window:** Minimum window size `900x600`, default `1100x700` (fluidly adapts between `900px` and `1100px` width without horizontal scrolling)
- **Windows Installer Wizard:** `500px × 380px`
- **Custom Title Bar Height:** `40px` (`h-10`), blended into window with no bottom separator line
- **Primary Left Sidebar Width:** `220px` fixed
- **Secondary Sub-Navigation Width:** `180px` (Instance Detail tabs & Global Settings sections)
- **Page Padding:** `24px` (`p-6`)
- **Centered Wizard / Auth Card Max Width:** `512px` (`max-w-lg`) to `576px` (`max-w-xl`)

---

## 8. Motion

Fast, calm transitions on `transform`, `opacity`, and `color` only (never `transition-all` on geometry):
- **State Change:** `120ms`, `0ms` delay, `ease-out` (button hovers, focus rings, card borders)
- **Surface Enter:** `200ms`, `0ms` delay, `cubic-bezier(0.16, 1, 0.3, 1)` (dialogs, slide-overs, toasts)
- **Reduced Motion:** When the **Reduce animations** setting is on, all transition durations are `0ms`, and translucent blur on the sidebar, dialogs, slide-overs, and docked panels is disabled in favor of solid surface colors (`surface-variant` for the sidebar, `surface` for dialogs/panels).

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  reduced-motion:
    duration: 0ms
    blur: false
```

---

## 9. Accessibility

- **Conformance Target:** WCAG 2.1 Level AA across both dark and light themes.
- **Text Contrast:** All text-on-background pairs meet or exceed `4.5:1` contrast.
- **Non-Text Contrast:** All interactive input and control borders use `control-border` (`#5B7FA8` dark / `#6B88A6` light), and all focus rings and progress/status indicators use `focus-ring` / `indicator` (`#60C1E5` dark / `#005A9C` light), meeting or exceeding `3:1` contrast against adjacent surfaces. Selected navigation items, vertical tabs, and list rows pair fill color with a `3px` left indicator bar so state is never conveyed by color alone.
- **Keyboard Navigation:** All interactive elements (buttons, links, tabs, list rows, inputs, toggles, icon actions) are keyboard-reachable in logical DOM order and display a visible `2px` focus ring on `:focus-visible`.
- **Click Targets:** Minimum interactive click target size is `32×32px`.

### Non-Text Contrast Table (`≥ 3:1`)

| Non-Text Token | Surface / Background | Theme | Contrast Ratio | WCAG AA (`≥ 3:1`) |
| :--- | :--- | :--- | :--- | :--- |
| `#5B7FA8` (`dark-control-border`) | `#0A1424` (`dark-surface`) | Dark | `4.43:1` | Pass |
| `#5B7FA8` (`dark-control-border`) | `#102038` (`dark-surface-variant`) | Dark | `3.92:1` | Pass |
| `#5B7FA8` (`dark-control-border`) | `#152844` (`dark-surface-container`) | Dark | `3.56:1` | Pass |
| `#60C1E5` (`focus-ring` / `indicator`) | `#0A1424` (`dark-surface`) | Dark | `9.01:1` | Pass |
| `#60C1E5` (`focus-ring` / `indicator`) | `#102038` (`dark-surface-variant`) | Dark | `7.98:1` | Pass |
| `#60C1E5` (`focus-ring` / `indicator`) | `#152844` (`dark-surface-container`) | Dark | `7.23:1` | Pass |
| `#6B88A6` (`light-control-border`) | `#FFFFFF` (`light-surface`) | Light | `3.69:1` | Pass |
| `#6B88A6` (`light-control-border`) | `#F2FAFD` (`light-surface-variant`) | Light | `3.49:1` | Pass |
| `#6B88A6` (`light-control-border`) | `#EBF7FC` (`light-surface-container`) | Light | `3.38:1` | Pass |
| `#005A9C` (`focus-ring` / `indicator`) | `#FFFFFF` (`light-surface`) | Light | `7.14:1` | Pass |
| `#005A9C` (`focus-ring` / `indicator`) | `#F2FAFD` (`light-surface-variant`) | Light | `6.75:1` | Pass |
| `#005A9C` (`focus-ring` / `indicator`) | `#EBF7FC` (`light-surface-container`) | Light | `6.54:1` | Pass |
| `#005A9C` (`focus-ring` / `indicator`) | `#D7EFF8` (`light-selected`) | Light | `5.98:1` | Pass |

---

## 10. Contrast Ratio Audit (Text Pairs)

Every text-on-background color pair used in AtomicMC meets WCAG AA (`≥ 4.5:1`):

| Text Color | Background Color | Theme | Contrast Ratio | WCAG AA (`≥ 4.5:1`) |
| :--- | :--- | :--- | :--- | :--- |
| `#FFFFFF` (`on-surface`) | `#0A1424` (`dark-surface`) | Dark | `18.45:1` | Pass |
| `#A0E0EF` (`on-surface-variant`) | `#0A1424` (`dark-surface`) | Dark | `12.65:1` | Pass |
| `#60C1E5` (`accent`) | `#0A1424` (`dark-surface`) | Dark | `9.01:1` | Pass |
| `#FF8A8A` (`dark-destructive-text`) | `#0A1424` (`dark-surface`) | Dark | `8.13:1` | Pass |
| `#FFFFFF` (`on-surface`) | `#102038` (`dark-surface-variant`) | Dark | `16.33:1` | Pass |
| `#A0E0EF` (`on-surface-variant`) | `#102038` (`dark-surface-variant`) | Dark | `11.20:1` | Pass |
| `#60C1E5` (`accent`) | `#102038` (`dark-surface-variant`) | Dark | `7.98:1` | Pass |
| `#FF8A8A` (`dark-destructive-text`) | `#102038` (`dark-surface-variant`) | Dark | `7.20:1` | Pass |
| `#FFFFFF` (`on-surface`) | `#152844` (`dark-surface-container`) | Dark | `14.80:1` | Pass |
| `#A0E0EF` (`on-surface-variant`) | `#152844` (`dark-surface-container`) | Dark | `10.15:1` | Pass |
| `#60C1E5` (`accent`) | `#152844` (`dark-surface-container`) | Dark | `7.23:1` | Pass |
| `#FF8A8A` (`dark-destructive-text`) | `#152844` (`dark-surface-container`) | Dark | `6.52:1` | Pass |
| `#FFFFFF` (`on-surface`) | `#1D3558` (`dark-surface-container-high`) | Dark | `12.34:1` | Pass |
| `#A0E0EF` (`on-surface-variant`) | `#1D3558` (`dark-surface-container-high`) | Dark | `8.46:1` | Pass |
| `#60C1E5` (`accent`) | `#1D3558` (`dark-surface-container-high`) | Dark | `6.02:1` | Pass |
| `#FF8A8A` (`dark-destructive-text`) | `#1D3558` (`dark-surface-container-high`) | Dark | `5.44:1` | Pass |
| `#FFFFFF` (`on-primary`) | `#005A9C` (`dark-primary`) | Dark | `7.14:1` | Pass |
| `#60C1E5` (`accent`) | `#203F5C` (`15%` `#60C1E5` on `#152844`) | Dark | `5.32:1` | Pass |
| `#A0E0EF` (`accent-muted`) | `#2A445E` (`15%` `#A0E0EF` on `#152844`) | Dark | `6.90:1` | Pass |
| `#FFFFFF` (button text) | `#C93C3C` (`destructive`) | Dark & Light | `5.01:1` | Pass |
| `#1B365D` (`on-surface`) | `#FFFFFF` (`light-surface`) | Light | `12.12:1` | Pass |
| `#47658A` (`on-surface-variant`) | `#FFFFFF` (`light-surface`) | Light | `6.01:1` | Pass |
| `#005A9C` (`secondary`) | `#FFFFFF` (`light-surface`) | Light | `7.14:1` | Pass |
| `#B42323` (`light-destructive-text`) | `#FFFFFF` (`light-surface`) | Light | `6.55:1` | Pass |
| `#1B365D` (`on-surface`) | `#F2FAFD` (`light-surface-variant`) | Light | `11.47:1` | Pass |
| `#47658A` (`on-surface-variant`) | `#F2FAFD` (`light-surface-variant`) | Light | `5.68:1` | Pass |
| `#005A9C` (`secondary`) | `#F2FAFD` (`light-surface-variant`) | Light | `6.75:1` | Pass |
| `#B42323` (`light-destructive-text`) | `#F2FAFD` (`light-surface-variant`) | Light | `6.20:1` | Pass |
| `#1B365D` (`on-surface`) | `#EBF7FC` (`light-surface-container`) | Light | `11.11:1` | Pass |
| `#47658A` (`on-surface-variant`) | `#EBF7FC` (`light-surface-container`) | Light | `5.50:1` | Pass |
| `#005A9C` (`secondary`) | `#EBF7FC` (`light-surface-container`) | Light | `6.54:1` | Pass |
| `#B42323` (`light-destructive-text`) | `#EBF7FC` (`light-surface-container`) | Light | `6.00:1` | Pass |
| `#1B365D` (`on-surface`) | `#DCF1F9` (`light-surface-container-high`) | Light | `10.39:1` | Pass |
| `#47658A` (`on-surface-variant`) | `#DCF1F9` (`light-surface-container-high`) | Light | `5.15:1` | Pass |
| `#005A9C` (`secondary`) | `#DCF1F9` (`light-surface-container-high`) | Light | `6.11:1` | Pass |
| `#B42323` (`light-destructive-text`) | `#DCF1F9` (`light-surface-container-high`) | Light | `5.61:1` | Pass |
| `#1B365D` (`on-surface`) | `#D7EFF8` (`light-selected`) | Light | `10.15:1` | Pass |
| `#47658A` (`on-surface-variant`) | `#D7EFF8` (`light-selected`) | Light | `5.03:1` | Pass |
| `#005A9C` (`secondary`) | `#D7EFF8` (`light-selected`) | Light | `5.98:1` | Pass |
| `#B42323` (`light-destructive-text`) | `#D7EFF8` (`light-selected`) | Light | `5.49:1` | Pass |
| `#FFFFFF` (`on-primary`) | `#1B365D` (`primary`) | Light | `12.12:1` | Pass |

---

## Voice & Content Strategy

Utilitarian, concise, technical, calm. Actions use direct verbs (`Play`, `Stop`, `Install`, `Browse mods`, `Open folder`). No exclamation marks or marketing copy.

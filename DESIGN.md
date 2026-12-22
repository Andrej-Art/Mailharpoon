---
version: 2
name: Mailharpoon
description: Design system of the Mailharpoon website in the family look of iSecNewton. Same ground, type and plates as the company site; Mailharpoon keeps its pink as the product accent. Square corners, mono labels, halftone engravings, thin condensed headlines.

colors:
  dark:
    canvas: "#070B26"
    surface: "#0C1133"
    surface-2: "#111740"
    hairline: "rgba(170, 185, 255, 0.14)"
    hairline-strong: "rgba(170, 185, 255, 0.32)"
    ink: "#F2F4FF"
    ink-muted: "#A3ABCF"
    ink-faint: "#6C7499"
    accent: "#FF5AA8"
    accent-hover: "#FF80BC"
    on-accent: "#16050E"
    accent-soft: "rgba(255, 90, 168, 0.14)"
    safe: "#56C98D"
    warn: "#F0B54A"
    danger: "#FF7B6B"
    cobalt: "#0052CC"
    pale: "#A0B8FF"
  light:
    canvas: "#F3F4F8"
    surface: "#FFFFFF"
    surface-2: "#E9EBF3"
    hairline: "rgba(20, 24, 60, 0.14)"
    hairline-strong: "rgba(20, 24, 60, 0.32)"
    ink: "#0E1020"
    ink-muted: "#4A5070"
    ink-faint: "#6B7190"
    accent: "#B8106A"
    accent-hover: "#9A0D59"
    on-accent: "#FFFFFF"
    accent-soft: "rgba(184, 16, 106, 0.10)"
    safe: "#146C3C"
    warn: "#835400"
    danger: "#B3261E"

typography:
  family-display: "Antonio, Oswald, Arial Narrow, sans-serif"
  family-sans: "IBM Plex Sans, Helvetica Neue, Arial, sans-serif"
  family-mono: "IBM Plex Mono, Menlo, Consolas, monospace"
  h1: { family: display, size: "clamp(56px, 7vw, 108px)", weight: 200, line-height: 0.92, second-line: accent }
  h2: { family: display, size: "clamp(40px, 4.6vw, 64px)", weight: 300, line-height: 0.96 }
  h3: { family: display, size: "28px", weight: 400, line-height: 1.1 }
  lead: { size: "19px", weight: 400, line-height: 1.55, colour: ink-muted, measure: "56ch" }
  body: { size: "16px", weight: 400, line-height: 1.6 }
  small: { size: "13.5px", colour: ink-muted }
  crumb: { family: mono, size: "11px", tracking: "0.1em", case: uppercase, prefix: "// " }
  button: { family: display, size: "14px", weight: 500, tracking: "0.08em", case: uppercase }
  row-name: { family: display, size: "16px", weight: 500, tracking: "0.04em", case: uppercase }
  big-number: { family: display, size: "48px to 96px", weight: 200 to 300, line-height: 1 }

spacing: [4, 8, 12, 16, 24, 32, 48, 64, 88]
radius: { all: 0 }
measure: 56ch for leads, 36em for running text
tap-target: 44px on touch, 24px minimum anywhere
---

# Mailharpoon design system

## Overview

Mailharpoon is a project by iSecNewton and wears the family look of the company site: a deep
blue ground, thin condensed headlines, mono labels, square corners and collages in the manner of
antique engravings, halftoned and laid under scanlines. Mailharpoon keeps its pink as the product
accent; the company's cobalt only appears in the Newton badge of the endorsement.

The mock this system follows lives in the iSecNewton repository (`mock/mailharpoon/`). Where the
mock shortens a text, the site keeps its full text.

**Principles**

1. **The check field is the centre.** The hero puts the field in the middle of the collage, large
   (68 px high, up to 880 px wide), focused on load where there is a mouse. Everything else on the
   start page follows it: the three decisions, the result, how it works, how we spot a fake.
2. **One accent.** Pink marks the brand, the primary action, the active tab, the number of a row
   and the second line of every headline. There is one filled pink button per view.
3. **Verdict colours mean something.** `safe`, `warn` and `danger` are reserved for verdicts and
   measured results. A verdict is always colour plus dot plus word ("gefährlich · deny"). "No
   verdict possible" is neutral: muted text, no score.
4. **Type does the work.** Antonio at weight 200 to 300 for headlines and big numbers, IBM Plex
   Sans for reading, IBM Plex Mono for labels, crumbs, numbers and code. No bold weights.
5. **Plates, not photos.** Every image is a halftoned engraving collage with a hairline, a
   scanline overlay and a mono caption ("Fig. 3 · …"). Text never sits on an image without the
   vignette or the band gradient underneath.
6. **Light and dark are equals.** The page follows the system setting; the toggle overrides it.
   The light theme keeps the same structure with a pale ground.

## Colors

All values are in the front matter and in `src/app/globals.css` as `--color-*` tokens. The
translucent vignettes and band gradients use the ground as RGB channels (`--canvas-rgb`), so they
work in both themes. The older names (`void`, `panel`, `fg`, `muted`, `dim`, `harpoon`, `ok`,
`bad`) are aliases of the semantic tokens.

## Typography

Three families, self-hosted from `src/app/fonts/` through `next/font/local` (SIL Open Font License, notices in
`NOTICE.md` and `public/licenses/`):

| Role | Family | Use |
| --- | --- | --- |
| display | Antonio 200–500 | h1 to h4, buttons, nav labels, row names, big numbers |
| sans | IBM Plex Sans 400–500 | running text, leads, descriptions |
| mono | IBM Plex Mono 400–500 | crumbs, tags, numbers, code, domains, status labels |

Headlines are thin and large with a line height near 0.95; the second line of a page title is
pink (`h1 em`). Crumbs are mono, 11 px, uppercase, letter-spaced 0.1 em and prefixed with "// "
(by CSS, hidden from screen readers). Domains from checked links are always mono and defanged.

## Layout

- Content width 1180 px (`.wrap`), 28 px side padding, 16 px below 600 px.
- Sections are `.block`: 88 px above, 64 px below, a hairline between them, an optional outlined
  background word (`.bgword`) in the top right.
- Two columns (`.two`) from 960 px, one column below.
- Sub-pages start with the band (`.band`): the page's collage, the left-to-right gradient, crumb,
  title with the pink second line, lead, and facts or buttons where the page has them.
- The result of a check renders directly below the hero, full width, in the same layout as the
  mock's result section.

## Components

**Announcement bar.** Pink, mono uppercase, with a small dark button.

**Brand.** The logo is the card (`public/brand/mailharpoon-card-*.png`, 1000 × 1320): the name in
Antonio over the harpooner with the pierced letter, a comic line drawing. Pink lines on the dark
theme, navy on the light one, white on pink (the sticker) for social media and the brand block of
the start page. `BrandCard` in `src/components/Brand.tsx` renders both colourings; `.card-mini` in
the stylesheet shows the one for the current theme. The mark, the harpoon through the letter
(`public/brand/mailharpoon-mark.png`), stands where the card has no room: browser icon
(`public/favicon-48.png`, `public/favicon-512.png`), plugin icon, the plugin lockup on the MCP page.
The motto "Erst prüfen. Dann klicken." / "Check first. Then click." is the hero headline, the text
of the brand block and of the Open Graph card (`public/brand/og-de.png`, `og-en.png`). The former
mascot files stay in `public/` and are not shown. Decided on 21 December 2026 (issue #81).

**Top bar.** 64 px, sticky, blurred ground. The card (42 px tall) and the word "Mailharpoon" with a square Beta tag,
the pages as Antonio uppercase links with a pink underline for the current one, then the pink
"Link prüfen" button, theme and language as small mono squares, and the endorsement "ein Projekt
von iSecNewton" with the Newton badge. Below 960 px the pages fold into a "Menü" dropdown that
also holds contact, the other language and the theme switch; below 600 px the endorsement and the
Beta tag are hidden.

**Buttons.** `.btn`: pink fill, Antonio 14 px uppercase, square. `.btn.ghost`: transparent with a
strong hairline. `.link`: underlined uppercase text.

**Check field (signature component).** `.checker.big`: tabs as mono chips, the field with the
pink button on the right (stacked below 600 px), example chips, and the privacy line on a dark
backdrop. Focus lights the field pink.

**Tables.** `.table` with `.row`: number in pink mono, name in Antonio uppercase with a plain
description below, and a mono meta cell on the right. Used for reasons, checks, guides, limits
and sources.

**Steps.** `.steps` with `.step`: a thin pink number ("01_"), an Antonio title and a muted text.

**Panel.** `.panel`: surface fill, strong hairline, a mono head row and a body.

**Verdict.** `.verdict`: the score as a thin 96 px number in the verdict colour, "/ 100", the
verdict word with its decision ("gefährlich · deny"), the lead sentence and a mono line with the
link, time, confidence and duration.

**Plates.** `.plate` with `.plate-img`: the image, a hairline, scanlines and a mono caption.

**Slider.** `.slider` on the methodology page: eight tabs, one slide per layer with a readout
panel, a progress bar, counter and arrows. Autoplays every six seconds while on screen, pauses
under the pointer, follows tabs, arrow keys and swipes, and stands still with reduced motion.

**Notice.** `.tui`: a small square dialog in the bottom right from 640 px, under the header on
phones.

## Motion

The hero's collage reveals with a CRT-on clip, the bait spot pulses and pings, the sweep runs down
every nine seconds, and the plate follows a fine pointer a little. `prefers-reduced-motion`
disables all of it, the slider's autoplay and every transition.

## Responsive behaviour

- Designed for 1440 px, 834 px and 390 px; no horizontal scrolling at any width.
- Field and button stack below 600 px; slider tabs show four per row on phones; two-column
  sections become one column below 960 px; footer columns go 4, 2, 1.
- Touch targets 44 × 44 px where people tap; inline links get a 4 px underline offset.

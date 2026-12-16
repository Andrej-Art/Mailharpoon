---
version: 1
name: Mailharpoon
description: Design system of the Mailharpoon website. Calm, legible and trustworthy - a security product that explains instead of impressing. One brand accent (harpoon pink), a quiet violet-tinted neutral ladder, semantic verdict colours that are never decorative, two typefaces, no effects over text.

colors:
  light:
    canvas: "#f7f6fa"
    surface: "#ffffff"
    surface-2: "#f0eef5"
    hairline: "#e2deea"
    hairline-strong: "#bdb5cc"
    control: "#857c96"
    ink: "#16121d"
    ink-muted: "#4b4559"
    ink-faint: "#655e73"
    accent: "#b8106a"
    on-accent: "#ffffff"
    accent-soft: "#fbe7f1"
    safe: "#146c3c"
    safe-soft: "#e6f4ec"
    warn: "#835400"
    warn-soft: "#fcf1d8"
    danger: "#b3261e"
    danger-soft: "#fcebe9"
  dark:
    canvas: "#100c16"
    surface: "#18131f"
    surface-2: "#211b2b"
    hairline: "#2e2739"
    hairline-strong: "#4a4159"
    control: "#7d7392"
    ink: "#f2eff7"
    ink-muted: "#c4bdd0"
    ink-faint: "#9e97ac"
    accent: "#ff5aa8"
    on-accent: "#16050e"
    accent-soft: "#3a1530"
    safe: "#56c98d"
    safe-soft: "#11291d"
    warn: "#f0b54a"
    warn-soft: "#2e2410"
    danger: "#ff7b6b"
    danger-soft: "#341614"

typography:
  family-sans: "Geist, system-ui, sans-serif"
  family-mono: "Geist Mono, ui-monospace, Menlo, monospace"
  display: { size: "clamp(2.25rem, 5vw, 3.5rem)", weight: 700, line-height: 1.08, tracking: "-0.025em" }
  h2: { size: "clamp(1.625rem, 3vw, 2.25rem)", weight: 700, line-height: 1.15, tracking: "-0.02em" }
  h3: { size: "1.25rem", weight: 600, line-height: 1.3 }
  lead: { size: "clamp(1.125rem, 1.6vw, 1.3125rem)", weight: 400, line-height: 1.6 }
  body: { size: "1.0625rem (17px), 1.125rem (18px) from 640px", weight: 400, line-height: 1.65 }
  small: { size: "0.9375rem (15px)", weight: 400, line-height: 1.55 }
  eyebrow: { size: "0.875rem (14px)", weight: 600, tracking: "0.06em", case: uppercase }
  mono: { size: "0.875rem (14px) minimum", features: "tabular-nums" }

spacing: [4, 8, 12, 16, 24, 32, 48, 64, 96]
radius: { sm: 6px, md: 10px, lg: 14px, pill: 9999px }
measure: 36em (about 70 characters)
tap-target: 44px on touch, 24px minimum anywhere
---

# Mailharpoon design system

## Overview

Mailharpoon tells people whether a link or a message is a scam, and why. Someone arrives here
unsure, often worried, sometimes after they already clicked. The design has one job: make the
answer easy to find and easy to read. It should feel like a calm, competent colleague, not a
hacker movie.

**Principles**

1. **Clarity before effect.** No glow, scanlines, animated gradients or pixel fonts on
   anything people read or press. Personality lives in the mascot, the pink and the wording.
2. **One accent.** Harpoon pink (`accent`) marks the brand, the primary action and links.
   There is exactly one filled pink button per view.
3. **Verdict colours mean something.** `safe`, `warn` and `danger` are reserved for verdicts,
   measured results and warnings. They never decorate. A verdict is always colour **plus**
   icon **plus** word ("Gefährlich", "Verdächtig", "Unbedenklich", "Keine Aussage möglich"), because pink and red have
   similar lightness and about 8 % of men do not see red and green apart.
   The fourth verdict, "No verdict possible" (`unknown`, too little was checked), is neutral on
   purpose: `ShieldEllipsis`, `ink` text, `surface-2` fill and a `control` border (at least
   3 : 1). It never uses `safe` green, and it shows no score and no risk bar, because any number
   would read as reassurance.
4. **The scanner is the hero.** The input is visible without scrolling on every screen size
   (measured: 488 px from the top on a 390 × 844 phone). The privacy notice sits at the top
   on phones and in the bottom-right corner from 640 px, so it never covers the input. Nothing is placed above it that
   competes with it.
5. **Legible by default.** Body text 17 to 18 px, lines no wider than 68 characters, every
   text pair at least 4.5 : 1 in both themes, every touch target 44 px.
6. **Light and dark are equals.** The page follows the system setting; the toggle overrides
   it. Every token exists in both themes and every pair is checked in both.

**Key characteristics**

- Quiet violet-tinted neutrals: a canvas, a white (or lifted dark) surface for cards, and a
  second surface for inset areas. Hierarchy comes from this ladder and from hairlines, not
  from shadows.
- Cards with 14 px corners and a 1 px hairline. Buttons and inputs with 10 px corners.
- Two typefaces: Geist for everything people read, Geist Mono for domains, code and numbers.
  Both are self-hosted through `next/font` at build time (SIL Open Font License); the
  browser never contacts a font service.
- The captain mascot appears at most twice per page (hero and closing call to action), never
  inside cards and never behind text.

## Colors

All values are in the front matter and in `src/app/globals.css` as `--color-*` tokens.
Measured contrast ratios (WCAG 2.x formula), checked 16.12.2026:

| Pair | Light | Dark |
| --- | --- | --- |
| ink on canvas / surface | 17.1 / 18.4 | 17.0 / 16.0 |
| ink-muted on canvas / surface-2 | 8.5 / 8.0 | 10.6 / 9.2 |
| ink-faint on canvas / surface-2 | 5.7 / 5.4 | 6.9 / 6.0 |
| accent on canvas / surface | 5.9 / 6.3 | 6.7 / 6.3 |
| on-accent on accent (button) | 6.3 | 6.9 |
| safe / warn / danger on their soft fill | 5.7 / 5.8 / 5.7 | 7.5 / 8.3 / 6.5 |
| control (input border) on surface | 3.9 | 4.1 |

Rules:

- Text uses `ink`, `ink-muted` or `ink-faint`. `ink-faint` is for secondary text of 14 px
  and up (at least 5.4 : 1 in both themes).
- `hairline` and `hairline-strong` are for decoration (card edges, dividers). Anything that
  marks an interactive control uses `control` (at least 3 : 1).
- Never hard-code a colour in a component. If a component needs a colour that does not exist,
  add a token in both themes and check it.
- Focus is a 2 px `accent` outline with 2 px offset on every interactive element. Text
  fields show it as a 2 px `accent` ring around the whole field.

## Typography

| Role | Size | Weight | Line height | Use |
| --- | --- | --- | --- | --- |
| display | clamp(36-56 px) | 700 | 1.08 | One `h1` per page |
| h2 | clamp(26-36 px) | 700 | 1.15 | Section titles |
| h3 | 20 px | 600 | 1.3 | Card titles |
| lead | 18-21 px | 400 | 1.6 | First paragraph under a title |
| body | 17 px, 18 px from 640 px | 400 | 1.65 | All running text |
| small | 15 px | 400 | 1.55 | Sources, notes, captions |
| eyebrow | 14 px caps, +0.06em | 600 | 1.4 | Label above a section title |
| mono | 14 px minimum | 400-600 | 1.5 | Domains, code, scores, measured numbers (tabular) |

- Running text (`.text-body`) carries `max-width: 36em` itself. Other text sits in a column of
  at most `36em` (utility `.measure`), about 70
  characters at the font size of the element it sits on. Put it on the text element itself;
  on a container it measures against the body size, so larger text inside gets fewer
  characters. `ch` is not used: prose averages narrower than the `0`
  glyph, so `68ch` gave 80 to 93 characters per line.
- Text in fields people type into is at least 16 px; below that iOS zooms into the field.
- Domains from checked links are always mono and defanged (`example[.]com`), never links.
- Numbers that are compared (scores, percentages) use `tabular-nums`.

## Layout

- Spacing steps: 4, 8, 12, 16, 24, 32, 48, 64, 96 px. Sections are 64 px apart on mobile and
  96 px on desktop. Cards have 24 px padding on mobile and 32 px on desktop.
- Content width: 1200 px for the home page and header, 1152 px for content pages,
  `.measure` for text. One column on phones; two or three card
  columns from 768 px.
- Page rhythm on the home page: navigation, hero with scanner, report slot, how it works,
  measured results, spotting phishing, what to do after a click, guides, FAQ, closing call to
  action, footer. Every section starts with eyebrow, `h2` and at most one lead paragraph.

## Components

**Navigation.** Sticky bar, 64 px high, surface colour with a hairline below. Logo mark and
word "Mailharpoon" on the left, with a "Beta" pill from 640 px. From 1280 px five text links
(15 px, weight 500), the active one in `accent` with a 2 px underline. On the right: one
filled "Link prüfen" button (from 640 px), GitHub (from 640 px), theme toggle and language
switch as 44 px squares, and the menu, which holds every page at every width.

**Buttons.** Primary: `accent` fill, `on-accent` text, 10 px radius, 48 px high, 16-17 px
weight 600. Secondary: surface fill with a `control` border. Tertiary: text link with arrow.
No uppercase labels, no shadows, no movement on hover; hover darkens or lightens the fill.

**Card (formerly "window").** `surface` fill, 1 px `hairline`, 14 px radius. An optional
eyebrow names the section. Cards never nest more than once; an inset area inside a card uses
`surface-2` without a border.

**Scanner (signature component).** One card that holds the `h1`, the lead and the input.
Tabs for link, message and screenshot sit above the field as a segmented control: a
`surface-2` track with 44 px buttons; the active one is a `surface` tile with `accent` text
and a 1 px lift. The input is 56 px high with a `control`
border and a filled primary button. Example links below are 44 px chips.

**Verdict (signature component).** The result card leads with the verdict: a 2 px border and
soft fill in the verdict colour, icon, verdict word in h2 size, one sentence, then the risk
score in mono with a single rounded bar (`role="meter"`). Beside it, or below on phones, "what
to do now" as numbered steps. Under the card, the reasons in plain language, each with an up or
down marker that screen readers hear as words. The technical check report follows with one
status pill per check (`OK`, flagged, not checked) instead of bracketed terminal labels; raw
data stays folded away below.

**Notice.** A card with `surface` fill, `hairline-strong` border and a soft shadow: under
the header on phones, a 320 px card in the bottom-right corner from 640 px. It never covers
the scanner input.

**Shadows.** Only floating layers (notice, menu) get a soft shadow; the active scanner tab
gets a 1 px lift. Cards and buttons have none.

**Fields.** 48 px or more high, 10 px radius, `control` border, 16 to 17 px text, focus as
an `accent` border plus a 2 px ring. Hints below a field in 15 px `ink-muted`.

**Code.** `surface-2` fill, 10 px radius, 14 px mono, horizontally scrollable with
`tabindex="0"` and a label.

## Do and don't

Do:
- Say the verdict first, in one word, then explain.
- Use the eyebrow, `h2`, lead pattern for every section.
- Keep one filled button per view.
- Test every new colour pair in both themes before using it.

Don't:
- Use pink for warnings or red for branding.
- Put text on images, gradients or textures.
- Use pixel or display fonts for interface text.
- Animate anything that carries information; respect `prefers-reduced-motion`.
- Load fonts, scripts or images from other servers.

## Responsive behaviour

- Designed for 390 px first, then 768 px and 1280 px.
- Touch targets 44 × 44 px; inline text links are exempt but get 4 px underline offset.
- No horizontal scrolling of the page at any width; only code blocks scroll inside.

## How to check a change

Run the readability measurement from the proposal (`mailharpoon-hq/vorschlaege/
2026-12-16-frontend-lesbarkeit/messung.js`) against a local production build, before and
after: font sizes, characters per line, touch targets, axe WCAG 2.2 AA, scanner position,
in light and dark, at 390 and 1440 px.

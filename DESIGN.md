---
name: BettaHub
description: Live bettas and their supplies, each listed as its own lot in a glass jar on black.
colors:
  ink: "#0b0b0c"
  shelf: "#141417"
  shelf-2: "#1c1d21"
  line: "#2b2d33"
  glass: "#dde7ea"
  mute: "#a1a9b0"
  tag: "#f5f5f0"
  tag-2: "#e7e7df"
  tag-ink: "#141414"
  tag-mute: "#55564f"
  bid: "#e0342a"
  bid-hover: "#c92a21"
  bid-text: "#ff6b5e"
  ok: "#7ad6a0"
  warn: "#f2c14e"
  bid-on-tag: "#b3261e"
  warn-on-tag: "#8a5a00"
  ok-on-tag: "#1f7a46"
typography:
  display:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "4.5rem"
    fontWeight: 800
    lineHeight: 0.88
    fontVariation: "'wdth' 62"
  headline:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 800
    lineHeight: 1
    fontVariation: "'wdth' 62"
  title:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 800
    lineHeight: 1.25
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 62"
  body:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    fontVariation: "'wdth' 100"
  label:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "0.1em"
    fontVariation: "'wdth' 62"
  wordmark:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 900
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 125"
rounded:
  tag: "3px"
  pill: "9999px"
spacing:
  gutter: "16px"
  gutter-sm: "24px"
  section: "96px"
  container: "80rem"
components:
  button-bid:
    backgroundColor: "{colors.bid}"
    textColor: "#ffffff"
    rounded: "{rounded.tag}"
    padding: "12px 20px"
  button-bid-hover:
    backgroundColor: "{colors.bid-hover}"
  button-tag:
    backgroundColor: "{colors.tag}"
    textColor: "{colors.tag-ink}"
    rounded: "{rounded.tag}"
    padding: "12px 20px"
  button-tag-hover:
    backgroundColor: "{colors.tag-2}"
  button-ghost:
    textColor: "{colors.glass}"
    rounded: "{rounded.tag}"
    padding: "10px 16px"
  button-ghost-hover:
    backgroundColor: "{colors.shelf-2}"
  lot-tag:
    backgroundColor: "{colors.tag}"
    textColor: "{colors.tag-ink}"
    rounded: "{rounded.tag}"
    padding: "16px"
  lot-tag-lg:
    backgroundColor: "{colors.tag}"
    textColor: "{colors.tag-ink}"
    rounded: "{rounded.tag}"
    padding: "20px"
  input:
    backgroundColor: "{colors.shelf}"
    textColor: "{colors.tag}"
    rounded: "{rounded.tag}"
    padding: "10px 14px"
  sample-note:
    textColor: "{colors.warn}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  status-badge:
    rounded: "{rounded.pill}"
    padding: "2px 10px"
---

# Design System: BettaHub

## Overview

**Creative North Star: "The Jar Line"**

Every fish is its own lot, photographed alone in a glass jar on black, the way Filipino breeders post auctions. The whole storefront is that photo backdrop: a near-black ground, glass drawn in pale cold highlights, and white paper lot tags hanging beneath each jar carrying the facts (lot number, name, specs, price, stock) in black condensed numerals. Supplies are lots too; they stand on the same shelf with line art in place of a fish.

The system speaks in two registers. The dark shelf is atmosphere and is almost silent: muted grey copy, hairline borders, no fills. The paper tag is information and is loud: high-contrast ink, tabular numbers, a spec table, the price set large. Colour is nearly absent except for one auction red, which belongs to the act of buying.

Motion is light, not movement. Choosing a jar switches the photographer's light to it (a slow 700ms cross-fade of a radial cone and floor pool) and the tag swaps by fading up from dim (600ms, ease-out-expo). Nothing slides across the shelf. Under reduced motion every duration collapses to near zero.

**Key Characteristics:**
- Near-black ground, never pure black; depth comes from tonal steps (ink, shelf, shelf-2), not shadows.
- Paper tags are the only light surfaces and the only elements with a real drop shadow.
- Archivo across widths: condensed caps for lot numbers, headings and prices; regular width for reading; expanded only for the wordmark.
- One red fill, reserved for buy actions.
- Sample content is always labelled with an amber pill.
- Fish and supplies are drawn as SVG inside a single jar silhouette until real photographs exist.

## Colors

A photo-studio palette: graded blacks, cold glass grey, warm paper white, and one auction red.

### Primary
- **Auction Red** (bid): the fill of every buy action: Add to cart, Go to checkout, Pay, and the product page's add button. Also the text-selection highlight and the input caret. Hover deepens to **Struck Red** (bid-hover).
- **Tally Red** (bid-text): the lighter red that stays legible as text on the dark shelf. Used for sold-out stock, field errors, cancelled status and destructive hover (Remove). Never a fill.

### Secondary
- **Lot Paper** (tag): the white of a paper lot tag. Tag surfaces, the secondary "Shop all lots" button, the cart toast, and the strongest text on the shelf (headings, names).
- **Worn Paper** (tag-2): hover state of paper buttons.
- **Tag Ink** (tag-ink): black ink printed on paper tags.
- **Pencil Grey** (tag-mute): spec keys and SKUs on the tag.

### Tertiary (status)
- **Pond Green** (ok) and **Lamp Amber** (warn): status on the dark shelf. Amber is "only a few left", pending status, and the sample-content pill.
- **Paper Red** (bid-on-tag), **Paper Amber** (warn-on-tag), **Paper Green** (ok-on-tag): the same three meanings darkened so they pass contrast on Lot Paper. Used only inside tags, the cart toast and the order summary.

### Neutral
- **Backdrop Black** (ink): page ground, html background, scrollbar track.
- **Shelf** (shelf) and **Upper Shelf** (shelf-2): input fields, table heads, hover backgrounds on the dark ground.
- **Jar Rim** (line): every border and divider; the scrollbar thumb.
- **Glass Highlight** (glass): jar strokes, body copy that needs presence (table cells), the focus ring, the light cone.
- **Smoked Glass** (mute): secondary copy, inactive nav, unlit lot numbers.

### Named Rules
**The Auction Red Rule.** The red fill (bid) is reserved for buy actions: adding a lot to the cart, checking out, paying. Navigation, account and form submits use the paper or ghost button. Red as text (bid-text) means trouble: sold out, error, cancelled.

**The Paper Inverts Rule.** Status colours on a paper tag use their on-tag variants (bid-on-tag, warn-on-tag, ok-on-tag), never the shelf variants, which fail contrast on white.

**The Sample Pill Rule.** Anything a visitor could mistake for real (listings, testimonials, promo codes, courier fees and terms) carries the amber SampleNote pill: amber text, amber 40% outline, fully rounded, 12px semibold. On paper it uses warn-on-tag.

## Typography

**Display Font:** Archivo Variable, condensed axis (wdth 62)
**Body Font:** Archivo Variable, normal axis (wdth 100)
**Wordmark:** Archivo Variable, expanded axis (wdth 125)

**Character:** One family stretched three ways. Condensed extra-bold caps read like stencilled lot numbers and auction tickets; the normal width is plain and calm for reading; the expanded black wordmark is the only wide thing on the page.

### Hierarchy
- **Display** (800, 3.75rem rising to 4.5rem at sm, line-height 0.88, uppercase, condensed): the home hero headline only. Page titles use the same treatment one step down (3rem to 3.75rem, line-height 0.92).
- **Headline** (800, 2.25rem rising to 3rem, line-height 1, uppercase, condensed): section headings on the shelf.
- **Title** (800, 1.5rem, condensed, tabular): lot numbers, prices, tail-type names, courier names, fee figures. The lit hero tag scales the price to 2.25rem and the lot number to 1.5rem; grid tags use 1.5rem price and 1.125rem lot number.
- **Body** (400, 1rem, 1.125rem for section intros; max width about 36rem to 42rem): all reading copy, in smoked glass on the shelf.
- **Label** (700, 0.875rem, condensed, uppercase, 0.1em tracking): filter legends and footer column headings. Form labels are regular width, 0.875rem semibold.

### Named Rules
**The Numerals Are Condensed Rule.** Every lot number, price and fee is set condensed extra-bold with tabular figures. Prices are never in body weight.

**The Width Ladder Rule.** Condensed for things you scan, normal for things you read, expanded for the wordmark alone.

## Layout

A centred container (max 80rem) with 16px gutters rising to 24px at sm. Shelf sections are separated by 96px of top padding; section headers sit on a flex row with the heading block left and its action (a link or a SampleNote) bottom-aligned right, 40px above content.

The hero is a full-width shelf: a short headline top-left with "Shop all lots" (paper) and "How we ship" (ghost), then a line of seven jars on a single hairline (a gradient that fades in glass at the centre). The lit jar is roughly twice the width of its neighbours (w-48 against w-28 at lg). Its tag hangs beneath, horizontally tracking the lit jar at lg and clamped inside the container; below lg the tag centres at max 24rem and the jar row scrolls horizontally with snap points.

Product grids are 1, 2, then 4 columns (sm, lg) with 24px column and 48px row gaps; each lot is a jar with its tag overlapping it by 12px. Tables and tiled lists sit inside a single 1px Jar Rim border; tiled lists use a 1px gap on a line-coloured ground to draw dividers.

Breakpoints are Tailwind defaults (640, 768, 1024, 1280). The header nav collapses to a full-width stacked list below md.

## Elevation & Depth

The shelf is flat. Depth on the dark ground comes from tonal steps (ink to shelf to shelf-2) and from light: a radial cone and floor pool behind the lit jar, a faint radial glow behind a jar on hover. Shadows exist only under paper, because paper is the one physical object hanging in front of the backdrop.

### Shadow Vocabulary
- **Tag hang** (`box-shadow: 0 10px 24px -8px rgb(0 0 0 / 0.65), 0 2px 4px rgb(0 0 0 / 0.4)`): every lot tag and the paper button.
- **Lift** (`box-shadow: 0 18px 40px -12px rgb(0 0 0 / 0.8)`): the cart toast, the one floating paper element.

### Named Rules
**The Only Paper Casts Rule.** Dark surfaces never take a shadow. If it is not paper, it gets depth from tone or light.

**The Light Not Movement Rule.** Selection and focus of a lot are shown by relighting it (opacity and brightness over 600 to 700ms, ease-out-expo `cubic-bezier(0.16, 1, 0.3, 1)`), not by sliding or scaling the layout.

## Shapes

Almost square. Buttons, tags, inputs, tables and empty states share one 3px corner (tag), the slight round of a cut paper ticket. Pills (fully rounded) are reserved for small status carriers: SampleNote, StatusBadge, and removable filter chips. Every lot tag carries a 12px punched hole centred on its top edge: an ink dot with a 2px glass rim, as if strung from the jar. The jar silhouette (rim ellipse, shoulder, rounded base, vertical glint stroke) is the one organic shape and is shared by fish and supplies alike.

## Components

### Buttons
Tactile and plain: semibold label, 3px corners, a 1px press-down on active, 45% opacity when disabled.
- **Bid (primary buy):** Auction Red fill, white text, 12px 20px padding; checkout and product-page instances grow to 14px vertical and 1.125rem text. Hover to Struck Red.
- **Paper (secondary):** Lot Paper fill, Tag Ink text, tag-hang shadow; hover to Worn Paper. The default call to action that is not a purchase (Shop all lots, Create an account).
- **Ghost:** 1px Jar Rim border, glass text, 10px 16px; hover lifts the border to glass at 50% and fills Upper Shelf.
- **Link:** semibold glass text, underline at 40% glass, full on hover.

### Chips
- **Filter chip:** pill, 1px Jar Rim border, Lot Paper text, 0.875rem, removes a filter on click; hover border to glass 50%.
- **SampleNote:** see The Sample Pill Rule.
- **StatusBadge:** pill, 1px border at 40% of its tone, icon plus label, never colour alone. Green for paid or delivered, glass for in transit, tally red for cancelled, amber for everything pending.

### Cards / Containers
- **Lot tag (signature):** Lot Paper, Tag Ink, 3px corners, tag-hang shadow, punched hole on top. Row one: condensed lot number left, SKU in small uppercase pencil grey right. Then the linked name (bold), a two-column spec table (pencil grey keys, semibold values) between 15% ink hairlines, the condensed price and stock line, and a full-width Auction Red Add to cart. Grid size pads 16px with 13px specs; the lit hero size pads 20px, sets specs in four columns and carries the paper SampleNote.
- **Error block:** tally red 50% border on a 10% red wash, warning icon, ghost retry.
- **Empty block:** dashed Jar Rim border, centred icon and paper-white title.

### Inputs / Fields
- **Style:** Shelf fill, 1px Jar Rim border, Lot Paper text, 3px corners, 10px 14px padding; semibold paper-white label above; hint below in smoked glass.
- **Focus:** border shifts to glass, plus the global 2px glass outline at 3px offset. The caret is Auction Red.
- **Error:** border and message in Tally Red; the field is marked aria-invalid.

### Navigation
Sticky 64px header on Backdrop Black at 92% with a light blur and a 70% Jar Rim bottom border. Expanded wordmark left ("Betta" in paper, "Hub" in smoked glass), then 15px semibold links: inactive smoked glass, hover paper, active paper with a 2px underline 10px below. Cart is a ghost-bordered button showing a tabular count. Below md a menu button opens a stacked list with 60% Jar Rim separators.

### The Jar Line (signature)
A row of jars on a hairline shelf, one lit. Buttons with aria-pressed and a roving tabindex; arrow keys and previous/next buttons move the light, wrapping at the ends. The lit jar's lot number turns paper white; the rest stay smoked glass. Unlit jars render the fish at 70% opacity and 60% brightness.

## Do's and Don'ts

### Do:
- **Do** keep the ground Backdrop Black (#0b0b0c) and let tone and light carry depth.
- **Do** put every fact a buyer needs (lot number, specs, price, stock) on a paper tag in Tag Ink.
- **Do** set prices, lot numbers and fees in condensed extra-bold tabular figures.
- **Do** reserve the Auction Red fill for buy actions: add to cart, checkout, pay.
- **Do** label every sample listing, testimonial, promo or fee with the amber SampleNote pill.
- **Do** show status as icon plus text, and use the on-tag colour variants on paper.
- **Do** draw supplies as lots on the same jar shelf.
- **Do** express selection with light (cross-fade of opacity and brightness), and keep it still under reduced motion.

### Don't:
- **Don't** use the red fill for navigation, login, sign-up or form submits.
- **Don't** cast shadows from dark surfaces; only paper casts.
- **Don't** show a product outside its jar and tag; every grid item is a ProductLot.
- **Don't** use the shelf status colours (warn, ok, bid-text) as text on Lot Paper.
- **Don't** round corners beyond 3px except for pills.
- **Don't** present sample content without its label.

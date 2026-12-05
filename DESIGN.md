---
name: Soundings
description: How much of a Solana token's ±2% sell depth survives if its biggest venue goes away.
colors:
  chart-ink: "#1b2a3a"
  ink-soft: "#3e4c5a"
  ink-mute: "#56636f"
  rule: "rgba(27, 42, 58, 0.14)"
  rule-strong: "rgba(27, 42, 58, 0.34)"
  land-buff: "#f2e8cf"
  buff-row: "#f8f3e6"
  shallow-water: "#d6ecf3"
  shoal-water: "#eaf5f9"
  deep-water: "#ffffff"
  hazard-magenta: "#b0127a"
typography:
  display:
    fontFamily: "Source Serif 4, Georgia, serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: 1.1
  headline:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  lead:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: 1.4
  intro:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.45
  emphasis:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.45
  small:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
  display-compact:
    fontFamily: "Source Serif 4, Georgia, serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.1
  sounding-large:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "tnum"
  sounding-compact:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "tnum"
  label:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    letterSpacing: "0.06em"
  sounding:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontWeight: 600
    fontFeature: "tnum"
  mono:
    fontFamily: "ui-monospace, SF Mono, Menlo, monospace"
    fontSize: "14px"
    fontWeight: 400
rounded:
  sm: "3px"
  md: "4px"
spacing:
  gutter: "24px"
  gutter-phone: "12px"
  sheet-x: "28px"
  sheet-top: "24px"
  panel-x: "28px"
components:
  button:
    backgroundColor: "{colors.deep-water}"
    textColor: "{colors.chart-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "32px"
  button-current:
    backgroundColor: "{colors.land-buff}"
    textColor: "{colors.chart-ink}"
    rounded: "{rounded.md}"
    height: "32px"
  button-primary:
    backgroundColor: "{colors.chart-ink}"
    textColor: "{colors.deep-water}"
    rounded: "{rounded.sm}"
    padding: "0 22px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.ink-soft}"
  button-bar:
    backgroundColor: "{colors.land-buff}"
    textColor: "{colors.chart-ink}"
    rounded: "{rounded.sm}"
    padding: "0 18px"
    height: "34px"
  toggle-segment:
    backgroundColor: "{colors.deep-water}"
    textColor: "{colors.chart-ink}"
    padding: "0 16px"
    height: "32px"
  toggle-segment-current:
    backgroundColor: "{colors.chart-ink}"
    textColor: "{colors.deep-water}"
  row-action:
    backgroundColor: "{colors.deep-water}"
    textColor: "{colors.chart-ink}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "26px"
  input-search:
    backgroundColor: "{colors.deep-water}"
    textColor: "{colors.chart-ink}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "34px"
  label-spread:
    backgroundColor: "{colors.shallow-water}"
    textColor: "{colors.chart-ink}"
    rounded: "{rounded.sm}"
    padding: "0 7px"
  label-concentrated:
    backgroundColor: "{colors.land-buff}"
    textColor: "{colors.chart-ink}"
    rounded: "{rounded.sm}"
    padding: "0 7px"
  label-single-venue:
    backgroundColor: "{colors.deep-water}"
    textColor: "{colors.hazard-magenta}"
    rounded: "{rounded.sm}"
    padding: "0 7px"
  cartouche:
    textColor: "{colors.chart-ink}"
    typography: "{typography.display}"
    padding: "6px 18px 7px"
  sheet:
    backgroundColor: "{colors.deep-water}"
    padding: "24px 28px 32px"
  nav-bar:
    backgroundColor: "{colors.chart-ink}"
    textColor: "{colors.deep-water}"
    padding: "10px 24px"
    height: "56px"
---

# Design System: Soundings

## Overview

**Creative North Star: "Soundings"**

Liquidity is read as water depth on a nautical chart. Each venue is a sounding, a knocked-out venue becomes exposed land, and a sale is set on a slider whose track is water up to the depth and land past it. The page is a working chart: a white sheet of deep water laid on buff land, framed by a chart-ink bar, with every depth figure printed italic the way a chart prints its soundings.

Density is that of a reference chart, not a dashboard. Figures sit in ruled tables, a facts panel and a single proportional strip; there are no KPI cards, no shadows and no decorative imagery. Colour carries meaning by material (water, land, ink, hazard) and never by decoration, so a reader can tell what a tint means anywhere in the product.

The world refuses the category default of KPI cards over a bar chart. The answer is stated in one sentence, shown once as land on the strip, and then made auditable figure by figure.

**Key Characteristics:**
- White working sheet on buff land, under a chart-ink bar.
- Water tints for venues, buff for knocked-out venues, magenta only for hazards.
- Every depth figure italic semibold tabular.
- Serif only inside the double-ruled cartouche.
- Hairline rules and 1.5px ink rules instead of shadows or card fills.
- One motion moment: the strip re-flows when venues are knocked out.

## Colors

A chart palette: one dark ink, two land tones, three water tones, and one hazard magenta.

### Primary
- **Chart Ink** (chart-ink): The top bar, strip and table rules, toggle current state, primary buttons, focus outlines, keel lines and all body text. It is the structure of the chart.

### Tertiary
- **Hazard Magenta** (hazard-magenta): Hazards only. Knocked-out cells' outlines, the hazard mark, the "single venue" label, a sale that runs aground, flags, a cross-check ratio more than 25% apart, a holding larger than the depth left, and the "knocked out" tally. Never a link colour, never a brand accent, never a hover.

### Neutral
- **Land Buff** (land-buff): The page margins, the facts panel ground, the knocked-out strip cell, the current button state, and the bar's search button. Land is what is not water.
- **Pale Buff** (buff-row): Rows of knocked-out venues and flagged holdings, and the home page depth bands box.
- **Shallow Water** (shallow-water): Exchange cells and share bars, the "spread" label, the selected totals row, and text selection.
- **Shoal Water** (shoal-water): Solana pool cells under the soundings dot pattern, toggle hover, and the method page's worked-example box.
- **Deep Water** (deep-water): The working sheet, inputs, buttons, and the ground under any hazard box.
- **Ink Soft** (ink-soft) and **Ink Mute** (ink-mute): Secondary text, notes, legends, table headers and placeholders. Ink Mute is the floor for text on buff or white.
- **Rule** (rule) and **Strong Rule** (rule-strong): Row hairlines, and borders on sheets, chips, row actions and cell dividers.

### Named Rules
**The Hazard Only Rule.** Magenta marks danger and nothing else: a venue knocked out, a sale aground, a figure that disagrees with itself. If an element is not a hazard, it is not magenta.

**The Material Rule.** A tint means a material. Water tints mean depth that is there; buff means land, either margin or a venue that is gone. Do not use a water or buff tint for decoration or grouping that does not mean water or land.

## Typography

**Display Font:** Source Serif 4, 600 only (with Georgia)
**Body Font:** Source Sans 3, variable 200-900 with italic (with system-ui)
**Label/Mono Font:** ui-monospace, for wallet addresses and code

**Character:** A plain humanist sans for the working chart and a single serif title in the cartouche, as a chart's title block is lettered apart from its soundings. Both are self-hosted in `public/fonts`.

### Hierarchy
- **Display** (serif, 30px, 1.1; 24px on phones): Only in the cartouche, the page's title block (token name, "Wallet", "Method", "Results for ...", the product name on home).
- **Headline** (600, 32px, 1.2, -0.01em; 34px on home, 24px on phones): The one-sentence answer on the token page and the home lead. The counted figure inside it is a 46px sounding (34px on phones).
- **Title** (600, 22px, 1.25): Section headings in the sheet; 17px for subsections.
- **Body** (400, 15px, 1.5, tabular figures): Everything else. Notes run to 75ch at 14px; the home intro to 62ch at 17px.
- **Lead** (400, 18px; 16px on phones): The top-venue line under the answer (its soundings 22px), the "left" sentence under the strip, the brand in the top bar, the exit plan's sentence. The quoted line under it is 15px ink soft.
- **Emphasis** (16px): Loading and error states, disclosure summaries, the big home search input.
- **Small** (13px): Captions, controls, the strip key, the strip hint, table captions.
- **Label** (600, 12px, 0.06em, uppercase): Table column headers and facts panel section headings (12px, 0.08em) only.
- **Sounding** (italic 600, tabular, size set by context): Every depth figure. The "left" figure under the strip is 28px (20px on phones), the strip cell shares 22px (17px on phones), the counted total in the panel 28px, exit plan shares 18px, the lost figure 18px.

### Named Rules
**The Sounding Rule.** Every depth figure, and every share or multiple of depth, is set italic semibold tabular, as a chart prints soundings. Figures that are not depth (position value, 24h volume, spread, counts) stay roman. Units inside a sounding (the % sign on the strip) are roman. One exception: the venue table's Quoted column and the panel's quoted row stay roman, so the counted figure beside them is the one that reads as a sounding.

**The Cartouche Rule.** The serif appears only inside the double-ruled cartouche. Headlines, sections and figures are sans.

## Layout

A sheet on land. The page ground is buff; the white sheet sits 20px below the ink bar with a 24px gutter on its left. On the token page the sheet and a 360px buff facts panel share a two-column grid (sheet flexible, panel fixed); the panel is sticky and has no border, since it is land, not paper. Home uses two columns (1fr and 1.1fr, 56px column gap); the method page uses a 72ch text column beside a sticky worked example.

Spacing: 24px gutter (12px on phones), sheet padding 24px 28px 32px, sections open with 36px above a title, control rows use 8px gaps. Tables use 7px 8px cells and 32px header rows.

Responsive: at 1040px every grid collapses to one column, the panel and method example stop being sticky, and the sheet takes 12px side margins. At 640px the gutter drops to 12px, the bar search fills the width, the strip shortens from 84px to 64px, the tally stacks into a wrapped row, and wide tables stack.

**The Stacked Table Rule.** Below 640px, wide tables do not scroll sideways. Each row wraps into lines, the header row hides, and every figure carries its own label (a muted 12px roman prefix from `data-label`). The venue name takes the first line; flags take a full line at the end.

**The Land Line Rule.** Everything under the depth strip aligns to the knocked-out share. The figure sets one custom property, `--land` (the knocked-out percentage), and the bracket and the "left" figure start at `left: var(--land)`. Anything new drawn under the strip uses the same property rather than measuring.

## Elevation & Depth

Flat. There are no drop shadows anywhere. Depth is conveyed by material and rule weight: buff land under a white sheet with a 1px strong-rule border, hairline row rules (rule), and 1.5px chart-ink rules above totals, table heads, the facts list and each collapsible section. The only box-shadows in the system are inset outlines on strip cells (2px magenta on a knocked-out cell, 2px ink on hover), which are outlines, not elevation.

**The Flat Chart Rule.** Nothing floats. Separate with rules and materials, never with shadows or raised cards.

## Shapes

Square and ruled. Corners are 3px on inputs, labels, chips and row actions and 4px on buttons and the toggle; sheets, panels, strip cells and boxes are square. The cartouche is a 3px double ink border. Share bars and swatches are small square-cornered rectangles with a 1px ink border. Solana pools carry a 7px dot grid (the soundings pattern) over shoal water.

## Components

### Buttons
- **Shape:** gently squared (4px), 32px high, 1px strong-rule border on white, 600 13px.
- **Primary:** chart ink with white text (home search 44px, the wallet page primary button 36px); hover goes to ink soft.
- **Hover / Focus:** border goes to chart ink. Focus is a 2px chart-ink outline at 2px offset everywhere; on the ink bar the outline is buff.
- **Current:** a preset that is on fills buff with an ink border and shows the hazard mark, since it knocks venues out.
- **First preset:** "Largest venue: {name}" carries an ink border at rest, as the one-click way into the knock-out.
- **Sale slider:** a 12px track with an ink border, shallow water up to the depth within 2% and buff land past it, and a 14×28px ink thumb. $1 to $10M, log scale. Marks sit above ("Your holding") and below ("Depth within 2%") with an 8px tick; each is a button that sets the sale, ink and 600 when it is the sale. The typed figure is 20px 600 in a bordered field.
- **Link button** (`.linkish`): a button set as an underlined 600 13px ink link, for actions that open or fold text (chart help, table folds, Clear).
- **Row action:** 26px, 3px corners, 12px 600 text; in a knocked-out row its border and text go magenta.

### Toggle (Counted | Quoted, sort order)
- One 1px ink-bordered segment group, 4px corners, 32px segments with 1px ink dividers. Current segment is filled chart ink with white text; hover is shoal water.

### Chips and Labels
- **Dependence label:** 13px 600, 20px line, 3px corners. Spread is shallow water, concentrated is buff with a muted ink border, single venue is white with a magenta border and magenta text.
- **Chip:** 12px, 1px strong-rule border, 3px corners, no fill. An idle exchange's chip has a dashed ink-mute border and its days of trading are ink soft: idle is left out, not a hazard.

### Cards / Containers
- **Sheet:** white, square, 1px strong-rule border, 24px 28px 32px padding. The only paper surface.
- **Facts panel:** no fill and no border; it is the buff land beside the sheet. Its totals are the quoted-to-counted ladder: quoted, each step taken off, then Counted on shallow water at 28px, with its parts (measured pools, estimated pools, active exchanges) in 13px under it. Below 1040px the panel drops to the foot of the page, so the ladder repeats in the sheet after the exit plan.
- **Hazard box:** white with a 1px magenta border, a magenta heading with the hazard mark.
- **Worked example and examples box:** shoal water and pale buff grounds with a strong-rule border.

### Inputs / Fields
- **Bar search:** borderless white, 34px, 3px corners, beside a buff button.
- **Big search and wallet input:** 1px chart-ink border, 44px and 36px. Wallet addresses are set in mono; the placeholder stays sans.

### Navigation
- Chart-ink bar, 56px minimum, white brand at 700 18px, links at 600 in 78% white, white on hover. The current page is white with a 2px buff underline at 6px offset. On phones the search wraps to a full-width row.

### Tables
- 14px, collapsed, 12px uppercase muted headers over a 1.5px ink rule, hairline row rules, numbers right-aligned. Depth cells are soundings at 15px. A knocked-out row is pale buff, its name struck through with a 2px magenta line, its share bar buff with a magenta border. The row action comes first in each row.
- The venue table shows venues of 0.5% or more of the view's total; smaller venues and idle exchanges fold into a row each ("Show N venues under 0.5%"), with their total beside the link.
- The sale panel's table has a row for each route out and four columns (route, depth, sale ÷ depth, days at 10%); the route's sub-line and its 24h trading are `title` text. The row for knocked-out venues is pale buff with the hazard mark. A sale larger than a route's depth shows the multiple in magenta with the hazard mark.
- **Sale quote** (exit plan): one 16px line under the sentence, the returned figure bold; more than 25% under the reference price, or no route, is magenta with the hazard mark. Its source note is 13px ink-soft.
- **Sell now** (wallet): the Jupiter quote and its difference from value are roman, as values. A difference more than 25% under, and "no route at this size", are magenta with the hazard mark.
- **Depth bands** (home): one row per band of counted depth, a 14px ink-bordered water bar scaled to the largest band, the count in 600, and up to three linked symbols under it in 13px ink soft.

### Token page first screen
- Under the title: two panels side by side when the sheet is 860px or wider (a container query on `.cockpit-wrap`), 5fr and 6fr, split by a 1px strong rule with 36px of padding each side and no boxes. Each opens with a kicker (12px 700 uppercase ink-soft, 0.08em).
- **The token** (left): the answer as a 28px lead with a 56px sounding, the top-venue line with its label, and counted depth as a share of market cap. "2%" is an `abbr` with a dotted underline whose title says why 2%.
- **Your sale** (right): the sale field and slider, a one-line verdict ("Fits within 2% of the price" in 600, or the magenta "Does not fit"), the Jupiter line, the routes table and one 13px note.
- Narrower, the panels stack with a rule between them; "Your sale" comes first when the reader arrived from a wallet (`?held=`).
- Below the panels: the view toggle and knock-out presets, the depth strip, then the venue table, depth history, pool checks and markets left out, each a closed disclosure.

### Cartouche
- The page title block: Display serif inside a 3px double chart-ink border, 6px 18px 7px padding, with a 13px muted sans `small` (symbol or count) on the same baseline.

### Depth Strip (signature)
- An 84px ink-bordered strip of proportional cells, one per venue, grown by share (`flex-grow`). Exchanges are shallow water; Solana pools are shoal water under the soundings dot grid. A knocked-out venue becomes land: buff with an inset 2px magenta outline and magenta text, and the first water cell after land gets a 1px ink shore line. Cells show the venue name (12px 600) and share as a 22px sounding when they are wide enough.
- Each venue cell is a link that knocks the venue out or restores it; hover and focus draw a 2px inset ink outline. Grouped cells ("N more") are not links.
- The caption names the view and venue count, with a "How to read this chart" link button that opens the four explainer steps, in the token's own numbers, under the caption. Home keeps the same steps behind a plain disclosure.
- Under it: with nothing knocked out, a 13px hint to click a venue. Otherwise a bracket and the "left" sentence (18px, its figure a 28px sounding) starting at `--land`, and the "knocked out" tally in magenta on the left. The sale is not drawn under the strip: the sale panel's slider carries it.
- A 40px mini strip (no tally) is used in the leaderboard rows.
- **Motion:** this is the one motion moment. Cell `flex-grow` and the bracket and label `left` transition over 0.6s on an exponential ease-out (`cubic-bezier(0.16, 1, 0.3, 1)`); cell colour over 0.3s. All transitions are off under `prefers-reduced-motion`.

### Hazard Mark
- A 14px rock-awash symbol in SVG: a dashed circle with a cross, drawn in magenta. Used only for hazards: knocked-out venues and active presets, sales that run aground, flags, flagged holdings and the hazard box heading.

## Do's and Don'ts

### Do:
- **Do** set every depth figure, share of depth and multiple of depth italic semibold tabular (The Sounding Rule).
- **Do** keep magenta for hazards and pair it with the hazard mark or a text label, so it never relies on colour alone.
- **Do** align anything drawn under the depth strip to `--land`.
- **Do** stack wide tables below 640px with a label on every figure.
- **Do** separate with rules (hairline rows, 1.5px ink above totals and heads) rather than fills or shadows.
- **Do** keep the facts panel on buff with no border; only the sheet is paper.
- **Do** turn off every transition under reduced motion.

### Don't:
- **Don't** use magenta for links, brand, hover or emphasis.
- **Don't** set the serif outside the cartouche.
- **Don't** set non-depth figures (position value, 24h volume, spread, counts) italic.
- **Don't** add drop shadows or raised cards.
- **Don't** use a water or buff tint where it does not mean water or land.
- **Don't** add motion beyond the strip's re-flow.
- **Don't** replace the strip and tables with KPI cards over a bar chart.

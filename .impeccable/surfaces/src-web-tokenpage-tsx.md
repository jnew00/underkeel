---
version: 1
slug: "src-web-tokenpage-tsx"
primary_target: "src/web/TokenPage.tsx"
related_targets: ["src/web/App.tsx","src/web/Home.tsx","src/web/WalletPage.tsx","src/web/MethodPage.tsx","src/web/SearchPage.tsx","src/web/styles.css"]
---

# Token page (and the app shell it sets)

Scope: the token page, plus the shell, type and palette it sets for Home, Search, Wallet and Method. Mode: Operate.

Audience and job: hackathon judges and demo viewers first. In one look they need to see what is lost if a token's top venue goes, then be able to audit each figure and test it with knock-outs. Constraints: every figure comes from the live API; "Data by Coingecko API" is visible wherever data appears; URL holds view and knock-outs; works on a phone.

Memorable moment: the depth strip. Knocking out a venue turns its water into exposed land, and each sale's draft line shows whether the exit clears or runs aground.

## Direction contract

THESIS: Liquidity read as water depth on a nautical chart. Each venue is a sounding, a knock-out exposes land, and a sale's draft shows whether an exit clears or runs aground. It refuses the category default of KPI cards over a bar chart.

OWN-WORLD: Chart-ink #1B2A3A top bar and rules. Land buff #F2E8CF owns the margins and side panel. Deep-water white working sheet. Shallow tints #D6ECF3 and #EAF5F9 for water bands. Magenta #B0127A only for hazards. Source Sans 3 for UI; Source Serif 4 only in the double-ruled token cartouche. Every depth figure is italic semibold tabular, like a sounding.

STORY: Read the one-sentence answer, see it as land on the strip, audit each figure in the table and facts panel, then knock out venues or flip Trusted/Reported to test it.

FIRST VIEWPORT: Ink bar (brand, Wallet, Method, search). Left white sheet: cartouche, 32px headline, sub-line, score, then controls (Trusted|Reported toggle, knock-out presets, Reset), the full-width depth strip with sale drafts beneath, and the venue table. Right 360px buff panel: reported, trusted, gap, split, data time, magenta flag, attribution. Primary action: "Largest venue".

FORM: Soundings (nautical chart), position 1 of my list (IMPECCABLE'S PICK), seed:0381d12d806dab94

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

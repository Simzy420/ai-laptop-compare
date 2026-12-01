# AI Computer Compare

A single-page app that compares **laptops and mini PCs** for AI agents, local models (including Hermes plus Cursor), and AI video work. Windows machines (including NVIDIA discrete GPUs) and Macs (Apple Silicon unified memory) are scored against the same requirement tiers.

**Live:** https://simzy420.github.io/ai-laptop-compare/

The data is Casey’s Nov 26–28, 2026 shortlist from My Shopper Bot (America/Boise): every complete machine from four research rounds, plus the full Nov 28 laptop list. Each seller listing is kept as its own row, with its own price and link. Prices are marked **live**, **catalog**, or **earlier**, with the date they were seen and a price-confidence note (verified link, search snippet only, out of stock, page 404, unverified, and so on). Nothing was purchased or added to a cart.

## Featured official HP listing

On load, a **Featured** card (`#featured`) sits at the very top of the page with the official HP.com listing for the HP 17-cp3077nr (the current US touchscreen Ryzen 5 7530U SKU in the 17-cp3000 series). It has official HP photos, the live HP.com price and date, a stats chart, the AI score, and a short price comparison against the Amazon third-party 17z-cp3000 listing. That official machine is also included in the Top Laptops side-by-side chart and table.

## Top Laptops

The **Top Laptops** tab (`#top5`) starts with a curated set of five buyable laptops for Hermes, local models, and light LoRA work on a budget, and can also show extra machines Casey adds, labeled **Casey's pick**. Mini PCs are not included in this tab unless Casey adds one here. Each card has a one-line reason, the recorded price and seller link, a swipeable photo gallery (images saved under `assets/top5/`), and a normalized stats chart. A grouped bar chart and a table compare the whole set side by side. The picks themselves live in `top5.json`.

## What’s on the page

- A featured official HP.com card at the very top of the page (`#featured`)
- A Top Laptops tab (`#top5`) with photos, per-laptop charts, Casey's picks, and a side-by-side comparison
- Form-factor filter: All / Laptops / Mini PCs
- Research shortlist picks (marked in the JSON, not computed): ACEMAGIC AM08 Pro, GMKtec G10, GMKtec M6 Ultra, and the Acer Nitro V 15 Best Buy refurbished unit
- Computed “Highest AI scores in this view” (excludes barebones, do-not-buy listings, and machines with no installed RAM)
- AI requirement tiers (Min / Rec / Ideal)
- Swipe showcase (arrows, dots, keys, and touch)
- Charts (price, VRAM, RAM, storage, NPU TOPS, radar, score vs price)
- Sortable comparison table with flags, price type, and confidence notes
- Detail drill-down with full specs, charts, pros/cons, and buy links

Mini PCs have no built-in display or battery — those fields show **n/a**, not a guessed number. Listings that only have a price range (no single price) are omitted from the price and value charts.

## How to add a machine

1. Open `laptops.json`. It is a **JSON array** (not a wrapped object). You can also edit `build_laptops.py` and re-run it if you are extending this shortlist in bulk.
2. Copy an existing object and give it a new unique `id`.
3. Fill in every field from the schema in `app.js`. If you cannot confirm a spec, set it to the string `"unknown"` — do not guess.
4. Set `formFactor` to `"laptop"` or `"mini-pc"`.
5. Put the front-view photo first in `images`. Official manufacturer URLs only if they actually load; otherwise use `"images": []` and the UI will show a styled placeholder.
6. Record the price you actually saw: `price` (or `priceMin` / `priceMax` for a range), `priceStatus` (`live` | `catalog` | `earlier`), `priceDate`, `priceDateLabel`, `priceConfidence`, and `priceConfidenceNote`.
7. Set flags when they apply: `doNotBuy`, `barebone`, `refurbished`, `soldOut`, `preorder`, `mislabeled`. Mark research recommendations with `"topPick": true` and a `topPickLabel`.
8. Refresh the page. Scores, ranks, color coding, charts, filters, recommendations, swipe cards, and detail views all recompute from the JSON.

Preview locally (needed because the app fetches `laptops.json`):

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080/

## JSON schema

See the comment at the top of `app.js` for the full field list. Important rules:

- Unconfirmed values must be the string `"unknown"`, never a guessed number.
- `gpu.type` is `"discrete"`, `"integrated"`, or `"unified"`. Only `"unified"` (Apple Silicon) treats memory as both VRAM and RAM. An Intel Mac must **not** use `"unified"`. Windows iGPU boxes must **not** treat system RAM as VRAM.
- `gpuAiTops` (NVIDIA advertised GPU AI TOPS) is shown in the table and does **not** drive the NPU score or the overall AI score.
- Mini PCs should leave display and battery as `"unknown"` or a note that they are not applicable; the UI renders those fields as n/a.
- `buyUrl` may be `""` when no link was recorded.

## How scoring works

Overall **AI score / 100** is a weighted blend against the Minimum / Recommended / Ideal tiers:

- GPU VRAM (or Apple Silicon unified memory): 35%
- System RAM (or Apple Silicon unified memory): 25%
- CPU cores: 20%
- Storage: 10%
- NPU TOPS: 10%

Unknown metrics are dropped and the remaining weights are renormalized, so a missing NPU number does not invent a score or drag one down. A confirmed `0` (no NPU) does count as zero for that slice. An overall AI score is only published when at least three of the five metrics are known, so a single confirmed field (for example 128GB RAM on a preorder with everything else unknown) cannot become a 100 overall. Battery life and weight are used on the **radar** (balance + portability) but not in the AI score. Mini PCs are not given a battery radar score.

Color coding: **green** = meets recommended or better, **yellow** = meets minimum but not recommended, **red** = below minimum, **gray** = unknown, **n/a** = display/battery on a mini PC.

Computed recommendations in the current filter:

- **Highest AI score** — best overall score among scored candidates
- **Best budget** — best score-per-dollar (or the next-best value if that is already the top score)
- **Best Mac** — highest-scoring machine with Apple Silicon unified memory
- **Best laptop score** — highest-scoring `formFactor: "laptop"`, shown when it is not already the overall top score

Research **top picks** are separate from these computed cards.

NVIDIA advertised GPU AI TOPS (often hundreds or thousands) are listed separately so they do not drown out NPU TOPS or VRAM in the overall score.

## Hosting

The site is a static GitHub Pages project from the `main` branch root of [Simzy420/ai-laptop-compare](https://github.com/Simzy420/ai-laptop-compare).

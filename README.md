# AI Laptop Compare

A single-page app that compares laptops for AI agents, local models, and AI video work. Windows (NVIDIA) and Mac (Apple Silicon) are scored with the same requirement tiers.

**Live:** https://simzy420.github.io/ai-laptop-compare/

## What’s here now

The first five machines are **example data** so the app is usable before the real shopping list arrives. Example prices are labeled as such and are not live listings. Replace or extend `laptops.json` when the real list is ready — you should not need to edit the HTML, CSS, or scoring code.

## How to add a laptop

1. Open `laptops.json`. It is a **JSON array** (not a wrapped object).
2. Copy an existing object and give it a new unique `id`.
3. Fill in every field from the schema below. If you cannot confirm a spec, set it to the string `"unknown"` — do not guess.
4. Put the front-view photo first in `images`. Official manufacturer URLs only if they actually load; otherwise use `"images": []` and the UI will show a styled placeholder.
5. Set `"example": false` for real list entries. Leave `"example": true` only for placeholders.
6. Use the price you were given. If it is on sale, set `"onSale": true` and `"salePrice"` to that number.
7. Refresh the page. Scores, ranks, color coding, charts, recommendations, swipe cards, and detail views all recompute from the JSON.

Preview locally (needed because the app fetches `laptops.json`):

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080/

## JSON schema

Each array item:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Unique slug |
| `example` | boolean | Shows the “example laptops” banner if any item is true |
| `name`, `shortName`, `brand` | string | |
| `platform` | `"windows"` or `"mac"` | Macs use unified memory for both the VRAM and RAM scores, labeled as shared |
| `buyUrl` | string | Product / buy link |
| `price` | number | The given price |
| `currency` | string | Usually `"USD"` |
| `onSale` | boolean | |
| `salePrice` | number or `"unknown"` | Used as the effective price when `onSale` is true |
| `priceNote` | string | Label example prices here |
| `cpu` | object | `model`, `cores`, `threads`, `performanceCores`, `efficiencyCores`, `baseClockGHz`, `boostClockGHz`, `notes` |
| `gpu` | object | `model`, `type` (`discrete` or `unified`), `vramGB`, `vramType`, `gpuCores`, `unifiedMemoryGB`, `memoryBandwidthGBps`, `tgpWatts`, `gpuAiTops`, `notes`. On Macs, put capacity in `unifiedMemoryGB` and leave `vramGB` as `"unknown"`. `gpuAiTops` is NVIDIA (or similar) advertised GPU AI TOPS — it is shown in the table but does **not** drive the NPU score. |
| `ram` | object | `amountGB`, `type`, `upgradeable`, `maxGB`, `notes` |
| `storage` | object | `sizeGB`, `type`, `upgradeable`, `notes` |
| `npu` | object | `model`, `tops`, `notes` — CPU/NPU TOPS only |
| `display` | object | `sizeInches`, `resolution`, `refreshHz`, `colorAccuracy`, `panel`, `notes` |
| `battery` | object | `sizeWh`, `ratedLife`, `ratedLifeHours`, `notes` |
| `weightLbs`, `weightKg` | number or `"unknown"` | |
| `ports` | object | `thunderboltUsb4`, `hdmi`, `sdCard`, `other`, `wifi` |
| `cooling` | string | Official notes plus review thermals, or `"unknown"` |
| `inBox` | object | `charger`, `cables`, `accessories` |
| `preinstalled` | object | `os`, `apps` (array of strings) |
| `images` | array | `{ url, alt, angle }` — front view first |
| `headline`, `perfectFor` | string | Sales-pitch copy for the swipe card |
| `bestQualities`, `pros`, `cons`, `sources` | string arrays | |

There is also a schema comment at the top of `app.js`.

## How scoring works

Overall **AI score / 100** is a weighted blend, compared against the same Minimum / Recommended / Ideal tiers shown at the top of the page:

- GPU VRAM (or Mac unified memory): 35%
- System RAM (or Mac unified memory): 25%
- CPU cores: 20%
- Storage: 10%
- NPU TOPS: 10%

Unknown metrics are dropped and the remaining weights are renormalized, so a missing NPU number does not invent a score or drag one down. Battery life and weight are used on the **radar** (balance + portability) but not in the AI score.

Color coding: **green** = meets recommended or better, **yellow** = meets minimum but not recommended, **red** = below minimum, **gray** = unknown.

Recommendations: **#1 pick** is the highest AI score; **best budget** is the best score-per-dollar (or the next-best value if that is already #1); **best Mac** is the highest-scoring `platform: "mac"` laptop.

NVIDIA advertised GPU AI TOPS (often hundreds or thousands) are listed separately so they do not drown out NPU TOPS or VRAM in the overall score.

## Design & usage

Chart.js is loaded from jsDelivr. The swipe showcase supports touch swipes, on-screen arrows, and keyboard left/right. Tap a card, a recommendation, or a table row for the full drill-down.

/**
 * AI Computer Compare
 *
 * laptops.json is a JSON array of laptop objects. Adding a laptop later should
 * only require a new object in that file — scores, ranks, color coding, charts,
 * recommendations, the swipe showcase, and detail views are all computed here.
 *
 * JSON schema (each item):
 *   id                string, unique slug
 *   name, shortName, brand, seller
 *   formFactor        "laptop" | "mini-pc"
 *   platform          "windows" | "mac"
 *   condition         "new" | "refurbished" | "restored" | "barebone" | "unknown"
 *   flags             { doNotBuy, barebone, refurbished, soldOut, preorder, mislabeled }
 *   topPick           boolean; topPickLabel string
 *   buyUrl            string URL or ""
 *   price             number | "unknown"
 *   priceMin, priceMax  numbers when only a range was recorded
 *   currency          "USD"
 *   wasPrice          number | "unknown"  (prior list price, if recorded)
 *   onSale            boolean
 *   salePrice         number | "unknown"
 *   priceStatus       "live" | "catalog" | "earlier"
 *   priceDate         "YYYY-MM-DD"; priceDateLabel e.g. "Nov 28, 2026"
 *   priceConfidence   "verified-link" | "search-snippet" | "out-of-stock" | "page-404" | "unverified" | "catalog" | "live" | "url-not-reopened"
 *   priceConfidenceNote, priceNote, researchNotes, hermesFit, rounds[]
 *   cpu               { model, cores, threads, performanceCores, efficiencyCores,
 *                       baseClockGHz, boostClockGHz, notes }
 *   gpu               { model, type: "discrete"|"unified", vramGB, vramType, gpuCores,
 *                       unifiedMemoryGB, memoryBandwidthGBps, tgpWatts, gpuAiTops, notes }
 *                       For Macs, put capacity in unifiedMemoryGB. Leave vramGB as "unknown".
 *   ram               { amountGB, type, upgradeable: boolean, maxGB, notes }
 *   storage           { sizeGB, type, upgradeable: boolean, notes }
 *   npu               { model, tops, notes }   // CPU/NPU TOPS, not NVIDIA GPU AI TOPS
 *   display           { sizeInches, resolution, refreshHz, colorAccuracy, panel, notes }
 *   battery           { sizeWh, ratedLife, ratedLifeHours, notes }
 *   weightLbs, weightKg
 *   ports             { thunderboltUsb4, hdmi, sdCard, other, wifi }
 *   cooling           string
 *   inBox             { charger, cables, accessories }
 *   preinstalled      { os, apps: string[] }
 *   images            [{ url, alt, angle }]  // front view first; empty array is fine
 *   headline, bestQualities[], perfectFor, pros[], cons[], sources[]
 *
 * Any unconfirmed field MUST be the string "unknown" (not a guessed number).
 * Booleans stay booleans. Missing / "unknown" values render gray and are
 * excluded from that laptop’s score (weights are renormalized).
 */
(function () {
  "use strict";

  const DATA_URL = "./laptops.json";

  const TIERS = {
    gpuMemoryGB: {
      key: "gpuMemoryGB",
      label: "GPU VRAM / Mac unified memory",
      unit: "GB",
      min: 8,
      rec: 16,
      ideal: 24,
      notes: {
        min: "Small local models (about 7B quantized) and light AI tools; 1080p AI-assisted editing.",
        rec: "13B–32B local models and comfortable 4K AI-assisted video editing.",
        ideal: "70B-class quantized models, multi-agent stacks, and heavy 4K AI video generation.",
      },
    },
    ramGB: {
      key: "ramGB",
      label: "System RAM",
      unit: "GB",
      min: 16,
      rec: 32,
      ideal: 64,
      notes: {
        min: "Enough for the OS, a small local model, and a few AI tools at once.",
        rec: "Comfortable headroom for agents, a mid-size model, and a 4K timeline.",
        ideal: "Heavy multitasking: large models, multiple agents, and 4K/8K AI video projects.",
      },
    },
    storageGB: {
      key: "storageGB",
      label: "Storage",
      unit: "GB",
      min: 512,
      rec: 1024,
      ideal: 2048,
      notes: {
        min: "A couple of small models plus everyday files — fills up fast with video.",
        rec: "Room for several model weights and 4K projects without constant pruning.",
        ideal: "Large model libraries and long-form 4K/8K AI video without jumping to an external drive.",
      },
    },
    cpuCores: {
      key: "cpuCores",
      label: "CPU",
      unit: "cores",
      min: 8,
      rec: 12,
      ideal: 16,
      notes: {
        min: "Fine for AI agents and light on-device inference alongside everyday work.",
        rec: "Smoother local inference, transcodes, and 4K timelines.",
        ideal: "Flagship core counts for heavy parallel agents, exports, and local generation.",
      },
    },
    npuTops: {
      key: "npuTops",
      label: "NPU TOPS",
      unit: "TOPS",
      min: 10,
      rec: 40,
      ideal: 50,
      notes: {
        min: "Basic on-device features (effects, noise reduction, simple assistants).",
        rec: "Copilot+ / 40 TOPS-class on-device AI without waking the big GPU for every task.",
        ideal: "50+ TOPS for heavier always-on, on-device AI while the GPU stays free for models and video.",
      },
    },
  };

  const SCORE_WEIGHTS = {
    gpuMemoryGB: 0.35,
    ramGB: 0.25,
    cpuCores: 0.2,
    storageGB: 0.1,
    npuTops: 0.1,
  };

  const PALETTE = ["#3df0ff", "#b56bff", "#7dff6b", "#ff8a3d", "#ff4d9a", "#ffd84d", "#4d7dff"];

  const CHARTS = {};
  let allLaptops = [];
  let laptops = [];
  let formFilter = "all";
  let sortState = { key: "rank", dir: "asc" };
  let showcaseIndex = 0;
  let swipePointer = null;

  function isUnknown(v) {
    return v === undefined || v === null || v === "" || v === "unknown";
  }

  function num(v) {
    if (isUnknown(v)) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isUnified(laptop) {
    return laptop.gpu && laptop.gpu.type === "unified";
  }

  function isMiniPc(laptop) {
    return laptop.formFactor === "mini-pc";
  }

  function gpuMemoryGB(laptop) {
    if (isUnified(laptop)) return num(laptop.gpu && laptop.gpu.unifiedMemoryGB);
    return num(laptop.gpu && laptop.gpu.vramGB);
  }

  function ramGB(laptop) {
    if (isUnified(laptop)) {
      return num(laptop.gpu && laptop.gpu.unifiedMemoryGB) ?? num(laptop.ram && laptop.ram.amountGB);
    }
    return num(laptop.ram && laptop.ram.amountGB);
  }

  function flagsOf(l) {
    return l.flags || {};
  }

  function isScoredCandidate(l) {
    const f = flagsOf(l);
    if (f.doNotBuy || f.barebone) return false;
    const ram = ramGB(l);
    if (ram == null || ram <= 0) return false;
    return l._aiScore != null;
  }

  function priceHtml(laptop) {
    const cur = laptop.currency;
    let main;
    if (laptop._price == null && !isUnknown(laptop.priceMin) && !isUnknown(laptop.priceMax)) {
      main = formatMoney(num(laptop.priceMin), cur) + " – " + formatMoney(num(laptop.priceMax), cur);
    } else {
      main = formatMoney(laptop._price, cur);
    }
    const st = laptop.priceStatus || "";
    const stLabel = st === "live" ? "Live" : st === "catalog" ? "Catalog" : st === "earlier" ? "Earlier" : st;
    const date = laptop.priceDateLabel || laptop.priceDate || "";
    const was = isUnknown(laptop.wasPrice) ? "" : " · was " + formatMoney(num(laptop.wasPrice), cur);
    const conf = laptop.priceConfidenceNote || "";
    const confClass = laptop.priceConfidence || "";
    return { main, meta: `<span class="price-meta"><span class="${escapeHtml(st)} ${escapeHtml(confClass)}">${escapeHtml(stLabel)}</span>${date ? " · " + escapeHtml(date) : ""}${was}${conf ? "<br>" + escapeHtml(conf) : ""}${laptop.priceNote ? "<br>" + escapeHtml(laptop.priceNote) : ""}</span>` };
  }

  function buyButton(laptop, label) {
    if (!laptop.buyUrl) return `<span class="muted">No listing link</span>`;
    return `<a class="btn btn-primary buy-link" href="${escapeHtml(laptop.buyUrl)}" target="_blank" rel="noopener noreferrer">${label || "Buy / product page"}</a>`;
  }

  function flagPills(laptop, extra) {
    const f = flagsOf(laptop);
    const pills = [];
    if (laptop.topPick) pills.push(`<span class="pill flag-top">${escapeHtml(laptop.topPickLabel || "Top pick")}</span>`);
    if (f.doNotBuy) pills.push(`<span class="pill flag-dnb">Do not buy</span>`);
    if (f.mislabeled) pills.push(`<span class="pill flag-dnb">Mislabeled</span>`);
    if (f.barebone || laptop.condition === "barebone") pills.push(`<span class="pill flag-bare">Barebone</span>`);
    if (f.refurbished || laptop.condition === "refurbished") pills.push(`<span class="pill flag-refurb">Refurbished</span>`);
    if (laptop.condition === "restored") pills.push(`<span class="pill flag-refurb">Restored</span>`);
    if (f.soldOut) pills.push(`<span class="pill flag-oos">Out of stock</span>`);
    if (f.preorder) pills.push(`<span class="pill flag-pre">Preorder</span>`);
    if (laptop.formFactor === "mini-pc") pills.push(`<span class="pill">Mini PC</span>`);
    if (laptop.formFactor === "laptop") pills.push(`<span class="pill">Laptop</span>`);
    if (extra) pills.push(extra);
    return pills.join("");
  }

  function storageGB(laptop) {
    return num(laptop.storage && laptop.storage.sizeGB);
  }

  function cpuCores(laptop) {
    return num(laptop.cpu && laptop.cpu.cores);
  }

  function npuTops(laptop) {
    return num(laptop.npu && laptop.npu.tops);
  }

  function metricsOf(laptop) {
    return {
      gpuMemoryGB: gpuMemoryGB(laptop),
      ramGB: ramGB(laptop),
      storageGB: storageGB(laptop),
      cpuCores: cpuCores(laptop),
      npuTops: npuTops(laptop),
    };
  }

  function tierScore(value, min, rec, ideal) {
    if (value == null) return null;
    if (value <= 0) return 0;
    if (value >= ideal) return 100;
    if (value >= rec) return 75 + (25 * (value - rec)) / (ideal - rec);
    if (value >= min) return 50 + (25 * (value - min)) / (rec - min);
    return Math.max(0, 50 * (value / min));
  }

  function tierClass(value, spec) {
    if (value == null) return "unknown";
    if (value >= spec.rec) return "green";
    if (value >= spec.min) return "yellow";
    return "red";
  }

  function batteryScore(laptop) {
    if (isMiniPc(laptop)) return null;
    const hours = num(laptop.battery && laptop.battery.ratedLifeHours);
    if (hours != null) return tierScore(hours, 6, 12, 18);
    const wh = num(laptop.battery && laptop.battery.sizeWh);
    if (wh != null) return tierScore(wh, 50, 80, 100);
    return null;
  }

  function portabilityScore(laptop) {
    const lbs = num(laptop.weightLbs);
    if (lbs == null) return null;
    if (lbs <= 3) return 100;
    if (lbs <= 4.5) return 75 + (25 * (4.5 - lbs)) / 1.5;
    if (lbs <= 6.5) return 50 + (25 * (6.5 - lbs)) / 2;
    if (lbs <= 9) return Math.max(10, 50 * ((9 - lbs) / 2.5));
    return 10;
  }

  function computeAiScore(laptop) {
    const m = metricsOf(laptop);
    let weighted = 0;
    let weightSum = 0;
    const parts = {};
    for (const key of Object.keys(SCORE_WEIGHTS)) {
      const spec = TIERS[key];
      const s = tierScore(m[key], spec.min, spec.rec, spec.ideal);
      parts[key] = s;
      if (s == null) continue;
      weighted += s * SCORE_WEIGHTS[key];
      weightSum += SCORE_WEIGHTS[key];
    }
    const known = Object.keys(SCORE_WEIGHTS).filter((key) => m[key] != null).length;
    // Need at least 3 confirmed metrics so a single known field (e.g. 128GB RAM) cannot become a 100 overall.
    const score = weightSum === 0 || known < 3 ? null : Math.round(weighted / weightSum);
    return { score, parts };
  }

  function effectivePrice(laptop) {
    if (laptop.onSale && !isUnknown(laptop.salePrice)) return num(laptop.salePrice);
    return num(laptop.price);
  }

  function formatMoney(n, currency) {
    if (n == null) return "Unknown";
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: currency || "USD",
        minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
        maximumFractionDigits: 2,
      }).format(n);
    } catch {
      return "$" + n;
    }
  }

  function formatGb(n) {
    if (n == null) return "unknown";
    if (n >= 1024 && n % 1024 === 0) return n / 1024 + " TB";
    if (n >= 1024) return (n / 1024).toFixed(1) + " TB";
    return n + " GB";
  }

  function yesNo(v) {
    if (isUnknown(v) && typeof v !== "boolean") return "unknown";
    return v ? "Yes" : "No";
  }

  function displayVal(v, fallback) {
    if (isUnknown(v)) return fallback || "unknown";
    return String(v);
  }

  function colorFor(i) {
    return PALETTE[i % PALETTE.length];
  }

  function enrich(raw) {
    return raw.map((laptop, i) => {
      const { score, parts } = computeAiScore(laptop);
      return {
        ...laptop,
        _index: i,
        _color: colorFor(i),
        _metrics: metricsOf(laptop),
        _parts: parts,
        _aiScore: score,
        _price: effectivePrice(laptop),
        _batteryScore: batteryScore(laptop),
        _portabilityScore: portabilityScore(laptop),
      };
    });
  }

  function assignRanks(list) {
    const sorted = [...list].sort((a, b) => {
      const sa = a._aiScore == null ? -1 : a._aiScore;
      const sb = b._aiScore == null ? -1 : b._aiScore;
      if (sb !== sa) return sb - sa;
      const pa = a._price == null ? Infinity : a._price;
      const pb = b._price == null ? Infinity : b._price;
      return pa - pb;
    });
    sorted.forEach((l, i) => {
      l._rank = i + 1;
    });
    return list;
  }

  function recommendations(list) {
    const scored = list.filter(isScoredCandidate);
    const top = [...scored].sort((a, b) => b._aiScore - a._aiScore || (a._price || Infinity) - (b._price || Infinity))[0] || null;
    const macs = scored.filter((l) => l.platform === "mac" && isUnified(l)).sort((a, b) => b._aiScore - a._aiScore);
    const bestMac = macs[0] || null;
    const bestLaptop = scored.filter((l) => l.formFactor === "laptop").sort((a, b) => b._aiScore - a._aiScore || (a._price || Infinity) - (b._price || Infinity))[0] || null;

    const withPrice = scored.filter((l) => l._price);
    let bestBudget = null;
    if (withPrice.length) {
      bestBudget = [...withPrice].sort((a, b) => b._aiScore / b._price - a._aiScore / a._price)[0];
      if (top && bestBudget && bestBudget.id === top.id && withPrice.length > 1) {
        bestBudget = [...withPrice].filter((l) => l.id !== top.id).sort((a, b) => b._aiScore / b._price - a._aiScore / a._price)[0];
      }
    }
    return { top, bestBudget, bestMac, bestLaptop };
  }

  function whyPick(laptop, kind, all) {
    if (!laptop) return "";
    const m = laptop._metrics;
    const memLabel = isUnified(laptop) ? "unified memory" : "VRAM";
    if (kind === "top") {
      return `${laptop.shortName} leads with an AI score of ${laptop._aiScore}/100. It has ${formatGb(m.gpuMemoryGB)} of ${memLabel} and ${formatGb(m.ramGB)} of system memory, which is what local models and AI video feel first.`;
    }
    if (kind === "budget") {
      return `Best score per dollar in this set (${laptop._aiScore} points at ${formatMoney(laptop._price, laptop.currency)}). ${laptop.headline}`;
    }
    if (kind === "mac") {
      const extra = " Memory is unified and shared.";
      return `${laptop.shortName} is the strongest Mac in this view at ${laptop._aiScore}/100, with ${formatGb(m.gpuMemoryGB)} unified memory.${extra}`;
    }
    if (kind === "laptop") {
      return `Highest AI score among laptops in this view (${laptop._aiScore}/100) at ${formatMoney(laptop._price, laptop.currency)}.`;
    }
    return "";
  }

  function renderShortlist() {
    const grid = document.getElementById("shortlist-grid");
    const picks = allLaptops.filter((l) => l.topPick);
    if (!picks.length) {
      grid.innerHTML = "<p class='section-lead'>No shortlist picks are marked in the data.</p>";
      return;
    }
    grid.innerHTML = picks
      .map((l) => {
        const pr = priceHtml(l);
        return `
      <article class="reco-card pick-1" data-open="${escapeHtml(l.id)}" role="button" tabindex="0">
        <p class="reco-kicker">${escapeHtml(l.topPickLabel || "Top pick")}</p>
        <h3>${escapeHtml(l.name)}</h3>
        <div class="reco-meta">${flagPills(l)}<span class="pill score-orb">${l._aiScore ?? "—"}/100</span><span class="pill">${pr.main}</span></div>
        <p>${escapeHtml(l.perfectFor || l.researchNotes || "")}</p>
        <p class="price-note">${pr.meta}</p>
      </article>`;
      })
      .join("");
  }

  function applyFilter() {
    if (formFilter === "all") laptops = allLaptops;
    else laptops = allLaptops.filter((l) => l.formFactor === formFilter);
    showcaseIndex = 0;
    const count = document.getElementById("filter-count");
    if (count) count.textContent = laptops.length + (laptops.length === 1 ? " machine" : " machines");
    document.querySelectorAll(".chip[data-filter]").forEach((b) => b.classList.toggle("on", b.dataset.filter === formFilter));
    renderRecos(laptops);
    const stage = document.getElementById("showcase-stage");
    if (stage) renderShowcase(stage, false);
    const fs = document.getElementById("swipe-fs");
    if (fs && !fs.hidden) renderShowcase(fs, true);
    renderCharts();
    renderTable();
  }

  function renderRecos(list) {
    const rec = recommendations(list);
    const grid = document.getElementById("reco-grid");
    const cards = [
      rec.top && {
        kind: "top",
        cls: "pick-1",
        kicker: "Highest AI score",
        laptop: rec.top,
        why: whyPick(rec.top, "top", list),
      },
      rec.bestBudget && {
        kind: "budget",
        cls: "pick-budget",
        kicker: "Best budget",
        laptop: rec.bestBudget,
        why: whyPick(rec.bestBudget, "budget", list),
      },
      rec.bestMac && {
        kind: "mac",
        cls: "pick-mac",
        kicker: "Best Mac",
        laptop: rec.bestMac,
        why: whyPick(rec.bestMac, "mac", list),
      },
      rec.bestLaptop && rec.bestLaptop.id !== (rec.top && rec.top.id) && {
        kind: "laptop",
        cls: "pick-budget",
        kicker: "Best laptop score",
        laptop: rec.bestLaptop,
        why: whyPick(rec.bestLaptop, "laptop", list),
      },
    ].filter(Boolean);

    if (!cards.length) {
      grid.innerHTML = "<p class='section-lead'>No scored machines in this view.</p>";
      return;
    }

    grid.innerHTML = cards
      .map(
        (c) => `
      <article class="reco-card ${c.cls}" data-open="${escapeHtml(c.laptop.id)}" role="button" tabindex="0">
        <p class="reco-kicker">${c.kicker}</p>
        <h3>${escapeHtml(c.laptop.name)}</h3>
        <div class="reco-meta">
          <span class="pill score-orb">${c.laptop._aiScore ?? "—"}/100</span>
          <span class="pill">Rank #${c.laptop._rank}</span>
          <span class="pill">${priceHtml(c.laptop).main}</span>
        </div>
        <p>${escapeHtml(c.why)}</p>
      </article>`
      )
      .join("");
  }

  function renderTiers() {
    const panel = document.getElementById("tier-panel");
    panel.innerHTML = Object.values(TIERS)
      .map((t) => {
        const fmt = t.key === "storageGB"
          ? (n) => formatGb(n)
          : (n) => `${n} ${t.unit}`;
        return `
        <article class="tier-row">
          <div>
            <h3>${escapeHtml(t.label)}</h3>
          </div>
          <div class="tier-cols">
            <div class="tier-box min">
              <strong>Minimum</strong>
              <span>${fmt(t.min)}</span>
              <p>${escapeHtml(t.notes.min)}</p>
            </div>
            <div class="tier-box rec">
              <strong>Recommended</strong>
              <span>${fmt(t.rec)}</span>
              <p>${escapeHtml(t.notes.rec)}</p>
            </div>
            <div class="tier-box ideal">
              <strong>Ideal</strong>
              <span>${fmt(t.ideal)}+</span>
              <p>${escapeHtml(t.notes.ideal)}</p>
            </div>
          </div>
        </article>`;
      })
      .join("");
  }

  function placeholderPhoto(laptop, angle, index) {
    const screen = index === 0
      ? laptop.shortName
      : isMiniPc(laptop)
        ? displayVal(laptop.cpu && laptop.cpu.model, laptop.shortName)
        : angle === "side"
          ? (displayVal(laptop.display && laptop.display.sizeInches) + '" display')
          : displayVal(laptop.gpu && laptop.gpu.model, laptop.shortName);
    const label = laptop.name + " · photo placeholder";
    return `
      <div class="ph-photo" data-angle="${escapeHtml(angle)}">
        <p class="ph-brand">${escapeHtml(laptop.brand)}</p>
        <div class="ph-screen">${escapeHtml(screen)}</div>
        <div class="ph-base"></div>
        <p class="ph-label">${escapeHtml(label)}</p>
      </div>`;
  }

  function photoList(laptop) {
    const imgs = Array.isArray(laptop.images) ? laptop.images.filter((i) => i && i.url) : [];
    if (imgs.length) return imgs.map((img, i) => ({ type: "img", ...img, angle: img.angle || (i === 0 ? "front" : "other") }));
    return [
      { type: "ph", angle: "front" },
      { type: "ph", angle: "side" },
      { type: "ph", angle: "open" },
    ];
  }

  function renderPhotoStage(laptop, photoIndex) {
    const photos = photoList(laptop);
    const idx = ((photoIndex % photos.length) + photos.length) % photos.length;
    return `
      <div class="photo-wrap" data-photo="${idx}">
        ${photos
          .map((p, i) => {
            const on = i === idx ? "on" : "";
            if (p.type === "ph") return `<div class="photo-slide ${on}">${placeholderPhoto(laptop, p.angle, i)}</div>`;
            return `<div class="photo-slide ${on}"><img src="${escapeHtml(p.url)}" alt="${escapeHtml(p.alt || laptop.name)}" onerror="window.__imgFallback(this)" /></div>`;
          })
          .join("")}
        <div class="photo-dots">
          ${photos.map((_, i) => `<button type="button" class="dot ${i === idx ? "on" : ""}" data-photo-to="${i}" aria-label="Photo ${i + 1}"></button>`).join("")}
        </div>
        <div class="photo-nav">
          <button type="button" class="icon-btn" data-photo-step="-1" aria-label="Previous photo">‹</button>
          <button type="button" class="icon-btn" data-photo-step="1" aria-label="Next photo">›</button>
        </div>
      </div>`;
  }

  function gaugeHtml(label, value, formatted, spec) {
    const s = value == null ? null : tierScore(value, spec.min, spec.rec, spec.ideal);
    const cls = value == null ? "unknown" : "";
    const color =
      value == null ? "#6a6a7a" : value >= spec.rec ? "var(--green)" : value >= spec.min ? "var(--yellow)" : "var(--red)";
    const p = s == null ? 0 : s;
    return `
      <div class="gauge">
        <div class="gauge-ring ${cls}" style="--p:${p}; --gcolor:${color}"></div>
        <div class="gauge-val">${escapeHtml(formatted)}</div>
        <label>${escapeHtml(label)}</label>
      </div>`;
  }

  function renderLaptopCard(laptop, index, total) {
    const m = laptop._metrics;
    const pr = priceHtml(laptop);
    return `
      <article class="laptop-card ${index === showcaseIndex ? "active" : ""}" data-id="${escapeHtml(laptop.id)}">
        ${renderPhotoStage(laptop, 0)}
        <div class="pitch">
          <div class="reco-meta">
            <span class="pill">Rank #${laptop._rank}</span>
            <span class="pill score-orb">${laptop._aiScore ?? "—"} / 100</span>
            ${flagPills(laptop)}
          </div>
          <h3>${escapeHtml(laptop.headline || laptop.name)}</h3>
          <p class="perfect"><strong>${escapeHtml(laptop.name)}</strong>${!isUnknown(laptop.seller) ? " · " + escapeHtml(laptop.seller) : ""} — ${escapeHtml(laptop.perfectFor || laptop.hermesFit || "")}</p>
          <ul class="qualities">
            ${(laptop.bestQualities || []).map((q) => `<li>${escapeHtml(q)}</li>`).join("")}
          </ul>
        </div>
        <div class="gauge-grid">
          ${gaugeHtml("VRAM / unified", m.gpuMemoryGB, m.gpuMemoryGB == null ? "—" : formatGb(m.gpuMemoryGB), TIERS.gpuMemoryGB)}
          ${gaugeHtml("RAM", m.ramGB, m.ramGB == null ? "—" : formatGb(m.ramGB), TIERS.ramGB)}
          ${gaugeHtml("Storage", m.storageGB, m.storageGB == null ? "—" : formatGb(m.storageGB), TIERS.storageGB)}
          ${gaugeHtml("CPU cores", m.cpuCores, m.cpuCores == null ? "—" : m.cpuCores + "c", TIERS.cpuCores)}
          ${gaugeHtml("NPU TOPS", m.npuTops, m.npuTops == null ? "—" : m.npuTops + "", TIERS.npuTops)}
        </div>
        <div class="inbox-grid">
          <div class="inbox-card">
            <h4>In the box</h4>
            <ul>
              <li>Charger: ${escapeHtml(displayVal(laptop.inBox && laptop.inBox.charger))}</li>
              <li>Cables: ${escapeHtml(displayVal(laptop.inBox && laptop.inBox.cables))}</li>
              <li>Accessories: ${escapeHtml(displayVal(laptop.inBox && laptop.inBox.accessories))}</li>
            </ul>
          </div>
          <div class="inbox-card">
            <h4>Preinstalled</h4>
            <p><strong>${escapeHtml(displayVal(laptop.preinstalled && laptop.preinstalled.os))}</strong></p>
            <ul>${((laptop.preinstalled && laptop.preinstalled.apps) || []).map((a) => `<li>${escapeHtml(a)}</li>`).join("")}</ul>
          </div>
        </div>
        ${laptop.hermesFit ? `<p class="perfect"><strong>Hermes fit:</strong> ${escapeHtml(laptop.hermesFit)}</p>` : ""}
        <div class="card-footer">
          <div class="price-block">
            <span class="price">${pr.main}</span>
            ${pr.meta}
          </div>
          <div style="display:flex;gap:.5rem;flex-wrap:wrap">
            <button type="button" class="btn btn-ghost" data-open="${escapeHtml(laptop.id)}">Full specs</button>
            ${buyButton(laptop)}
          </div>
        </div>
      </article>`;
  }

  function renderShowcase(into, fullscreen) {
    const total = laptops.length;
    into.innerHTML = `
      <div class="showcase-shell ${fullscreen ? "fs-inner" : ""}" data-fs="${fullscreen ? "1" : "0"}">
        ${fullscreen ? `<div class="swipe-controls"><button type="button" class="btn btn-ghost" data-close-fs>Close full screen</button><span class="muted">${showcaseIndex + 1} / ${total}</span></div>` : ""}
        <div class="card-track">
          ${laptops.map((l, i) => renderLaptopCard(l, i, total)).join("")}
        </div>
        <div class="swipe-controls">
          <button type="button" class="icon-btn" data-swipe="-1" aria-label="Previous laptop">‹</button>
          <div class="progress-dots" role="tablist" aria-label="Machines">
            ${laptops.map((l, i) => `<button type="button" class="${i === showcaseIndex ? "on" : ""}" data-go="${i}" aria-label="${escapeHtml(l.shortName)}"></button>`).join("")}
          </div>
          <span class="muted">${showcaseIndex + 1} / ${total}</span>
          <button type="button" class="icon-btn" data-swipe="1" aria-label="Next laptop">›</button>
        </div>
      </div>`;
    if (!into.dataset.boundShowcase) {
      bindShowcase(into);
      into.dataset.boundShowcase = "1";
    }
    activateShowcaseCard(into);
  }

  function activateShowcaseCard(root) {
    const cards = root.querySelectorAll(".laptop-card");
    cards.forEach((c, i) => c.classList.toggle("active", i === showcaseIndex));
    root.querySelectorAll(".progress-dots button").forEach((b, i) => b.classList.toggle("on", i === showcaseIndex));
  }

  function goShowcase(deltaOrIndex, absolute) {
    if (!laptops.length) return;
    if (absolute) showcaseIndex = deltaOrIndex;
    else showcaseIndex += deltaOrIndex;
    showcaseIndex = (showcaseIndex + laptops.length) % laptops.length;
    document.querySelectorAll(".showcase-stage, #swipe-fs").forEach((root) => {
      if (root.hasAttribute("hidden")) return;
      if (!root.querySelector(".laptop-card")) return;
      activateShowcaseCard(root);
    });
    document.querySelectorAll(".showcase-stage .muted, #swipe-fs .muted").forEach((label) => {
      if (label && label.closest(".swipe-controls")) label.textContent = `${showcaseIndex + 1} / ${laptops.length}`;
    });
  }

  function stepPhoto(wrap, step, to) {
    const slides = [...wrap.querySelectorAll(".photo-slide")];
    if (!slides.length) return;
    let idx = slides.findIndex((s) => s.classList.contains("on"));
    if (to != null) idx = Number(to);
    else idx = (idx + step + slides.length) % slides.length;
    slides.forEach((s, i) => s.classList.toggle("on", i === idx));
    wrap.querySelectorAll(".dot").forEach((d, i) => d.classList.toggle("on", i === idx));
    wrap.dataset.photo = String(idx);
  }

  function bindShowcase(root) {
    root.addEventListener("click", (e) => {
      const closeFs = e.target.closest("[data-close-fs]");
      if (closeFs) {
        closeFullscreen();
        return;
      }
      const swipe = e.target.closest("[data-swipe]");
      if (swipe) {
        goShowcase(Number(swipe.dataset.swipe));
        return;
      }
      const go = e.target.closest("[data-go]");
      if (go) {
        goShowcase(Number(go.dataset.go), true);
        return;
      }
      const pStep = e.target.closest("[data-photo-step]");
      if (pStep) {
        e.stopPropagation();
        stepPhoto(pStep.closest(".photo-wrap"), Number(pStep.dataset.photoStep));
        return;
      }
      const pTo = e.target.closest("[data-photo-to]");
      if (pTo) {
        e.stopPropagation();
        stepPhoto(pTo.closest(".photo-wrap"), 0, Number(pTo.dataset.photoTo));
        return;
      }
    });

    const track = root.querySelector(".card-track");
    if (!track) return;
    let startX = 0;
    let startY = 0;
    let locked = null;
    let lastSwipeAt = 0;

    function beginSwipe(x, y) {
      startX = x;
      startY = y;
      locked = null;
      swipePointer = { x, y };
    }
    function moveSwipe(x, y, ev) {
      if (!swipePointer) return;
      const dx = x - startX;
      const dy = y - startY;
      if (locked == null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        locked = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
      }
      if (locked === "h" && ev && ev.cancelable) ev.preventDefault();
    }
    function endSwipe(x, y) {
      if (!swipePointer) return;
      const dx = x - startX;
      const dy = y - startY;
      swipePointer = null;
      if (locked === "h" || (locked == null && Math.abs(dx) > Math.abs(dy))) {
        if (Math.abs(dx) > 50) {
          const now = Date.now();
          if (now - lastSwipeAt > 200) {
            lastSwipeAt = now;
            goShowcase(dx < 0 ? 1 : -1);
          }
        }
      }
    }

    track.addEventListener("touchstart", (e) => {
      const t = e.changedTouches[0];
      beginSwipe(t.clientX, t.clientY);
    }, { passive: true });
    track.addEventListener("touchmove", (e) => {
      const t = e.changedTouches[0];
      moveSwipe(t.clientX, t.clientY, e);
    }, { passive: false });
    track.addEventListener("touchend", (e) => {
      const t = e.changedTouches[0];
      endSwipe(t.clientX, t.clientY);
    });

    track.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.target.closest("button, a, [data-open], [data-photo-step], [data-photo-to]")) return;
      beginSwipe(e.clientX, e.clientY);
    });
    track.addEventListener("pointerup", (e) => endSwipe(e.clientX, e.clientY));
    track.addEventListener("pointercancel", () => { swipePointer = null; });
  }

  function openFullscreen() {
    const fs = document.getElementById("swipe-fs");
    fs.hidden = false;
    renderShowcase(fs, true);
    document.body.style.overflow = "hidden";
  }

  function closeFullscreen() {
    const fs = document.getElementById("swipe-fs");
    fs.hidden = true;
    fs.innerHTML = "";
    if (document.getElementById("detail").hidden) document.body.style.overflow = "";
    renderShowcase(document.getElementById("showcase-stage"), false);
  }

  function chartDefaults() {
    if (!window.Chart) return;
    Chart.defaults.color = "#9aa0b8";
    Chart.defaults.borderColor = "rgba(255,255,255,0.08)";
    Chart.defaults.font.family = "DM Sans, sans-serif";
  }

  function destroyChart(id) {
    if (CHARTS[id]) {
      CHARTS[id].destroy();
      delete CHARTS[id];
    }
  }

  function barChart(canvasId, label, items, valueFn) {
    destroyChart(canvasId);
    const el = document.getElementById(canvasId);
    if (!el || !window.Chart) return;
    const rows = items.filter((l) => valueFn(l) != null);
    const wrap = el.parentElement;
    if (wrap) wrap.style.height = Math.max(280, 48 + rows.length * 22) + "px";
    CHARTS[canvasId] = new Chart(el, {
      type: "bar",
      data: {
        labels: rows.map((l) => l.shortName),
        datasets: [
          {
            label,
            data: rows.map(valueFn),
            backgroundColor: rows.map((l) => l._color + "cc"),
            borderColor: rows.map((l) => l._color),
            borderWidth: 1.5,
            borderRadius: 8,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label(ctx) {
                const v = ctx.parsed.x;
                return v == null ? "unknown" : `${ctx.dataset.label}: ${v}`;
              },
            },
          },
        },
        indexAxis: "y",
        scales: {
          y: { ticks: { autoSkip: false, font: { size: 10 } } },
          x: { beginAtZero: true, grid: { color: "rgba(255,255,255,0.06)" } },
        },
      },
    });
  }

  function renderCharts() {
    if (!window.Chart) return;
    chartDefaults();
    barChart("chart-price", "Price (USD)", laptops.filter((l) => l._price != null), (l) => l._price);
    barChart("chart-vram", "GPU memory (GB)", laptops, (l) => l._metrics.gpuMemoryGB);
    barChart("chart-ram", "RAM (GB)", laptops, (l) => l._metrics.ramGB);
    barChart("chart-storage", "Storage (GB)", laptops, (l) => l._metrics.storageGB);
    barChart("chart-tops", "NPU TOPS", laptops, (l) => l._metrics.npuTops);

    destroyChart("chart-radar");
    const radar = document.getElementById("chart-radar");
    let radarSet = laptops.filter(isScoredCandidate).sort((a, b) => (b._aiScore || 0) - (a._aiScore || 0));
    if (radarSet.length > 12) radarSet = radarSet.slice(0, 12);
    CHARTS["chart-radar"] = new Chart(radar, {
      type: "radar",
      data: {
        labels: ["GPU memory", "CPU", "RAM", "Storage", "Battery", "Portability"],
        datasets: radarSet.map((l) => ({
          label: l.shortName,
          data: [
            l._parts.gpuMemoryGB,
            l._parts.cpuCores,
            l._parts.ramGB,
            l._parts.storageGB,
            l._batteryScore,
            l._portabilityScore,
          ],
          borderColor: l._color,
          backgroundColor: l._color + "22",
          pointBackgroundColor: l._color,
          borderWidth: 2,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, padding: 12 } } },
        scales: {
          r: {
            min: 0,
            max: 100,
            ticks: { display: false, backdropColor: "transparent" },
            grid: { color: "rgba(255,255,255,0.08)" },
            angleLines: { color: "rgba(255,255,255,0.08)" },
            pointLabels: { color: "#d6d6e8", font: { size: 11 } },
          },
        },
      },
    });

    destroyChart("chart-value");
    const value = document.getElementById("chart-value");
    const valued = laptops.filter((l) => l._price != null && l._aiScore != null);
    CHARTS["chart-value"] = new Chart(value, {
      type: "scatter",
      data: {
        datasets: valued.map((l) => ({
          label: l.shortName,
          data: [{ x: l._price, y: l._aiScore }],
          backgroundColor: l._color,
          borderColor: l._color,
          pointRadius: 8,
          pointHoverRadius: 10,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom", labels: { boxWidth: 12 } },
          tooltip: {
            callbacks: {
              label(ctx) {
                const l = valued[ctx.datasetIndex];
                return `${l.shortName}: ${formatMoney(l._price, l.currency)}, score ${l._aiScore ?? "—"}`;
              },
            },
          },
        },
        scales: {
          x: {
            title: { display: true, text: "Price (USD)" },
            grid: { color: "rgba(255,255,255,0.06)" },
          },
          y: {
            title: { display: true, text: "AI score / 100" },
            min: 0,
            max: 100,
            grid: { color: "rgba(255,255,255,0.06)" },
          },
        },
      },
    });
  }

  const TABLE_COLS = [
    { key: "rank", label: "Rank", sort: (l) => l._rank },
    { key: "score", label: "AI score", sort: (l) => l._aiScore ?? -1, render: (l) => cellScore(l._aiScore) },
    { key: "flags", label: "Flags", sort: (l) => (flagsOf(l).doNotBuy ? 0 : flagsOf(l).barebone ? 1 : l.topPick ? 3 : 2), render: (l) => flagPills(l) },
    { key: "form", label: "Form", sort: (l) => l.formFactor || "", render: (l) => escapeHtml(l.formFactor === "mini-pc" ? "Mini PC" : l.formFactor === "laptop" ? "Laptop" : displayVal(l.formFactor)) },
    { key: "name", label: "Machine", sort: (l) => l.name.toLowerCase(), render: (l) => `<strong>${escapeHtml(l.shortName)}</strong><div class="muted">${escapeHtml(l.brand)}${!isUnknown(l.seller) ? " · " + escapeHtml(l.seller) : ""}</div>` },
    { key: "price", label: "Price", sort: (l) => l._price ?? (num(l.priceMin) ?? Infinity), render: (l) => { const pr = priceHtml(l); return `${pr.main}${pr.meta}`; } },
    { key: "priceStatus", label: "Price type", sort: (l) => l.priceStatus || "", render: (l) => escapeHtml((l.priceStatus || "unknown") + (l.priceDateLabel ? " · " + l.priceDateLabel : "")) },
    { key: "cpu", label: "CPU", sort: (l) => (l.cpu && l.cpu.model) || "", render: (l) => escapeHtml(displayVal(l.cpu && l.cpu.model)) },
    { key: "cores", label: "Cores / threads", sort: (l) => cpuCores(l) ?? -1, metric: "cpuCores", render: (l) => `${displayVal(l.cpu && l.cpu.cores)} / ${displayVal(l.cpu && l.cpu.threads)}` },
    { key: "boost", label: "Boost", sort: (l) => num(l.cpu && l.cpu.boostClockGHz) ?? -1, render: (l) => (isUnknown(l.cpu && l.cpu.boostClockGHz) ? "<span class='cell-unknown'>unknown</span>" : l.cpu.boostClockGHz + " GHz") },
    { key: "gpu", label: "GPU", sort: (l) => (l.gpu && l.gpu.model) || "", render: (l) => escapeHtml(displayVal(l.gpu && l.gpu.model)) },
    { key: "vram", label: "VRAM / unified", sort: (l) => gpuMemoryGB(l) ?? -1, metric: "gpuMemoryGB", render: (l) => gpuMemLabel(l) },
    { key: "ram", label: "RAM", sort: (l) => ramGB(l) ?? -1, metric: "ramGB", render: (l) => ramLabel(l) },
    { key: "ramUp", label: "RAM upgradable", sort: (l) => (l.ram && l.ram.upgradeable ? 1 : 0), render: (l) => yesNo(l.ram && l.ram.upgradeable) + (isUnknown(l.ram && l.ram.maxGB) ? "" : ` (max ${formatGb(num(l.ram.maxGB) ?? l.ram.maxGB)})`) },
    { key: "storage", label: "Storage", sort: (l) => storageGB(l) ?? -1, metric: "storageGB", render: (l) => storageLabel(l) },
    { key: "ssdUp", label: "Storage upgradable", sort: (l) => (l.storage && l.storage.upgradeable ? 1 : 0), render: (l) => yesNo(l.storage && l.storage.upgradeable) },
    { key: "npu", label: "NPU TOPS", sort: (l) => npuTops(l) ?? -1, metric: "npuTops", render: (l) => (npuTops(l) == null ? "unknown" : String(npuTops(l))) },
    { key: "gpuTops", label: "GPU AI TOPS", sort: (l) => num(l.gpu && l.gpu.gpuAiTops) ?? -1, render: (l) => (isUnknown(l.gpu && l.gpu.gpuAiTops) ? "<span class='cell-unknown'>unknown</span>" : String(l.gpu.gpuAiTops)) },
    { key: "display", label: "Display", sort: (l) => num(l.display && l.display.sizeInches) ?? -1, render: (l) => displayLabel(l) },
    { key: "battery", label: "Battery", sort: (l) => num(l.battery && l.battery.sizeWh) ?? -1, render: (l) => batteryLabel(l) },
    { key: "weight", label: "Weight", sort: (l) => num(l.weightLbs) ?? Infinity, render: (l) => (isUnknown(l.weightLbs) ? "unknown" : `${l.weightLbs} lb (${displayVal(l.weightKg)} kg)`) },
    { key: "ports", label: "Ports", sort: (l) => (l.ports && l.ports.thunderboltUsb4) || "", render: (l) => portsLabel(l) },
    { key: "wifi", label: "Wi-Fi", sort: (l) => (l.ports && l.ports.wifi) || "", render: (l) => escapeHtml(displayVal(l.ports && l.ports.wifi)) },
  ];

  function gpuMemLabel(l) {
    if (isUnified(l)) {
      const g = gpuMemoryGB(l);
      return g == null ? "unknown" : `${formatGb(g)} unified (shared)`;
    }
    const g = gpuMemoryGB(l);
    if (g == null) return "unknown";
    const typ = isUnknown(l.gpu.vramType) ? "" : " " + l.gpu.vramType;
    return formatGb(g) + typ;
  }

  function ramLabel(l) {
    const g = ramGB(l);
    if (g == null) return "unknown";
    const typ = l.ram && !isUnknown(l.ram.type) ? " " + l.ram.type : "";
    const shared = isUnified(l) ? " (shared)" : "";
    return formatGb(g) + typ + shared;
  }

  function storageLabel(l) {
    const g = storageGB(l);
    if (g == null) return "unknown";
    const typ = l.storage && !isUnknown(l.storage.type) ? " " + l.storage.type : "";
    return formatGb(g) + typ;
  }

  function displayLabel(l) {
    if (isMiniPc(l)) return "n/a";
    const d = l.display || {};
    if (isUnknown(d.sizeInches) && isUnknown(d.resolution)) return "unknown";
    return `${displayVal(d.sizeInches)}" ${displayVal(d.resolution)} ${isUnknown(d.refreshHz) ? "" : d.refreshHz + "Hz"} ${displayVal(d.colorAccuracy, "")}`.trim();
  }

  function batteryLabel(l) {
    if (isMiniPc(l)) return "n/a";
    const b = l.battery || {};
    const wh = isUnknown(b.sizeWh) ? "unknown Wh" : b.sizeWh + " Wh";
    const life = isUnknown(b.ratedLife) ? "" : " · " + b.ratedLife;
    return wh + life;
  }

  function portsLabel(l) {
    const p = l.ports || {};
    return `TB/USB4: ${displayVal(p.thunderboltUsb4)} · HDMI: ${displayVal(p.hdmi)} · SD: ${displayVal(p.sdCard)}`;
  }

  function cellScore(score) {
    if (score == null) return `<span class="cell-unknown" title="An overall score is only published when at least three of the five metrics are known">—</span>`;
    const cls = score >= 75 ? "cell-green" : score >= 50 ? "cell-yellow" : "cell-red";
    return `<span class="${cls}">${score}</span>`;
  }

  function cellClassFor(col, laptop) {
    if ((col.key === "display" || col.key === "battery") && isMiniPc(laptop)) return "cell-na";
    if (col.metric) {
      const spec = TIERS[col.metric];
      const v = laptop._metrics[col.metric];
      const t = tierClass(v, spec);
      return t === "unknown" ? "cell-unknown" : "cell-" + t;
    }
    return "";
  }

  function renderTable() {
    document.getElementById("legend").innerHTML = `
      <span><i class="swatch green"></i>Meets recommended or better</span>
      <span><i class="swatch yellow"></i>Meets minimum, below recommended</span>
      <span><i class="swatch red"></i>Below minimum</span>
      <span><i class="swatch gray"></i>Unknown (excluded from score) or n/a on mini PCs</span>`;

    const rows = [...laptops].sort((a, b) => {
      const col = TABLE_COLS.find((c) => c.key === sortState.key) || TABLE_COLS[0];
      const av = col.sort(a);
      const bv = col.sort(b);
      let cmp = 0;
      if (typeof av === "string" || typeof bv === "string") cmp = String(av).localeCompare(String(bv));
      else cmp = (av ?? 0) - (bv ?? 0);
      return sortState.dir === "asc" ? cmp : -cmp;
    });

    const table = document.getElementById("compare-table");
    table.innerHTML = `
      <thead><tr>
        ${TABLE_COLS.map((c) => `<th data-sort="${c.key}" class="${sortState.key === c.key ? "sorted" : ""}">${escapeHtml(c.label)}${sortState.key === c.key ? (sortState.dir === "asc" ? " ↑" : " ↓") : ""}</th>`).join("")}
      </tr></thead>
      <tbody>
        ${rows
          .map((l) => {
            const tds = TABLE_COLS.map((c) => {
              const html = c.render ? c.render(l) : "";
              const cls = cellClassFor(c, l);
              return `<td class="${cls}">${c.render ? html : ""}</td>`;
            }).join("");
            return `<tr data-open="${escapeHtml(l.id)}">${tds}</tr>`;
          })
          .join("")}
      </tbody>`;
  }

  function specItem(label, value, cls) {
    const unknown = isUnknown(value) || value === "unknown";
    return `<div class="spec-item"><dt>${escapeHtml(label)}</dt><dd class="${cls || (unknown ? "cell-unknown" : "")}">${escapeHtml(String(unknown ? "unknown" : value))}</dd></div>`;
  }

  function openDetail(id) {
    const laptop = allLaptops.find((l) => l.id === id) || laptops.find((l) => l.id === id);
    if (!laptop) return;
    const m = laptop._metrics;
    const el = document.getElementById("detail");
    const cpuThreads = `${displayVal(laptop.cpu.cores)} cores / ${displayVal(laptop.cpu.threads)} threads`;
    const clocks = [isUnknown(laptop.cpu.baseClockGHz) ? null : `${laptop.cpu.baseClockGHz} GHz base`, isUnknown(laptop.cpu.boostClockGHz) ? null : `${laptop.cpu.boostClockGHz} GHz boost`].filter(Boolean).join(", ") || "unknown";
    el.hidden = false;
    document.body.style.overflow = "hidden";
    el.innerHTML = `
      <div class="detail-shell">
        <div class="detail-head">
          <div>
            <p class="reco-kicker">Rank #${laptop._rank} · AI score ${laptop._aiScore ?? "—"} / 100</p>
            <h2>${escapeHtml(laptop.name)}</h2>
            <div class="reco-meta">${flagPills(laptop)}</div>
            <p class="perfect">${escapeHtml(laptop.perfectFor || "")}</p>
            ${laptop.hermesFit ? `<p class="perfect"><strong>Hermes fit:</strong> ${escapeHtml(laptop.hermesFit)}</p>` : ""}
            ${laptop.researchNotes ? `<p class="perfect">${escapeHtml(laptop.researchNotes)}</p>` : ""}
          </div>
          <button type="button" class="btn btn-ghost close-btn" data-close-detail>Close</button>
        </div>
        ${renderPhotoStage(laptop, 0)}
        <div class="card-footer" style="margin-top:0">
          <div class="price-block">
            <span class="price">${priceHtml(laptop).main}</span>
            ${priceHtml(laptop).meta}
          </div>
          ${buyButton(laptop)}
        </div>
        <h3>All specs</h3>
        <dl class="spec-grid">
          ${specItem("Form factor", laptop.formFactor === "mini-pc" ? "Mini PC" : laptop.formFactor === "laptop" ? "Laptop" : displayVal(laptop.formFactor))}
          ${specItem("Condition", displayVal(laptop.condition))}
          ${specItem("Seller", displayVal(laptop.seller, "—"))}
          ${specItem("CPU", laptop.cpu.model)}
          ${specItem("Cores / threads", cpuThreads)}
          ${specItem("Clock", clocks)}
          ${specItem("CPU notes", displayVal(laptop.cpu.notes, "—"))}
          ${specItem("GPU", laptop.gpu.model)}
          ${specItem("GPU type", laptop.gpu.type)}
          ${specItem("VRAM / unified", gpuMemLabel(laptop), "cell-" + tierClass(m.gpuMemoryGB, TIERS.gpuMemoryGB))}
          ${specItem("GPU TGP", isUnknown(laptop.gpu.tgpWatts) ? "unknown" : laptop.gpu.tgpWatts + " W")}
          ${specItem("GPU AI TOPS", displayVal(laptop.gpu.gpuAiTops))}
          ${specItem("RAM", ramLabel(laptop), "cell-" + tierClass(m.ramGB, TIERS.ramGB))}
          ${specItem("RAM upgradable", yesNo(laptop.ram.upgradeable) + (isUnknown(laptop.ram.maxGB) ? "" : ` (max ${formatGb(num(laptop.ram.maxGB) ?? laptop.ram.maxGB)})`))}
          ${specItem("Storage", storageLabel(laptop), "cell-" + tierClass(m.storageGB, TIERS.storageGB))}
          ${specItem("Storage upgradable", yesNo(laptop.storage.upgradeable))}
          ${specItem("NPU", `${displayVal(laptop.npu.model)} · ${m.npuTops == null ? "unknown" : m.npuTops + " TOPS"}`, "cell-" + tierClass(m.npuTops, TIERS.npuTops))}
          ${specItem("Display", displayLabel(laptop), isMiniPc(laptop) ? "cell-na" : "")}
          ${specItem("Panel", isMiniPc(laptop) ? "n/a" : displayVal(laptop.display && laptop.display.panel), isMiniPc(laptop) ? "cell-na" : "")}
          ${specItem("Battery", batteryLabel(laptop), isMiniPc(laptop) ? "cell-na" : "")}
          ${specItem("Weight", isUnknown(laptop.weightLbs) ? "unknown" : `${laptop.weightLbs} lb / ${displayVal(laptop.weightKg)} kg`)}
          ${specItem("Thunderbolt / USB4", displayVal(laptop.ports.thunderboltUsb4))}
          ${specItem("HDMI", displayVal(laptop.ports.hdmi))}
          ${specItem("SD card", displayVal(laptop.ports.sdCard))}
          ${specItem("Other ports", displayVal(laptop.ports.other))}
          ${specItem("Wi-Fi", displayVal(laptop.ports.wifi))}
          ${specItem("Cooling", displayVal(laptop.cooling))}
          ${specItem("Charger", displayVal(laptop.inBox.charger))}
          ${specItem("Cables", displayVal(laptop.inBox.cables))}
          ${specItem("Accessories", displayVal(laptop.inBox.accessories))}
          ${specItem("Operating system", displayVal(laptop.preinstalled.os))}
        </dl>
        <h3>Preinstalled software</h3>
        <ul>${(laptop.preinstalled.apps || []).map((a) => `<li>${escapeHtml(a)}</li>`).join("")}</ul>
        <h3>Versus AI tiers</h3>
        <div class="chart-wrap"><canvas id="chart-detail-tiers"></canvas></div>
        <h3>Versus the other machines in this view</h3>
        <div class="chart-wrap"><canvas id="chart-detail-vs"></canvas></div>
        <div class="procon">
          <div class="pros"><h3>Pros for AI work</h3><ul>${(laptop.pros || []).map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul></div>
          <div class="cons"><h3>Cons for AI work</h3><ul>${(laptop.cons || []).map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul></div>
        </div>
        <p class="muted" style="margin-top:1rem">Sources: ${(laptop.sources || []).map((s) => `<a href="${escapeHtml(s)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s)}</a>`).join(" · ") || "—"}</p>
      </div>`;

    el.querySelector("[data-close-detail]").addEventListener("click", closeDetail);
    el.addEventListener("click", (e) => {
      if (e.target === el) closeDetail();
      const pStep = e.target.closest("[data-photo-step]");
      if (pStep) stepPhoto(pStep.closest(".photo-wrap"), Number(pStep.dataset.photoStep));
      const pTo = e.target.closest("[data-photo-to]");
      if (pTo) stepPhoto(pTo.closest(".photo-wrap"), 0, Number(pTo.dataset.photoTo));
    });

    requestAnimationFrame(() => drawDetailCharts(laptop));
    el.scrollTop = 0;
  }

  function drawDetailCharts(laptop) {
    if (!window.Chart) return;
    const keys = Object.keys(TIERS);
    const labels = keys.map((k) => TIERS[k].label);
    destroyChart("chart-detail-tiers");
    const tEl = document.getElementById("chart-detail-tiers");
    if (tEl) {
      CHARTS["chart-detail-tiers"] = new Chart(tEl, {
        type: "bar",
        data: {
          labels,
          datasets: [
            { label: "This laptop", data: keys.map((k) => laptop._metrics[k]), backgroundColor: laptop._color + "cc", borderColor: laptop._color, borderWidth: 1, borderRadius: 6 },
            { label: "Minimum", data: keys.map((k) => TIERS[k].min), backgroundColor: "rgba(255,77,109,0.35)", borderColor: "#ff4d6d", borderWidth: 1 },
            { label: "Recommended", data: keys.map((k) => TIERS[k].rec), backgroundColor: "rgba(255,216,77,0.35)", borderColor: "#ffd84d", borderWidth: 1 },
            { label: "Ideal", data: keys.map((k) => TIERS[k].ideal), backgroundColor: "rgba(62,230,160,0.25)", borderColor: "#3ee6a0", borderWidth: 1 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: "bottom" } },
          scales: {
            x: { ticks: { font: { size: 10 }, maxRotation: 40 } },
            y: { beginAtZero: true, grid: { color: "rgba(255,255,255,0.06)" } },
          },
        },
      });
    }

    destroyChart("chart-detail-vs");
    const vEl = document.getElementById("chart-detail-vs");
    if (vEl) {
      CHARTS["chart-detail-vs"] = new Chart(vEl, {
        type: "radar",
        data: {
          labels: ["GPU memory", "CPU", "RAM", "Storage", "Battery", "Portability"],
          datasets: laptops.map((l) => ({
            label: l.shortName,
            data: [l._parts.gpuMemoryGB, l._parts.cpuCores, l._parts.ramGB, l._parts.storageGB, l._batteryScore, l._portabilityScore],
            borderColor: l.id === laptop.id ? l._color : l._color + "55",
            backgroundColor: l.id === laptop.id ? l._color + "33" : "transparent",
            borderWidth: l.id === laptop.id ? 3 : 1,
            pointBackgroundColor: l._color,
            pointRadius: l.id === laptop.id ? 3 : 1,
          })),
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } } },
          scales: {
            r: {
              min: 0,
              max: 100,
              ticks: { display: false, backdropColor: "transparent" },
              grid: { color: "rgba(255,255,255,0.08)" },
              angleLines: { color: "rgba(255,255,255,0.08)" },
              pointLabels: { color: "#d6d6e8", font: { size: 11 } },
            },
          },
        },
      });
    }
  }

  function closeDetail() {
    destroyChart("chart-detail-tiers");
    destroyChart("chart-detail-vs");
    const el = document.getElementById("detail");
    el.hidden = true;
    el.innerHTML = "";
    const fs = document.getElementById("swipe-fs");
    if (fs.hidden) document.body.style.overflow = "";
  }

  function bindGlobal() {
    document.querySelectorAll(".chip[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        formFilter = btn.dataset.filter;
        applyFilter();
      });
    });
    document.getElementById("btn-fullscreen").addEventListener("click", openFullscreen);

    document.body.addEventListener("click", (e) => {
      const open = e.target.closest("[data-open]");
      if (open && !e.target.closest("a")) {
        openDetail(open.dataset.open);
      }
    });
    document.body.addEventListener("keydown", (e) => {
      const open = e.target.closest("[data-open]");
      if (open && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        openDetail(open.dataset.open);
      }
    });

    document.getElementById("compare-table").addEventListener("click", (e) => {
      const th = e.target.closest("th[data-sort]");
      if (!th) return;
      e.stopPropagation();
      const key = th.dataset.sort;
      if (sortState.key === key) sortState.dir = sortState.dir === "asc" ? "desc" : "asc";
      else {
        sortState.key = key;
        sortState.dir = key === "name" || key === "cpu" || key === "gpu" || key === "wifi" ? "asc" : "desc";
        if (key === "rank" || key === "price" || key === "weight") sortState.dir = "asc";
      }
      renderTable();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!document.getElementById("detail").hidden) closeDetail();
        else if (!document.getElementById("swipe-fs").hidden) closeFullscreen();
        return;
      }
      if (e.target.matches("input, textarea, select")) return;
      if (e.target.closest(".top5-gallery")) return;
      if (e.key === "ArrowRight") goShowcase(1);
      if (e.key === "ArrowLeft") goShowcase(-1);
    });
  }


  const TOP5_URL = "./top5.json";
  const TOP5_COLORS = ["#3df0ff", "#7dff6b", "#b56bff", "#ff8a3d", "#ffd84d", "#ff5ea8", "#6bb8ff", "#e8c547"];
  let top5Picks = [];

  function top5ValueRaw(laptop) {
    return (laptop._aiScore != null && laptop._price) ? laptop._aiScore / (laptop._price / 1000) : null;
  }

  function top5MaxValue(list) {
    const vals = (list || top5Picks).map((p) => top5ValueRaw(p.laptop || p)).filter((v) => v != null);
    return vals.length ? Math.max.apply(null, vals) : null;
  }

  function top5StatParts(laptop) {
    const m = laptop._metrics || {};
    const value = top5ValueRaw(laptop);
    const maxValue = top5MaxValue();
    return [
      { key: "score", label: "AI score", raw: laptop._aiScore, norm: laptop._aiScore, format: laptop._aiScore == null ? "N/A" : String(laptop._aiScore) },
      { key: "vram", label: "VRAM / unified", raw: m.gpuMemoryGB, norm: laptop._parts && laptop._parts.gpuMemoryGB, format: m.gpuMemoryGB == null ? "N/A" : formatGb(m.gpuMemoryGB) },
      { key: "ram", label: "RAM", raw: m.ramGB, norm: laptop._parts && laptop._parts.ramGB, format: m.ramGB == null ? "N/A" : formatGb(m.ramGB) },
      { key: "cpu", label: "CPU cores", raw: m.cpuCores, norm: laptop._parts && laptop._parts.cpuCores, format: m.cpuCores == null ? "N/A" : String(m.cpuCores) },
      { key: "storage", label: "Storage", raw: m.storageGB, norm: laptop._parts && laptop._parts.storageGB, format: m.storageGB == null ? "N/A" : formatGb(m.storageGB) },
      { key: "npu", label: "NPU TOPS", raw: m.npuTops, norm: laptop._parts && laptop._parts.npuTops, format: m.npuTops == null ? "N/A" : String(m.npuTops) },
      { key: "value", label: "Value (score / $1k)", raw: value, norm: value == null || !maxValue ? null : 100 * value / maxValue, format: value == null ? "N/A" : value.toFixed(1) },
    ];
  }

  function renderTop5Gallery(pick) {
    const photos = pick.photos || [];
    if (!photos.length) {
      return `<div class="top5-gallery"><p class="ph-label">No product photo found</p></div>`;
    }
    const slides = photos.map((ph, i) => `
      <div class="top5-slide" data-slide="${i}">
        <img src="${escapeHtml(ph.src)}" alt="${escapeHtml(ph.alt || pick.id)}" onerror="window.__imgFallback(this)" />
      </div>`).join("");
    const dots = photos.map((ph, i) => `<button type="button" class="${i === 0 ? "on" : ""}" data-top5-dot="${i}" aria-label="Photo ${i + 1} of ${photos.length}"></button>`).join("");
    return `
      <div class="top5-gallery" data-top5-gal="${escapeHtml(pick.id)}">
        <div class="top5-track">${slides}</div>
        <button type="button" class="top5-gal-btn prev" data-top5-step="-1" aria-label="Previous photo">‹</button>
        <button type="button" class="top5-gal-btn next" data-top5-step="1" aria-label="Next photo">›</button>
        <div class="top5-dots" role="tablist" aria-label="Product photos">${dots}</div>
      </div>
      <p class="top5-photo-src">${photos.length} photos · ${escapeHtml(pick.photoSource || "")}</p>`;
  }

  function bindTop5Gallery(gal) {
    const track = gal.querySelector(".top5-track");
    if (!track) return;
    function currentIndex() {
      const w = track.clientWidth || 1;
      return Math.round(track.scrollLeft / w);
    }
    function go(i, smooth) {
      const n = track.querySelectorAll(".top5-slide").length;
      if (!n) return;
      const idx = ((i % n) + n) % n;
      track.scrollTo({ left: idx * track.clientWidth, behavior: smooth ? "smooth" : "instant" });
      gal.querySelectorAll(".top5-dots button").forEach((b, j) => b.classList.toggle("on", j === idx));
    }
    gal.addEventListener("click", (e) => {
      const step = e.target.closest("[data-top5-step]");
      if (step) {
        e.preventDefault();
        go(currentIndex() + Number(step.dataset.top5Step), true);
        return;
      }
      const dot = e.target.closest("[data-top5-dot]");
      if (dot) {
        e.preventDefault();
        go(Number(dot.dataset.top5Dot), true);
      }
    });
    track.addEventListener("scroll", () => {
      const idx = currentIndex();
      gal.querySelectorAll(".top5-dots button").forEach((b, j) => b.classList.toggle("on", j === idx));
    }, { passive: true });
  }

  function renderTop5CardChart(canvasId, laptop, color) {
    if (!window.Chart) return;
    const stats = top5StatParts(laptop).filter((s) => s.norm != null);
    destroyChart(canvasId);
    const el = document.getElementById(canvasId);
    if (!el) return;
    CHARTS[canvasId] = new Chart(el, {
      type: "bar",
      data: {
        labels: stats.map((s) => s.label),
        datasets: [{
          label: laptop.shortName,
          data: stats.map((s) => Math.round(s.norm)),
          backgroundColor: (color || laptop._color || "#3df0ff") + "cc",
          borderColor: color || laptop._color || "#3df0ff",
          borderWidth: 1.5,
          borderRadius: 8,
        }],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label(ctx) {
                const s = stats[ctx.dataIndex];
                return s ? `${s.label}: ${s.format} (normalized ${Math.round(s.norm)})` : "";
              },
            },
          },
        },
        scales: {
          x: { min: 0, max: 100, title: { display: true, text: "Normalized 0–100" }, grid: { color: "rgba(255,255,255,0.06)" } },
          y: { ticks: { autoSkip: false, font: { size: 11 } } },
        },
      },
    });
  }

  function renderTop5Compare(picks) {
    if (!window.Chart) return;
    const labels = ["AI score", "VRAM / unified", "RAM", "CPU cores", "Storage", "NPU TOPS", "Value"];
    const keys = ["score", "vram", "ram", "cpu", "storage", "npu", "value"];
    destroyChart("chart-top5-compare");
    const el = document.getElementById("chart-top5-compare");
    if (!el) return;
    CHARTS["chart-top5-compare"] = new Chart(el, {
      type: "bar",
      data: {
        labels,
        datasets: picks.map((p) => {
          const stats = top5StatParts(p.laptop);
          const byKey = Object.fromEntries(stats.map((s) => [s.key, s]));
          return {
            label: p.laptop.shortName,
            data: keys.map((k) => {
              const s = byKey[k];
              return s && s.norm != null ? Math.round(s.norm) : null;
            }),
            backgroundColor: (p.color || p.laptop._color || "#3df0ff") + "cc",
            borderColor: p.color || p.laptop._color || "#3df0ff",
            borderWidth: 1.5,
            borderRadius: 6,
          };
        }),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom", labels: { boxWidth: 12, padding: 10 } },
          tooltip: {
            callbacks: {
              label(ctx) {
                const p = picks[ctx.datasetIndex];
                const s = top5StatParts(p.laptop).find((x) => x.key === keys[ctx.dataIndex]);
                if (!s) return p.laptop.shortName;
                return `${p.laptop.shortName}: ${s.format}${s.norm == null ? "" : " (norm " + Math.round(s.norm) + ")"}`;
              },
            },
          },
        },
        scales: {
          x: { ticks: { autoSkip: false, maxRotation: 40, minRotation: 0, font: { size: 10 } }, grid: { display: false } },
          y: { min: 0, max: 100, title: { display: true, text: "Normalized 0–100" }, grid: { color: "rgba(255,255,255,0.06)" } },
        },
      },
    });

    const table = document.getElementById("top5-table");
    if (!table) return;
    const head = `<thead><tr><th>Rank</th><th>Machine</th><th>Price</th>${labels.map((l) => `<th>${escapeHtml(l)}</th>`).join("")}</tr></thead>`;
    const body = picks.map((p) => {
      const stats = top5StatParts(p.laptop);
      const byKey = Object.fromEntries(stats.map((s) => [s.key, s]));
      const pr = priceHtml(p.laptop);
      return `<tr>
        <td>${p.featuredHero || p.officialHp ? "HP.com" : p.caseyPick ? "Casey's pick" : p.rank}</td>
        <td><strong>${escapeHtml(p.laptop.shortName)}</strong><div class="muted">${escapeHtml(p.role || "")}</div></td>
        <td>${pr.main}${pr.meta}</td>
        ${keys.map((k) => `<td class="${byKey[k] && byKey[k].raw == null ? "cell-unknown" : ""}">${escapeHtml(byKey[k] ? byKey[k].format : "N/A")}</td>`).join("")}
      </tr>`;
    }).join("");
    table.innerHTML = head + `<tbody>${body}</tbody>`;
  }


  function renderFeaturedHero(pick) {
    const host = document.getElementById("featured-hero");
    if (!host) return;
    if (!pick || !pick.laptop) {
      host.innerHTML = "<p class='section-lead'>The official HP.com listing could not be loaded.</p>";
      return;
    }
    const l = pick.laptop;
    const pr = priceHtml(l);
    const canvasId = "chart-featured-" + l.id;
    const amazon = (typeof allLaptops !== "undefined" ? allLaptops : []).find((x) => x.id === "hp-17z-7530u-amazon");
    const amazonPrice = amazon && amazon._price != null ? formatMoney(amazon._price, amazon.currency) : "$1,099.99";
    host.innerHTML = `
      <article class="top5-card featured-hero" id="featured-${escapeHtml(l.id)}">
        <div class="top5-card-head">
          <span class="top5-rank casey" style="background:#e8c547;color:#140418;box-shadow:0 0 12px #e8c547aa">Official HP.com</span>
          <div>
            <h3>${escapeHtml(l.name)}</h3>
          </div>
        </div>
        <div style="margin-bottom:0.75rem">${flagPills(l)}</div>
        <p class="top5-reason">${escapeHtml(pick.reason || "")}</p>
        <div class="card-footer" style="margin-bottom:0.85rem">
          <div class="price-block">
            <span class="price">${pr.main}</span>
            ${pr.meta}
          </div>
          <div style="display:flex;gap:.5rem;flex-wrap:wrap">
            <button type="button" class="btn btn-ghost" data-open="${escapeHtml(l.id)}">Full specs</button>
            ${buyButton(l, "HP.com product page")}
          </div>
        </div>
        <div class="top5-grid">
          <div>${renderTop5Gallery(pick)}</div>
          <div class="top5-stats">
            <div class="chart-wrap"><canvas id="${canvasId}"></canvas></div>
          </div>
        </div>
        <aside class="featured-compare">
          <h3>Price vs the Amazon listing Casey sent</h3>
          <p><strong>HP.com today:</strong> ${pr.main} for this official 17-cp3077nr SKU — Ryzen 5 7530U, 8GB DDR4, 128GB SSD, 17.3-inch HD+ BrightView touch, Windows 11 Home. Out of stock on Nov 30, 2026. Link: hp.com/us-en/shop/pdp/hp-laptop-17-cp3077nr.</p>
          <p><strong>Amazon (B0HN71CW6S):</strong> ${amazonPrice} on Nov 30 for a third-party listing of the same 17-cp3000-series touchscreen 7530U, advertised as 32GB / 1TB and Windows 11 Pro. HP’s official maximum RAM for this series is 16GB, so that 32GB figure is a seller upgrade or a listing error above what HP supports.</p>
          <p>The 17z-cp300 configurator on HP.com returned 404 on Nov 30, so a live official price for a touchscreen + 16GB (HP’s maximum) + 1TB build could not be confirmed.</p>
        </aside>
        <p class="featured-notes"><strong>Honest notes:</strong> no NVIDIA CUDA (integrated Radeon only), so this is not a LoRA-training machine; the panel is a low-res 1600×900 glossy BrightView touchscreen (250 nits, 60% NTSC); and HP’s official memory ceiling is 16GB, not 32GB.</p>
      </article>`;
    host.querySelectorAll(".top5-gallery").forEach(bindTop5Gallery);
    renderTop5CardChart(canvasId, l, pick.color || "#e8c547");
  }

  function renderTop5() {
    const host = document.getElementById("top5-cards");
    if (!host) return;
    if (!top5Picks.length) {
      host.innerHTML = "<p class='section-lead'>Top Laptops recommendations could not be loaded.</p>";
      return;
    }
    const cardPicks = top5Picks.filter((p) => !p.featuredHero);
    host.innerHTML = cardPicks.map((p) => {
      const l = p.laptop;
      const pr = priceHtml(l);
      const canvasId = "chart-top5-" + l.id;
      return `
        <article class="top5-card" id="top5-${escapeHtml(l.id)}">
          <div class="top5-card-head">
            <span class="top5-rank${p.caseyPick ? " casey" : ""}">${p.caseyPick ? "Casey's pick" : "#" + p.rank}</span>
            <div>
              ${p.caseyPick && (p.role || "").toLowerCase() === "casey's pick" ? "" : `<p class="top5-role">${escapeHtml(p.role || "")}</p>`}
              <h3>${escapeHtml(l.name)}</h3>
            </div>
          </div>
          <p class="top5-reason">${escapeHtml(p.reason)}</p>
          <div class="card-footer" style="margin-bottom:0.85rem">
            <div class="price-block">
              <span class="price">${pr.main}</span>
              ${pr.meta}
            </div>
            <div style="display:flex;gap:.5rem;flex-wrap:wrap">
              <button type="button" class="btn btn-ghost" data-open="${escapeHtml(l.id)}">Full specs</button>
              ${buyButton(l)}
            </div>
          </div>
          <div class="top5-grid">
            <div>${renderTop5Gallery(p)}</div>
            <div class="top5-stats">
              <div class="chart-wrap"><canvas id="${canvasId}"></canvas></div>
            </div>
          </div>
        </article>`;
    }).join("");
    host.querySelectorAll(".top5-gallery").forEach(bindTop5Gallery);
    cardPicks.forEach((p) => renderTop5CardChart("chart-top5-" + p.laptop.id, p.laptop, p.color));
    renderTop5Compare(top5Picks);
    if (location.hash === "#top5" || location.hash.startsWith("#top5-")) {
      const el = document.getElementById(location.hash.slice(1));
      if (el) el.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }

  async function loadTop5() {
    const res = await fetch(TOP5_URL, { cache: "no-store" });
    if (!res.ok) throw new Error("Failed to load top5.json (" + res.status + ")");
    const rows = await res.json();
    top5Picks = (Array.isArray(rows) ? rows : []).map((row) => {
      const laptop = allLaptops.find((l) => l.id === row.id);
      if (!laptop) return null;
      const color = row.officialHp || row.featuredHero
        ? "#e8c547"
        : TOP5_COLORS[Math.max(0, (row.rank || 1) - 1) % TOP5_COLORS.length];
      return { ...row, laptop, color };
    }).filter(Boolean).sort((a, b) => a.rank - b.rank);
    const hero = top5Picks.find((p) => p.featuredHero);
    if (hero) renderFeaturedHero(hero);
    renderTop5();
  }

  window.__imgFallback = function (img) {
    const ph = document.createElement("div");
    ph.className = "ph-photo";
    ph.innerHTML = '<div class="ph-screen">Photo unavailable</div><div class="ph-base"></div><p class="ph-label">Image failed to load — placeholder shown</p>';
    img.replaceWith(ph);
  };

  async function init() {
    renderTiers();
    try {
      const res = await fetch(DATA_URL, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load laptops.json (" + res.status + ")");
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error("laptops.json must be a JSON array");
      allLaptops = assignRanks(enrich(data));
      laptops = allLaptops;
    } catch (err) {
      document.getElementById("reco-grid").innerHTML = `<p class="section-lead">Could not load machine data. Serve this folder over HTTP (for example <code>python3 -m http.server</code>) so <code>laptops.json</code> can be fetched. ${escapeHtml(err.message)}</p>`;
      return;
    }
    renderShortlist();
    bindGlobal();
    applyFilter();
    try {
      await loadTop5();
    } catch (err) {
      const host = document.getElementById("top5-cards");
      if (host) host.innerHTML = `<p class="section-lead">Could not load the Top Laptops tab. ${escapeHtml(err.message)}</p>`;
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

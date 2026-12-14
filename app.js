// =========================================================================
// NVIDIA SILICON EXPLORER — APPLICATION CONTROLLER
// =========================================================================

let activeView = 'inspector';     // 'inspector' | 'matrix' | 'compare'
let activeGen = 'blackwell';      // 'blackwell' | 'ada_hopper' | 'ampere'
let selectedDieId = 'GB202';
let selectedSkuId = 'rtx-5090';
let segmentFilter = 'all';
let overlayMode = 'own';          // 'own' | 'cuda' | 'bw' | 'fp4' | 'fp8' | 'tdp' | 'price'
let sparsityMode = 'dense';       // 'dense' | 'sparse'
let matrixScope = 'active';       // 'active' | 'all'
let matrixSearch = '';
let scatterDefects = false;
let defectSeed = 1;

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getDiesByGen(gen) {
  return DIES.filter((d) => d.gen === gen);
}

function getDie(id) {
  return DIES.find((d) => d.id === id) || DIES[0];
}

function fmtBw(bw) {
  if (bw >= 1000) return `${(bw / 1000).toFixed(bw % 1000 === 0 ? 1 : 2)} TB/s`;
  return `${bw} GB/s`;
}

function fmtTflops(val) {
  if (val === null || val === undefined) return 'N/A';
  if (val >= 10000) return `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)} PF`;
  return `${val.toLocaleString()} TF`;
}

function getActiveSku(die) {
  if (selectedSkuId === 'FULL') {
    const ref = die.products[0];
    return {
      id: 'FULL',
      name: `Full ${die.id} Silicon (Uncut)`,
      segment: 'Reference',
      sms: die.maxSm,
      bus: die.maxBus,
      busShort: die.busLabel,
      activeMc: die.mcCount,
      vram: die.busLabel,
      bwGBs: ref.bwGBs,
      fp4Dense: ref.fp4Dense,
      fp4Sparse: ref.fp4Sparse,
      fp8Dense: ref.fp8Dense,
      fp8Sparse: ref.fp8Sparse,
      legacyTensor: ref.legacyTensor || null,
      tdpW: ref.tdpW,
      tdpLabel: `Up to ${ref.tdpLabel}`,
      msrpPrice: ref.msrpPrice,
      msrpLabel: 'Physical die reference',
      oemLabel: `${die.node} · ${die.archLabel}`,
      fullDie: true,
      note: `Uncut physical silicon maximum for ${die.id} (${die.archLabel}, ${die.node}): ${die.gpcSmCounts.length} GPCs totaling ${die.maxSm} SMs (${die.maxCuda.toLocaleString()} FP32 CUDA cores at ${die.cudaPerSm} cores/SM).`
    };
  }
  const match = die.products.find((p) => p.id === selectedSkuId);
  return match || die.products[0];
}

function computeWaferGrid(dieW, dieH) {
  const R = 147;
  const kerf = 0.2;
  const stepX = dieW + kerf;
  const stepY = dieH + kerf;
  const cols = Math.ceil((2 * R) / stepX);
  const rows = Math.ceil((2 * R) / stepY);
  const rects = [];
  for (let r = -Math.floor(rows / 2); r <= Math.floor(rows / 2); r++) {
    for (let c = -Math.floor(cols / 2); c <= Math.floor(cols / 2); c++) {
      const x = c * stepX - dieW / 2;
      const y = r * stepY - dieH / 2;
      const corners = [
        [x, y],
        [x + dieW, y],
        [x, y + dieH],
        [x + dieW, y + dieH]
      ];
      if (corners.every(([cx, cy]) => cx * cx + cy * cy <= R * R)) {
        rects.push({ x, y, w: dieW, h: dieH });
      }
    }
  }
  return rects;
}

function segmentBadgeStyle(seg) {
  if (seg === 'Datacenter') {
    return 'background: color-mix(in srgb, var(--chart-6) 15%, transparent); color: var(--chart-6); border-color: color-mix(in srgb, var(--chart-6) 38%, transparent);';
  }
  if (seg === 'Workstation') {
    return 'background: color-mix(in srgb, var(--chart-1) 14%, transparent); color: var(--chart-1); border-color: color-mix(in srgb, var(--chart-1) 35%, transparent);';
  }
  if (seg === 'Desktop') {
    return 'background: color-mix(in srgb, var(--primary) 14%, transparent); color: var(--primary); border-color: color-mix(in srgb, var(--primary) 35%, transparent);';
  }
  if (seg === 'Laptop') {
    return 'background: color-mix(in srgb, var(--chart-3) 15%, transparent); color: var(--chart-3); border-color: color-mix(in srgb, var(--chart-3) 38%, transparent);';
  }
  if (seg === 'AI SoC') {
    return 'background: color-mix(in srgb, var(--success) 15%, transparent); color: var(--success); border-color: color-mix(in srgb, var(--success) 38%, transparent);';
  }
  return 'background: var(--secondary); color: var(--secondary-foreground); border-color: var(--border);';
}

function tdpAccentVar(watts) {
  if (watts >= 700) return '--error';
  if (watts >= 350) return '--warning';
  if (watts >= 180) return '--primary';
  return '--success';
}

// Theme management
function syncThemeButtons() {
  const isLight = document.documentElement.classList.contains('light');
  document.querySelectorAll('.theme-toggle-label').forEach((el) => {
    el.textContent = isLight ? 'Dark' : 'Light';
  });
}

function toggleTheme() {
  const isLight = document.documentElement.classList.toggle('light');
  try {
    localStorage.setItem('nse-theme', isLight ? 'light' : 'dark');
  } catch (e) {}
  syncThemeButtons();
}

// URL hash state sync (shareable deep links)
function applyHashState() {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return;
  const params = new URLSearchParams(raw);
  const v = params.get('view');
  if (v && ['inspector', 'matrix', 'compare'].includes(v)) activeView = v;

  const g = params.get('gen');
  if (g && ['blackwell', 'ada_hopper', 'ampere'].includes(g)) activeGen = g;

  const d = params.get('die');
  if (d && DIES.some((x) => x.id === d)) {
    const die = getDie(d);
    selectedDieId = die.id;
    activeGen = die.gen;
    const s = params.get('sku');
    if (s === 'FULL' || (s && die.products.some((p) => p.id === s))) {
      selectedSkuId = s;
    } else {
      selectedSkuId = die.products[0].id;
    }
  }

  const ov = params.get('overlay');
  if (ov && ['own', 'cuda', 'bw', 'fp4', 'fp8', 'tdp', 'price'].includes(ov)) overlayMode = ov;

  const sp = params.get('sparsity');
  if (sp && ['dense', 'sparse'].includes(sp)) sparsityMode = sp;

  const sc = params.get('scope');
  if (sc && ['active', 'all'].includes(sc)) matrixScope = sc;
}

function writeHashState() {
  const params = new URLSearchParams();
  params.set('view', activeView);
  if (activeView === 'inspector') {
    params.set('die', selectedDieId);
    params.set('sku', selectedSkuId);
  } else if (activeView === 'matrix') {
    params.set('gen', activeGen);
    params.set('overlay', overlayMode);
    params.set('scope', matrixScope);
  }
  if (sparsityMode !== 'dense') params.set('sparsity', sparsityMode);
  const nextHash = '#' + params.toString();
  if (window.location.hash !== nextHash) {
    try {
      history.replaceState(null, '', nextHash);
    } catch (e) {}
  }
}

function openMobileDrawer() {
  const sb = document.getElementById('app-sidebar');
  const bd = document.getElementById('mobile-backdrop');
  sb.classList.remove('hidden');
  sb.classList.add('flex');
  bd.classList.remove('hidden');
}

function closeMobileDrawer() {
  const sb = document.getElementById('app-sidebar');
  const bd = document.getElementById('mobile-backdrop');
  if (window.innerWidth < 1024) {
    sb.classList.add('hidden');
    sb.classList.remove('flex');
  }
  bd.classList.add('hidden');
}

function selectDie(dieId, skuId = null, switchToInspector = true) {
  const die = getDie(dieId);
  activeGen = die.gen;
  selectedDieId = die.id;
  if (skuId) {
    selectedSkuId = skuId;
  } else {
    const filtered = die.products.filter(
      (p) => segmentFilter === 'all' || p.segment === segmentFilter
    );
    selectedSkuId = (filtered[0] || die.products[0]).id;
  }
  if (switchToInspector) activeView = 'inspector';
  closeMobileDrawer();
  renderAll();
}

// =========================================================================
// RENDER SIDEBAR & SHARED CONTROLS
// =========================================================================
function renderSidebar() {
  document.querySelectorAll('.nav-view-btn').forEach((btn) => {
    const active = btn.dataset.view === activeView;
    btn.className = active
      ? 'nav-view-btn w-full text-left px-3 py-2 rounded-lg text-xs font-medium border border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)] flex items-center justify-between transition-colors'
      : 'nav-view-btn w-full text-left px-3 py-2 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--muted-foreground)] hover:bg-[var(--card)] hover:text-[var(--foreground)] flex items-center justify-between transition-colors';
  });

  document.querySelectorAll('.gen-btn').forEach((btn) => {
    const active = btn.dataset.gen === activeGen;
    btn.className = active
      ? 'gen-btn px-1.5 py-1.5 rounded-md text-xs font-medium bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] transition-colors text-center'
      : 'gen-btn px-1.5 py-1.5 rounded-md text-xs font-medium text-[var(--muted-foreground)] border border-transparent hover:text-[var(--foreground)] transition-colors text-center';
  });
  document.querySelectorAll('.gen-pill-mobile').forEach((btn) => {
    const active = btn.dataset.gen === activeGen;
    btn.className = active
      ? 'gen-pill-mobile px-2 py-1 rounded text-xs font-medium bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)]'
      : 'gen-pill-mobile px-2 py-1 rounded text-xs font-medium text-[var(--muted-foreground)] border border-transparent';
  });

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    const active = btn.dataset.segment === segmentFilter;
    btn.className = active
      ? 'seg-btn px-2 py-1 rounded text-xs font-medium border border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)] transition-colors'
      : 'seg-btn px-2 py-1 rounded text-xs font-medium border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors';
  });

  document.querySelectorAll('.sparsity-btn').forEach((btn) => {
    const active = btn.dataset.sparsity === sparsityMode;
    btn.className = active
      ? 'sparsity-btn px-2 py-1 rounded text-xs font-medium bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] transition-colors'
      : 'sparsity-btn px-2 py-1 rounded text-xs font-medium text-[var(--muted-foreground)] border border-transparent hover:text-[var(--foreground)] transition-colors';
  });

  const genDies = getDiesByGen(activeGen);
  const genLabels = {
    blackwell: 'Blackwell Dies',
    ada_hopper: 'Hopper & Ada Dies',
    ampere: 'Ampere Dies'
  };
  document.getElementById('sidebar-dies-heading').textContent = genLabels[activeGen];
  document.getElementById('sidebar-dies-count').textContent = `${genDies.length} dies`;

  const groups = ['Datacenter', 'Consumer & Workstation', 'AI SoC'];
  const treeHtml = groups
    .map((grp) => {
      const items = genDies.filter((d) => d.group === grp);
      if (items.length === 0) return '';
      return `
        <div class="space-y-1">
          <div class="text-xs text-[var(--muted-foreground)] px-1 font-medium">${grp}</div>
          <div class="space-y-1">
            ${items
              .map((die) => {
                const isSel = activeView === 'inspector' && die.id === selectedDieId;
                const matchCount = die.products.filter(
                  (p) => segmentFilter === 'all' || p.segment === segmentFilter
                ).length;
                const dimmed = segmentFilter !== 'all' && matchCount === 0;
                const areaShort = die.layout === 'dual' ? '2×800' : `${Math.round(die.area)}`;
                return `
                  <button
                    type="button"
                    data-die="${die.id}"
                    class="sidebar-die-btn w-full text-left px-2.5 py-2 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                      isSel
                        ? 'border-[var(--primary)] bg-[var(--card)] text-[var(--foreground)]'
                        : 'border-transparent hover:bg-[var(--card)] text-[var(--foreground)]'
                    } ${dimmed ? 'opacity-40' : ''}"
                  >
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background-color: var(${die.colorVar});"></span>
                      <div class="min-w-0">
                        <div class="font-mono text-xs font-semibold leading-tight">${die.id}</div>
                        <div class="text-xs text-[var(--muted-foreground)] font-mono leading-tight tabular-nums">${areaShort} mm² · ${die.maxSm} SM</div>
                      </div>
                    </div>
                    <span class="text-xs font-mono px-1.5 py-0.5 rounded bg-[var(--content)] border border-[var(--card-border)] text-[var(--muted-foreground)] shrink-0 tabular-nums">
                      ${die.products.length}
                    </span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    })
    .join('');

  const treeEl = document.getElementById('sidebar-die-tree');
  treeEl.innerHTML = treeHtml;
  treeEl.querySelectorAll('.sidebar-die-btn').forEach((btn) => {
    btn.addEventListener('click', () => selectDie(btn.dataset.die, null, true));
  });
}

// =========================================================================
// RENDER VIEW 1: SILICON INSPECTOR
// =========================================================================
function renderScaleStrip() {
  const genDies = getDiesByGen(activeGen);
  const container = document.getElementById('die-scale-strip');

  const genInfo = {
    blackwell: {
      title: 'Blackwell (GB) — Physical Silicon Scale',
      sub: 'Dual-die GB100/GB110 (CoWoS-L 4NP), monolithic GB202–GB207 (4N, no GB204), and 3nm 2.5D GB10.',
      note: 'GB110 (~1,600 mm²) = 10.7× GB207'
    },
    ada_hopper: {
      title: 'Hopper & Ada Lovelace (GH / AD) — Physical Silicon Scale',
      sub: 'Reticle-limit monolithic GH100 (814 mm²) plus consumer/workstation AD102–AD107 (TSMC 4N, no AD105).',
      note: 'GH100 (814 mm²) = 5.6× AD107'
    },
    ampere: {
      title: 'Ampere (GA) — Physical Silicon Scale',
      sub: 'TSMC 7nm datacenter GA100 (826 mm², 64 CUDA/SM) plus Samsung 8N consumer/workstation GA102–GA107 (128 CUDA/SM).',
      note: 'GA100 (826 mm²) = 4.1× GA107'
    }
  }[activeGen];

  document.getElementById('inspector-gen-title').textContent = genInfo.title;
  document.getElementById('inspector-gen-subtitle').textContent = genInfo.sub;
  document.getElementById('inspector-scale-note').textContent = genInfo.note;

  container.className =
    genDies.length >= 7
      ? 'grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5 items-stretch pt-1'
      : 'grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5 items-stretch pt-1';

  const refSingleArea = 826;
  const maxSingleH = 70;

  container.innerHTML = genDies
    .map((die) => {
      const isSelected = die.id === selectedDieId;
      const scale = Math.sqrt(die.singleDieArea / refSingleArea);
      const hPx = Math.max(28, Math.round(maxSingleH * scale));
      const wPx = Math.max(26, Math.round(hPx * (die.dieW / die.dieH)));
      const waferDies = computeWaferGrid(die.dieW, die.dieH).length;
      const matching = die.products.filter(
        (p) => segmentFilter === 'all' || p.segment === segmentFilter
      );
      const dimmed = segmentFilter !== 'all' && matching.length === 0;

      let visualBox = '';
      if (die.layout === 'dual') {
        const halfW = Math.round(wPx * 0.72);
        const halfH = Math.round(hPx * 0.88);
        visualBox = `
          <div class="flex items-center gap-0.5">
            <div class="rounded-[2px] border flex items-center justify-center" style="width:${halfW}px;height:${halfH}px;background:color-mix(in srgb, var(${die.colorVar}) 18%, var(--card));border-color:var(${die.colorVar});">
              <span class="text-xs font-mono font-semibold tabular-nums" style="color:var(${die.colorVar});">80</span>
            </div>
            <div class="w-1 rounded-full" style="height:${Math.round(halfH * 0.6)}px;background:var(${die.colorVar});opacity:0.65;"></div>
            <div class="rounded-[2px] border flex items-center justify-center" style="width:${halfW}px;height:${halfH}px;background:color-mix(in srgb, var(${die.colorVar}) 18%, var(--card));border-color:var(${die.colorVar});">
              <span class="text-xs font-mono font-semibold tabular-nums" style="color:var(${die.colorVar});">80</span>
            </div>
          </div>
        `;
      } else if (die.layout === 'soc') {
        const cpuW = Math.max(24, Math.round(wPx * 0.92));
        visualBox = `
          <div class="flex items-center gap-0.5 p-1 rounded border border-dashed border-[var(--border)] bg-[var(--card)]">
            <div class="rounded-[2px] border border-[var(--muted-foreground)] flex items-center justify-center bg-[var(--content)]" style="width:${cpuW}px;height:${hPx}px;">
              <span class="text-xs font-mono text-[var(--muted-foreground)]">CPU</span>
            </div>
            <div class="rounded-[2px] border flex items-center justify-center" style="width:${wPx}px;height:${hPx}px;background:color-mix(in srgb, var(${die.colorVar}) 18%, var(--card));border-color:var(${die.colorVar});">
              <span class="text-xs font-mono font-semibold tabular-nums" style="color:var(${die.colorVar});">48</span>
            </div>
          </div>
        `;
      } else {
        visualBox = `
          <div class="rounded-[2px] border flex items-center justify-center" style="width:${wPx}px;height:${hPx}px;background:color-mix(in srgb, var(${die.colorVar}) 18%, var(--card));border-color:var(${die.colorVar});">
            <span class="text-xs font-mono font-semibold tabular-nums" style="color:var(${die.colorVar});">${die.maxSm}</span>
          </div>
        `;
      }

      const waferSummary =
        die.layout === 'dual'
          ? `~${Math.floor(waferDies / 2)} pkg`
          : `~${waferDies} dies`;
      const areaText =
        die.layout === 'dual'
          ? '2×800'
          : die.layout === 'soc'
            ? '~174*'
            : `${Math.round(die.area)}`;
      const busShortLabel =
        die.layout === 'dual'
          ? 'Dual-Die'
          : die.layout === 'mono-hbm'
            ? '6× HBM'
            : die.layout === 'soc'
              ? '3nm SoC'
              : `${die.maxBus}-bit`;

      return `
        <button
          type="button"
          data-die="${die.id}"
          class="die-select-btn h-full text-left rounded-lg p-2.5 border transition-all flex flex-col justify-between gap-2 min-w-0 bg-[var(--content)] ${
            isSelected
              ? 'border-[var(--primary)] die-chip-selected'
              : 'border-[var(--card-border)] hover:border-[var(--muted-foreground)]'
          } ${dimmed ? 'opacity-40' : ''}"
        >
          <div class="w-full space-y-0.5">
            <div class="font-mono font-semibold text-xs sm:text-sm text-[var(--foreground)] leading-tight">${die.id}</div>
            <div class="text-xs font-mono text-[var(--muted-foreground)] tabular-nums leading-tight whitespace-nowrap">${areaText} mm²</div>
          </div>
          <div class="w-full flex items-center justify-center" style="height: ${maxSingleH + 8}px;">
            ${visualBox}
          </div>
          <div class="w-full pt-1.5 border-t border-[var(--card-border)] space-y-0.5 text-xs">
            <div class="font-mono text-[var(--foreground)] tabular-nums leading-tight whitespace-nowrap">${waferSummary}</div>
            <div class="text-[var(--muted-foreground)] leading-tight whitespace-nowrap">${busShortLabel}</div>
          </div>
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('.die-select-btn').forEach((btn) => {
    btn.addEventListener('click', () => selectDie(btn.dataset.die, null, true));
  });
}

function getDisabledSmSet(die, activeSms) {
  const disabledCount = die.maxSm - activeSms;
  const disabled = new Set();
  if (disabledCount <= 0) return disabled;

  if (!scatterDefects) {
    if (die.layout === 'dual') {
      const halfCut = Math.floor(disabledCount / 2);
      for (let i = 0; i < halfCut; i++) {
        disabled.add(79 - i);
        disabled.add(159 - i);
      }
      if (disabledCount % 2 === 1) disabled.add(159 - halfCut);
      return disabled;
    }
    for (let i = die.maxSm - disabledCount; i < die.maxSm; i++) {
      disabled.add(i);
    }
    return disabled;
  }

  const rng = mulberry32(defectSeed * 7919 + die.maxSm * 31 + activeSms * 17);
  const totalTpcs = Math.floor(die.maxSm / 2);
  const tpcIndices = Array.from({ length: totalTpcs }, (_, i) => i);
  for (let i = tpcIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [tpcIndices[i], tpcIndices[j]] = [tpcIndices[j], tpcIndices[i]];
  }
  const pairsToDisable = Math.floor(disabledCount / 2);
  for (let k = 0; k < pairsToDisable; k++) {
    const tpc = tpcIndices[k];
    disabled.add(tpc * 2);
    disabled.add(tpc * 2 + 1);
  }
  if (disabledCount % 2 === 1) {
    disabled.add(tpcIndices[pairsToDisable] * 2);
  }
  return disabled;
}

function getDisabledMcSet(mcCount, activeMc) {
  const disabled = new Set();
  const cut = mcCount - activeMc;
  if (cut <= 0) return disabled;
  const half = Math.floor(mcCount / 2);
  const leftCut = Math.floor(cut / 2);
  const rightCut = cut - leftCut;
  for (let i = 0; i < leftCut; i++) disabled.add(half - 1 - i);
  for (let i = 0; i < rightCut; i++) disabled.add(mcCount - 1 - i);
  return disabled;
}

function buildDieDiagramHtml(die, sku) {
  const disabledSmSet = getDisabledSmSet(die, sku.sms);
  const disabledMcSet = getDisabledMcSet(die.mcCount, sku.activeMc);

  const gpcOffsets = [];
  let running = 0;
  for (const cnt of die.gpcSmCounts) {
    gpcOffsets.push(running);
    running += cnt;
  }

  const renderGpcBlock = (gIdx, smCols, tileH, shortLabel = false) => {
    const smsInGpc = die.gpcSmCounts[gIdx];
    const offset = gpcOffsets[gIdx];
    let activeInGpc = 0;
    let smTiles = '';
    for (let s = 0; s < smsInGpc; s++) {
      const globalSm = offset + s;
      const isOff = disabledSmSet.has(globalSm);
      if (!isOff) activeInGpc++;
      smTiles += `
        <div
          title="GPC ${gIdx} · SM ${globalSm} (${isOff ? 'Fused Off' : `Active — ${die.cudaPerSm} FP32 CUDA cores`})"
          class="${tileH} rounded-[2px] border transition-colors ${
            isOff ? 'sm-disabled border-[var(--card-border)]' : 'border-transparent'
          }"
          style="${isOff ? '' : `background-color: var(${die.colorVar});`}"
        ></div>
      `;
    }
    return `
      <div class="rounded-md bg-[var(--card)] border border-[var(--card-border)] p-1.5 space-y-1.5 min-w-0">
        <div class="flex items-center justify-between gap-1 text-xs font-mono text-[var(--muted-foreground)] leading-none">
          <span>${shortLabel ? 'G' : 'GPC'}${gIdx}</span>
          <span class="tabular-nums">${activeInGpc}/${smsInGpc}</span>
        </div>
        <div class="grid ${smCols} gap-1">${smTiles}</div>
      </div>
    `;
  };

  if (die.layout === 'dual') {
    const renderHbmCol = (startIdx) => {
      let html = '<div class="flex flex-col justify-between gap-1.5 shrink-0">';
      for (let i = 0; i < 4; i++) {
        const idx = startIdx + i;
        html += `
          <div
            title="HBM3e Stack ${idx} (${die.id === 'GB110' ? '36 GB 12-Hi' : '24 GB 8-Hi'})"
            class="w-10 sm:w-11 flex-1 min-h-[28px] rounded border border-[var(--border)] bg-[var(--card)] flex items-center justify-center font-mono text-xs text-[var(--muted-foreground)] select-none"
          >HBM</div>
        `;
      }
      html += '</div>';
      return html;
    };
    const die0 = [0, 1, 2, 3].map((g) => renderGpcBlock(g, 'grid-cols-5', 'h-3', true)).join('');
    const die1 = [4, 5, 6, 7].map((g) => renderGpcBlock(g, 'grid-cols-5', 'h-3', true)).join('');
    return `
      <div class="flex items-stretch gap-2 p-2.5 rounded-lg border-2 border-[var(--border)] bg-[var(--background)]">
        ${renderHbmCol(0)}
        <div class="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1.5 rounded-md border border-[var(--border)] bg-[var(--content)] min-w-0">
          <div class="sm:col-span-2 text-xs font-mono text-[var(--muted-foreground)] flex justify-between px-0.5">
            <span>Die 0 (~800 mm²)</span>
            <span>80 SMs max</span>
          </div>
          ${die0}
        </div>
        <div class="w-5 sm:w-6 shrink-0 rounded border border-dashed border-[var(--border)] flex items-center justify-center" style="background: color-mix(in srgb, var(${die.colorVar}) 14%, var(--card));" title="10 TB/s NV-HBI Chip-to-Chip Bridge">
          <span class="text-xs font-mono font-semibold" style="writing-mode: vertical-rl; transform: rotate(180deg); color: var(${die.colorVar});">10 TB/s HBI</span>
        </div>
        <div class="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1.5 rounded-md border border-[var(--border)] bg-[var(--content)] min-w-0">
          <div class="sm:col-span-2 text-xs font-mono text-[var(--muted-foreground)] flex justify-between px-0.5">
            <span>Die 1 (~800 mm²)</span>
            <span>80 SMs max</span>
          </div>
          ${die1}
        </div>
        ${renderHbmCol(4)}
      </div>
    `;
  }

  if (die.layout === 'mono-hbm') {
    const renderHbmCol = (startIdx) => {
      let html = '<div class="flex flex-col justify-between gap-2 shrink-0">';
      for (let i = 0; i < 3; i++) {
        const idx = startIdx + i;
        const isCut = disabledMcSet.has(idx);
        html += `
          <div
            title="HBM Stack ${idx} (${isCut ? `Disabled — ${sku.bus}-bit bus` : 'Active 1024-bit stack'})"
            class="w-10 sm:w-11 flex-1 min-h-[36px] rounded border flex items-center justify-center font-mono text-xs select-none ${
              isCut ? 'mc-disabled border-[var(--error)] text-[var(--error)]' : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]'
            }"
          >${isCut ? '×' : 'HBM'}</div>
        `;
      }
      html += '</div>';
      return html;
    };
    const smCols = die.gpcSmCounts[0] === 18 ? 'grid-cols-6' : 'grid-cols-4';
    const gpcs = die.gpcSmCounts.map((_, g) => renderGpcBlock(g, smCols, 'h-3.5')).join('');
    return `
      <div class="flex items-stretch gap-2 p-2.5 rounded-lg border-2 border-[var(--border)] bg-[var(--background)]">
        ${renderHbmCol(0)}
        <div class="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-2 min-w-0">${gpcs}</div>
        ${renderHbmCol(3)}
      </div>
    `;
  }

  if (die.layout === 'soc') {
    const gpuGpcs = [0, 1, 2, 3].map((g) => renderGpcBlock(g, 'grid-cols-4', 'h-4')).join('');
    return `
      <div class="space-y-2 p-2.5 rounded-lg border-2 border-[var(--border)] bg-[var(--background)]">
        <div class="flex flex-col sm:flex-row items-stretch gap-2">
          <div class="sm:w-44 shrink-0 rounded-md border border-[var(--border)] bg-[var(--card)] p-2.5 flex flex-col justify-between gap-2">
            <div class="text-xs font-mono font-semibold text-[var(--foreground)]">S-Die (MediaTek 3nm)</div>
            <div class="grid grid-cols-2 gap-1.5">
              <div class="rounded bg-[var(--content)] border border-[var(--card-border)] p-1.5 text-center">
                <div class="text-xs font-mono font-semibold text-[var(--foreground)]">10&times;</div>
                <div class="text-xs text-[var(--muted-foreground)]">X925</div>
              </div>
              <div class="rounded bg-[var(--content)] border border-[var(--card-border)] p-1.5 text-center">
                <div class="text-xs font-mono font-semibold text-[var(--foreground)]">10&times;</div>
                <div class="text-xs text-[var(--muted-foreground)]">A725</div>
              </div>
            </div>
            <div class="text-xs text-[var(--muted-foreground)]">20-core Arm v9.2 CPU</div>
          </div>
          <div class="sm:w-6 py-1 sm:py-0 shrink-0 rounded border border-dashed border-[var(--border)] flex items-center justify-center" style="background: color-mix(in srgb, var(${die.colorVar}) 14%, var(--card));">
            <span class="text-xs font-mono font-semibold sm:hidden" style="color: var(${die.colorVar});">NVLink-C2C (600 GB/s)</span>
            <span class="hidden sm:inline text-xs font-mono font-semibold" style="writing-mode: vertical-rl; transform: rotate(180deg); color: var(${die.colorVar});">NVLink-C2C</span>
          </div>
          <div class="flex-1 rounded-md border border-[var(--border)] bg-[var(--content)] p-2 space-y-2 min-w-0">
            <div class="flex items-center justify-between text-xs font-mono text-[var(--muted-foreground)]">
              <span>G-Die · GB20B (~174 mm², 3nm)</span>
              <span>${sku.sms}/${die.maxSm} SMs</span>
            </div>
            <div class="grid grid-cols-2 gap-2">${gpuGpcs}</div>
          </div>
        </div>
        <div class="rounded-md border border-[var(--card-border)] bg-[var(--card)] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--muted-foreground)]">
          <span>256-bit Coherent Unified Memory Bus (16-ch LPDDR5X)</span>
          <span class="text-[var(--foreground)] font-semibold">${sku.vram} · ${fmtBw(sku.bwGBs)}</span>
        </div>
      </div>
    `;
  }

  const halfMc = die.mcCount / 2;
  const renderMcColumn = (startIdx) => {
    let html = '<div class="flex flex-col justify-between gap-1 shrink-0">';
    for (let i = 0; i < halfMc; i++) {
      const mcIdx = startIdx + i;
      const isCut = disabledMcSet.has(mcIdx);
      html += `
        <div
          title="32-bit Memory Controller ${mcIdx} (${isCut ? 'Fused Off' : 'Active'})"
          class="w-7 sm:w-8 flex-1 min-h-[16px] rounded-sm border flex items-center justify-center font-mono text-xs select-none ${
            isCut ? 'mc-disabled border-[var(--error)] text-[var(--error)]' : 'border-[var(--border)] text-[var(--muted-foreground)] bg-[var(--card)]'
          }"
        >${isCut ? '×' : '32'}</div>
      `;
    }
    html += '</div>';
    return html;
  };

  const gpcCount = die.gpcSmCounts.length;
  const gpcCols =
    gpcCount === 12 ? 'grid-cols-3 sm:grid-cols-4' :
    gpcCount === 7  ? 'grid-cols-2 sm:grid-cols-4' :
    gpcCount === 6  ? 'grid-cols-2 sm:grid-cols-3' :
    gpcCount === 5  ? 'grid-cols-2 sm:grid-cols-5' :
    gpcCount === 3  ? 'grid-cols-3' :
                      'grid-cols-2';
  const maxPerGpc = Math.max(...die.gpcSmCounts);
  const smColsPerGpc = maxPerGpc === 10 ? 'grid-cols-5' : 'grid-cols-4';
  const tileH = gpcCount >= 12 ? 'h-3.5' : gpcCount >= 5 ? 'h-4' : 'h-6';

  const gpcs = die.gpcSmCounts.map((_, g) => renderGpcBlock(g, smColsPerGpc, tileH)).join('');
  return `
    <div class="flex items-stretch gap-2 p-2 rounded-lg border-2 border-[var(--border)] bg-[var(--background)]">
      ${renderMcColumn(0)}
      <div class="flex-1 grid ${gpcCols} gap-2 min-w-0">${gpcs}</div>
      ${renderMcColumn(halfMc)}
    </div>
  `;
}

function renderInspector() {
  renderScaleStrip();

  const die = getDie(selectedDieId);
  const sku = getActiveSku(die);
  const pct = ((sku.sms / die.maxSm) * 100).toFixed(1);
  const cuda = sku.sms * die.cudaPerSm;
  const disabledSms = die.maxSm - sku.sms;

  document.getElementById('floorplan-title').textContent = `${die.id} → ${sku.name}`;
  const badge = document.getElementById('floorplan-badge');
  badge.textContent = sku.segment;
  badge.setAttribute('style', segmentBadgeStyle(sku.segment));

  document.getElementById('floorplan-node-badge').textContent = `${die.node} · ${die.archLabel}`;
  const areaDesc =
    die.layout === 'dual'
      ? '2× ~800 mm² dual-die (~1,600 mm² total)'
      : die.layout === 'soc'
        ? '~174 mm² GPU tile + MediaTek 20-core Arm CPU'
        : `~${die.area} mm² monolithic die`;
  document.getElementById('floorplan-subtitle').textContent = `${die.tagline} · ${areaDesc}`;

  const modeBtn = document.getElementById('btn-layout-mode');
  if (disabledSms === 0) {
    modeBtn.textContent = 'Full Die (0 Fused SMs)';
    modeBtn.disabled = true;
    modeBtn.classList.add('opacity-50', 'cursor-not-allowed');
  } else {
    modeBtn.disabled = false;
    modeBtn.classList.remove('opacity-50', 'cursor-not-allowed');
    modeBtn.textContent = scatterDefects ? 'Shuffle Defect Map / Reset' : 'Simulate Defect Pattern';
  }

  document.getElementById('legend-active-dot').style.backgroundColor = `var(${die.colorVar})`;

  const fp4Val = sparsityMode === 'dense' ? sku.fp4Dense : sku.fp4Sparse;
  const fp8Val = sparsityMode === 'dense' ? sku.fp8Dense : sku.fp8Sparse;
  const modeTag = sparsityMode === 'dense' ? 'Dense' : 'Sparse 2:4';

  let tensorBody = '';
  if (fp4Val !== null) {
    tensorBody = `
      <div class="text-sm font-mono font-semibold text-[var(--foreground)] tabular-nums mt-0.5">
        FP4 ${fmtTflops(fp4Val)} <span class="text-[var(--muted-foreground)] font-normal">/</span> FP8 ${fmtTflops(fp8Val)}
      </div>
      <div class="text-xs text-[var(--muted-foreground)] mt-0.5">5th-Gen Tensor (${modeTag})</div>
    `;
  } else if (fp8Val !== null) {
    tensorBody = `
      <div class="text-sm font-mono font-semibold text-[var(--foreground)] tabular-nums mt-0.5">
        FP8 ${fmtTflops(fp8Val)} <span class="text-xs text-[var(--muted-foreground)] font-normal">&middot; FP4 N/A</span>
      </div>
      <div class="text-xs text-[var(--muted-foreground)] mt-0.5">4th-Gen Tensor (${modeTag})</div>
    `;
  } else {
    tensorBody = `
      <div class="text-sm font-mono font-semibold text-[var(--muted-foreground)] mt-0.5">
        FP4 / FP8: N/A
      </div>
      <div class="text-xs text-[var(--muted-foreground)] mt-0.5">
        ${sku.legacyTensor || '3rd-Gen Tensor (INT8/FP16)'}
      </div>
    `;
  }

  const tdpColor = tdpAccentVar(sku.tdpW);
  document.getElementById('spec-readout').innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
      <div class="rounded-lg bg-[var(--content)] border border-[var(--card-border)] p-2.5 min-w-0">
        <div class="text-xs text-[var(--muted-foreground)]">Active SMs &amp; CUDA</div>
        <div class="text-sm font-mono font-semibold text-[var(--foreground)] tabular-nums mt-0.5">
          ${sku.sms}/${die.maxSm} <span class="text-xs font-normal text-[var(--muted-foreground)]">(${pct}%)</span>
        </div>
        <div class="text-xs font-mono text-[var(--muted-foreground)] tabular-nums mt-0.5">${cuda.toLocaleString()} CUDA (${die.cudaPerSm}/SM)</div>
      </div>
      <div class="rounded-lg bg-[var(--content)] border border-[var(--card-border)] p-2.5 min-w-0">
        <div class="text-xs text-[var(--muted-foreground)]">Memory Bandwidth</div>
        <div class="text-sm font-mono font-semibold text-[var(--foreground)] tabular-nums mt-0.5">
          ${fmtBw(sku.bwGBs)}
        </div>
        <div class="text-xs mt-0.5 ${sku.busCut ? 'text-[var(--warning)] font-medium' : 'text-[var(--muted-foreground)]'}">
          ${sku.busShort}${sku.busCut ? ' cut' : ''} &middot; ${sku.vram}
        </div>
      </div>
      <div class="rounded-lg bg-[var(--content)] border border-[var(--card-border)] p-2.5 min-w-0">
        <div class="text-xs text-[var(--muted-foreground)]">Power (TDP / TGP)</div>
        <div class="text-sm font-mono font-semibold tabular-nums mt-0.5" style="color: var(${tdpColor});">
          ${sku.tdpLabel}
        </div>
        <div class="w-full h-1.5 rounded-full bg-[var(--card)] border border-[var(--card-border)] mt-1.5 overflow-hidden">
          <div class="h-full rounded-full" style="width:${Math.min(100, (sku.tdpW / 1400) * 100)}%; background-color: var(${tdpColor});"></div>
        </div>
      </div>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <div class="rounded-lg bg-[var(--content)] border border-[var(--card-border)] p-2.5 min-w-0">
        <div class="text-xs text-[var(--muted-foreground)]">Tensor Core AI Throughput (FP4 / FP8)</div>
        ${tensorBody}
      </div>
      <div class="rounded-lg bg-[var(--content)] border border-[var(--card-border)] p-2.5 min-w-0">
        <div class="text-xs text-[var(--muted-foreground)]">MSRP / OEM Tier</div>
        <div class="text-sm font-mono font-semibold text-[var(--foreground)] tabular-nums mt-0.5">
          ${sku.msrpLabel}
        </div>
        <div class="text-xs text-[var(--muted-foreground)] mt-0.5">${sku.oemLabel}</div>
      </div>
    </div>
  `;

  const isAsymmetric = new Set(die.gpcSmCounts).size > 1;
  document.getElementById('topology-label').textContent =
    die.layout === 'dual'
      ? `2 Dies × 4 GPCs × 20 SMs = 160 SMs · 8× HBM3e stacks`
      : die.layout === 'mono-hbm'
        ? `8 GPCs × ${die.gpcSmCounts[0]} SMs = ${die.maxSm} SMs · ${sku.activeMc}/6 HBM stacks (${sku.bus}-bit)`
        : die.layout === 'soc'
          ? `20-core Arm CPU + 4 GPCs × 12 SMs (48 SMs) · 256-bit LP5X`
          : isAsymmetric
            ? `7 GPCs (6×12 + 1×8 SMs) = ${die.maxSm} SMs · ${sku.activeMc}/${die.mcCount} MCs`
            : `${die.gpcSmCounts.length} GPCs × ${die.gpcSmCounts[0]} SMs = ${die.maxSm} SMs · ${sku.activeMc}/${die.mcCount} MCs`;

  document.getElementById('die-diagram').innerHTML = buildDieDiagramHtml(die, sku);
  document.getElementById('sku-note').textContent = sku.note;

  const rects = computeWaferGrid(die.dieW, die.dieH);
  const dieRectsSvg = rects
    .map(
      (r) =>
        `<rect x="${(155 + r.x).toFixed(1)}" y="${(155 + r.y).toFixed(1)}" width="${(r.w - 0.6).toFixed(1)}" height="${(r.h - 0.6).toFixed(1)}" rx="1.2" fill="var(${die.colorVar})" fill-opacity="0.72" stroke="var(--background)" stroke-width="0.6" />`
    )
    .join('');
  document.getElementById('wafer-svg-wrap').innerHTML = `
    <svg viewBox="0 0 310 310" class="w-28 h-28" role="img" aria-label="300mm wafer showing approximately ${rects.length} ${die.id} silicon dies">
      <circle cx="155" cy="155" r="150" fill="var(--card)" stroke="var(--border)" stroke-width="3" />
      <circle cx="155" cy="155" r="147" fill="none" stroke="var(--card-border)" stroke-width="1" stroke-dasharray="4 3" />
      ${dieRectsSvg}
      <path d="M 149 305 A 6 6 0 0 1 161 305" fill="var(--background)" stroke="var(--border)" stroke-width="2" />
    </svg>
  `;
  document.getElementById('wafer-count-badge').textContent =
    die.layout === 'dual'
      ? `~${rects.length} half-dies (~${Math.floor(rects.length / 2)} dual-die GPUs) / wafer`
      : die.layout === 'soc'
        ? `~${rects.length} GB20B GPU dies / 3nm wafer`
        : `~${rects.length} gross dies / 300mm wafer`;
  document.getElementById('wafer-explanation').textContent = die.waferNote;

  document.getElementById('ladder-title').textContent = `${die.id} Binning Ladder`;
  const items = [
    {
      id: 'FULL',
      name: `Full ${die.id} Silicon`,
      segment: 'Reference',
      sms: die.maxSm,
      vram: `${die.node}`,
      bwGBs: die.products[0].bwGBs,
      fp4Dense: die.products[0].fp4Dense,
      fp4Sparse: die.products[0].fp4Sparse,
      fp8Dense: die.products[0].fp8Dense,
      fp8Sparse: die.products[0].fp8Sparse,
      tdpLabel: `max ${die.products[0].tdpW} W`,
      msrpLabel: 'Uncut reference',
      fullDie: true,
      isReference: true
    },
    ...die.products
  ];

  const ladder = document.getElementById('binning-ladder');
  ladder.innerHTML = items
    .map((item) => {
      const isSelected = selectedSkuId === item.id;
      const p = (item.sms / die.maxSm) * 100;
      const c = item.sms * die.cudaPerSm;
      const dimmed =
        !item.isReference && segmentFilter !== 'all' && item.segment !== segmentFilter;
      const tFp4 = sparsityMode === 'dense' ? item.fp4Dense : item.fp4Sparse;
      const tFp8 = sparsityMode === 'dense' ? item.fp8Dense : item.fp8Sparse;
      const tensorMini = item.isReference
        ? `<span class="whitespace-nowrap">${item.vram}</span>`
        : tFp4 !== null
          ? `<span class="whitespace-nowrap">${fmtBw(item.bwGBs)}</span><span>&middot;</span><span class="whitespace-nowrap">FP4 ${fmtTflops(tFp4)}</span>`
          : tFp8 !== null
            ? `<span class="whitespace-nowrap">${fmtBw(item.bwGBs)}</span><span>&middot;</span><span class="whitespace-nowrap">FP8 ${fmtTflops(tFp8)}</span>`
            : `<span class="whitespace-nowrap">${fmtBw(item.bwGBs)}</span><span>&middot;</span><span class="whitespace-nowrap">INT8/FP16</span>`;

      return `
        <button
          type="button"
          data-sku="${item.id}"
          class="ladder-btn w-full text-left rounded-lg p-3 border transition-all space-y-2 ${
            isSelected
              ? 'border-[var(--primary)] bg-[var(--content)] die-chip-selected'
              : 'border-[var(--card-border)] bg-[var(--content)] hover:border-[var(--muted-foreground)]'
          } ${dimmed ? 'opacity-40' : ''}"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-sm font-semibold text-[var(--foreground)]">${item.name}</span>
                ${
                  item.fullDie && !item.isReference
                    ? `<span class="text-xs px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--success)] font-medium">Full Die</span>`
                    : ''
                }
                ${
                  item.busCut
                    ? `<span class="text-xs px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--warning)] font-medium">Bus Cut</span>`
                    : ''
                }
              </div>
              <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-mono text-[var(--muted-foreground)] mt-0.5 tabular-nums">
                <span class="whitespace-nowrap">${c.toLocaleString()} CUDA</span><span>&middot;</span>${tensorMini}
              </div>
            </div>
            <span class="shrink-0 text-xs px-2 py-0.5 rounded border font-medium" style="${segmentBadgeStyle(item.segment)}">
              ${item.segment}
            </span>
          </div>
          <div class="space-y-1">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
              <span class="text-[var(--foreground)] font-medium">${item.sms}/${die.maxSm} SMs (${p.toFixed(1)}%)</span>
              <span class="text-[var(--muted-foreground)]">${item.tdpLabel} &middot; ${item.msrpLabel}</span>
            </div>
            <div class="w-full h-2 rounded-full bg-[var(--card)] border border-[var(--card-border)] overflow-hidden">
              <div
                class="h-full rounded-full transition-all"
                style="width: ${p}%; background-color: var(${die.colorVar}); ${
                  item.isReference ? 'opacity: 0.45;' : ''
                }"
              ></div>
            </div>
          </div>
        </button>
      `;
    })
    .join('');

  ladder.querySelectorAll('.ladder-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedSkuId = btn.dataset.sku;
      writeHashState();
      renderInspector();
    });
  });
}

// =========================================================================
// RENDER VIEW 2: FULL LINEUP MATRIX
// =========================================================================
function renderMatrix() {
  document.querySelectorAll('.overlay-btn').forEach((btn) => {
    const active = btn.dataset.overlay === overlayMode;
    btn.className = active
      ? 'overlay-btn px-2.5 py-1.5 rounded-md text-xs font-medium bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] transition-colors'
      : 'overlay-btn px-2.5 py-1.5 rounded-md text-xs font-medium text-[var(--muted-foreground)] border border-transparent hover:text-[var(--foreground)] transition-colors';
  });
  document.querySelectorAll('.matrix-scope-btn').forEach((btn) => {
    const active = btn.dataset.scope === matrixScope;
    btn.className = active
      ? 'matrix-scope-btn px-3 py-1 rounded-md text-xs font-medium bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] transition-colors'
      : 'matrix-scope-btn px-3 py-1 rounded-md text-xs font-medium text-[var(--muted-foreground)] border border-transparent hover:text-[var(--foreground)] transition-colors';
  });

  const spWrap = document.getElementById('matrix-sparsity-wrap');
  const isTensorOverlay = overlayMode === 'fp4' || overlayMode === 'fp8';
  spWrap.classList.toggle('opacity-50', !isTensorOverlay);

  const spLabel = sparsityMode === 'dense' ? 'Dense' : 'Sparse 2:4';
  const modeDescriptions = {
    own: "Bar shows active SM % within each GPU's own physical die (harvesting efficiency). Click any row to open its Silicon Floorplan.",
    cuda: "Bar shows absolute FP32 CUDA core count relative to GB202's 24,576-core maximum across all 3 generations.",
    bw: 'Bar overlays raw peak memory bandwidth on a log scale (168 GB/s RTX 3050 6GB → 8.0 TB/s B200/GB300).',
    fp4: `Bar overlays native FP4 Tensor throughput (${spLabel}, log scale). Only Blackwell (5th-gen Tensor Cores) supports native FP4.`,
    fp8: `Bar overlays native FP8 Tensor throughput (${spLabel}, log scale). Supported on Blackwell & Hopper/Ada; Ampere has no native FP8.`,
    tdp: 'Bar overlays thermal design power (TDP/TGP) from 70 W low-profile cards up to 1,400 W liquid-cooled GB300 accelerators.',
    price: 'Bar overlays MSRP / unit pricing on a log scale ($179 RTX 3050 6GB → $65k+ B300/GB300).'
  };
  document.getElementById('matrix-mode-desc').textContent = modeDescriptions[overlayMode];

  const diesToShow = matrixScope === 'all' ? DIES : getDiesByGen(activeGen);
  const q = matrixSearch.trim().toLowerCase();

  const maxGlobalCuda = 24576;
  const maxGlobalTdp = 1400;
  const logScale = (val, minV, maxV) =>
    Math.max(5, Math.min(100, ((Math.log10(Math.max(minV, val)) - Math.log10(minV)) / (Math.log10(maxV) - Math.log10(minV))) * 100));

  let totalMatches = 0;
  const html = diesToShow
    .map((die) => {
      const visible = die.products.filter((p) => {
        if (segmentFilter !== 'all' && p.segment !== segmentFilter) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          die.id.toLowerCase().includes(q) ||
          p.vram.toLowerCase().includes(q) ||
          p.segment.toLowerCase().includes(q)
        );
      });
      if (visible.length === 0) return '';
      totalMatches += visible.length;

      const rows = visible
        .map((p) => {
          const ownPct = (p.sms / die.maxSm) * 100;
          const cuda = p.sms * die.cudaPerSm;
          const fp4 = sparsityMode === 'dense' ? p.fp4Dense : p.fp4Sparse;
          const fp8 = sparsityMode === 'dense' ? p.fp8Dense : p.fp8Sparse;

          let barPct = ownPct;
          let barColorVar = die.colorVar;
          let barLeft = `${p.sms}/${die.maxSm} SMs`;
          let barRight = `${ownPct.toFixed(1)}% of ${die.id}`;
          let isNaBar = false;

          if (overlayMode === 'cuda') {
            barPct = (cuda / maxGlobalCuda) * 100;
            barLeft = `${cuda.toLocaleString()} CUDA`;
            barRight = `${barPct.toFixed(1)}% of GB202`;
          } else if (overlayMode === 'bw') {
            barPct = logScale(p.bwGBs, 150, 9000);
            barLeft = fmtBw(p.bwGBs);
            barRight = `${p.busShort} (log)`;
          } else if (overlayMode === 'fp4') {
            if (fp4 === null) {
              isNaBar = true;
              barPct = 0;
              barLeft = 'No native FP4';
              barRight = die.gen === 'ada_hopper' ? 'Hopper/Ada (FP8 max)' : 'Ampere (INT8/FP16)';
            } else {
              barPct = logScale(fp4, 150, 22000);
              barLeft = `${fmtTflops(fp4)} FP4`;
              barRight = `${spLabel} (log)`;
            }
          } else if (overlayMode === 'fp8') {
            if (fp8 === null) {
              isNaBar = true;
              barPct = 0;
              barLeft = 'No native FP8';
              barRight = p.legacyTensor ? p.legacyTensor.split('·')[0].trim() : 'Ampere (INT8/FP16)';
            } else {
              barPct = logScale(fp8, 80, 12000);
              barLeft = `${fmtTflops(fp8)} FP8`;
              barRight = `${spLabel} (log)`;
            }
          } else if (overlayMode === 'tdp') {
            barPct = Math.min(100, (p.tdpW / maxGlobalTdp) * 100);
            barColorVar = tdpAccentVar(p.tdpW);
            barLeft = p.tdpLabel;
            barRight = `${p.sms}/${die.maxSm} SMs`;
          } else if (overlayMode === 'price') {
            barPct = logScale(p.msrpPrice, 150, 80000);
            barLeft = p.msrpLabel;
            barRight = 'log scale';
          }

          const tensorPill =
            fp4 !== null
              ? `FP4 ${fmtTflops(fp4)}`
              : fp8 !== null
                ? `FP8 ${fmtTflops(fp8)}`
                : 'No FP4/8';

          return `
            <button
              type="button"
              data-die="${die.id}"
              data-sku="${p.id}"
              class="matrix-row w-full text-left grid grid-cols-1 lg:grid-cols-12 gap-2 lg:gap-3 items-center px-3 py-2.5 rounded-lg border border-[var(--card-border)] bg-[var(--content)] hover:border-[var(--primary)] transition-colors"
            >
              <div class="lg:col-span-3 flex flex-wrap items-center gap-1.5 min-w-0">
                <span class="text-sm font-medium text-[var(--foreground)]">${p.name}</span>
                <span class="text-xs px-1.5 py-0.5 rounded border font-medium" style="${segmentBadgeStyle(p.segment)}">
                  ${p.segment}
                </span>
              </div>
              <div class="lg:col-span-4 space-y-1 min-w-0">
                <div class="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                  <span class="${isNaBar ? 'text-[var(--muted-foreground)]' : 'text-[var(--foreground)]'} truncate">${barLeft}</span>
                  <span class="text-[var(--muted-foreground)] shrink-0">${barRight}</span>
                </div>
                <div class="w-full h-2 rounded-full bg-[var(--card)] border border-[var(--card-border)] overflow-hidden ${isNaBar ? 'sm-disabled' : ''}">
                  ${isNaBar ? '' : `<div class="h-full rounded-full transition-all" style="width: ${barPct}%; background-color: var(${barColorVar});"></div>`}
                </div>
              </div>
              <div class="lg:col-span-5 flex flex-wrap items-center lg:justify-end gap-x-2 gap-y-1 text-xs font-mono tabular-nums">
                <span class="text-[var(--foreground)] whitespace-nowrap" title="${p.vram}">${fmtBw(p.bwGBs)}</span>
                <span class="text-[var(--muted-foreground)]">&middot;</span>
                <span class="text-[var(--muted-foreground)] whitespace-nowrap">${tensorPill}</span>
                <span class="px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--card-border)] whitespace-nowrap" style="color: var(${tdpAccentVar(p.tdpW)});">
                  ${p.tdpW.toLocaleString()} W
                </span>
                <span class="text-[var(--foreground)] font-medium whitespace-nowrap" title="${p.oemLabel}">
                  ${p.msrpLabel}
                </span>
              </div>
            </button>
          `;
        })
        .join('');

      const genTagText = die.gen === 'blackwell' ? 'Blackwell' : die.gen === 'ada_hopper' ? 'Hopper/Ada' : 'Ampere';
      const genTag = `<span class="text-xs px-1.5 py-0.5 rounded bg-[var(--content)] border border-[var(--border)] text-[var(--muted-foreground)] font-mono">${genTagText}</span>`;
      const dieMeta =
        die.layout === 'dual'
          ? `2× ~800 mm² (${die.node}) · max ${die.maxSm} SMs`
          : die.layout === 'soc'
            ? `~174 mm² GPU + Arm CPU (${die.node}) · ${die.maxSm} SMs`
            : `~${die.area} mm² (${die.node}) · max ${die.maxSm} SMs · ${die.busLabel}`;

      return `
        <div class="space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-[var(--card-border)]">
            <div class="flex flex-wrap items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-sm inline-block shrink-0" style="background-color: var(${die.colorVar});"></span>
              <span class="font-mono font-semibold text-sm text-[var(--foreground)]">${die.id}</span>
              ${matrixScope === 'all' ? genTag : ''}
              <span class="text-xs text-[var(--muted-foreground)]">${dieMeta}</span>
            </div>
            <span class="text-xs text-[var(--muted-foreground)]">${visible.length} SKU${visible.length > 1 ? 's' : ''}</span>
          </div>
          <div class="space-y-1.5">${rows}</div>
        </div>
      `;
    })
    .join('');

  const container = document.getElementById('matrix-container');
  container.innerHTML =
    totalMatches > 0
      ? html
      : `<div class="rounded-lg bg-[var(--content)] border border-[var(--card-border)] p-6 text-center text-xs text-[var(--muted-foreground)]">No GPUs match the current segment filter and search query.</div>`;

  container.querySelectorAll('.matrix-row').forEach((row) => {
    row.addEventListener('click', () => selectDie(row.dataset.die, row.dataset.sku, true));
  });
}

// =========================================================================
// RENDER VIEW 3: 3-GENERATION COMPARISON
// =========================================================================
function renderCompare() {
  const grid = document.getElementById('compare-grid');

  const miniDieBox = (die) => {
    if (!die) {
      return `<div class="h-14 flex items-center justify-center text-xs font-mono text-[var(--muted-foreground)] border border-dashed border-[var(--border)] rounded px-2">—</div>`;
    }
    const scale = Math.sqrt(die.singleDieArea / 826);
    const h = Math.max(22, Math.round(50 * scale));
    const w = Math.max(20, Math.round(h * (die.dieW / die.dieH)));
    if (die.layout === 'dual') {
      const hw = Math.round(w * 0.72);
      const hh = Math.round(h * 0.88);
      return `
        <div class="h-14 flex items-center justify-center gap-0.5">
          <div class="rounded-[2px] border flex items-center justify-center" style="width:${hw}px;height:${hh}px;background:color-mix(in srgb, var(${die.colorVar}) 18%, var(--card));border-color:var(${die.colorVar});"><span class="text-xs font-mono font-semibold" style="color:var(${die.colorVar});">80</span></div>
          <div class="w-1 h-7 rounded-full" style="background:var(${die.colorVar});opacity:0.65;"></div>
          <div class="rounded-[2px] border flex items-center justify-center" style="width:${hw}px;height:${hh}px;background:color-mix(in srgb, var(${die.colorVar}) 18%, var(--card));border-color:var(${die.colorVar});"><span class="text-xs font-mono font-semibold" style="color:var(${die.colorVar});">80</span></div>
        </div>
      `;
    }
    return `
      <div class="h-14 flex items-center justify-center">
        <div class="rounded-[2px] border flex items-center justify-center" style="width:${w}px;height:${h}px;background:color-mix(in srgb, var(${die.colorVar}) 18%, var(--card));border-color:var(${die.colorVar});">
          <span class="text-xs font-mono font-semibold" style="color:var(${die.colorVar});">${die.maxSm}</span>
        </div>
      </div>
    `;
  };

  const renderGenCol = (genLabel, die, extraDie = null) => {
    if (!die) {
      return `
        <div class="rounded-lg p-3 bg-[var(--card)] border border-dashed border-[var(--border)] flex flex-col justify-between gap-2">
          <div class="text-xs font-mono text-[var(--muted-foreground)]">${genLabel}</div>
          ${miniDieBox(null)}
          <div class="text-xs text-[var(--muted-foreground)] pt-1.5 border-t border-[var(--card-border)]">No direct predecessor</div>
        </div>
      `;
    }
    const hero = die.products.find((p) => p.segment === 'Desktop') || die.products[0];
    const tensorStr =
      hero.fp4Dense !== null
        ? `FP4 ${fmtTflops(hero.fp4Dense)} dense`
        : hero.fp8Dense !== null
          ? `FP8 ${fmtTflops(hero.fp8Dense)} dense`
          : 'INT8/FP16 only';
    return `
      <button type="button" data-die="${die.id}" class="cmp-die-btn text-left rounded-lg p-3 bg-[var(--card)] border border-[var(--border)] hover:border-[var(--primary)] transition-colors flex flex-col justify-between gap-2 min-w-0">
        <div class="flex items-center justify-between gap-1 text-xs font-mono">
          <span class="font-semibold text-[var(--foreground)]">${die.id}${extraDie ? `/${extraDie.id}` : ''}</span>
          <span class="text-[var(--muted-foreground)]">${die.node}</span>
        </div>
        ${miniDieBox(die)}
        <div class="text-xs font-mono text-[var(--muted-foreground)] space-y-0.5 pt-1.5 border-t border-[var(--card-border)] tabular-nums">
          <div class="flex justify-between gap-1">
            <span>${die.layout === 'dual' ? '2×800 mm²' : `${Math.round(die.area)} mm²`}</span>
            <span class="text-[var(--foreground)]">${die.maxSm} SM max</span>
          </div>
          <div class="truncate text-[var(--foreground)]" title="${hero.name}">${hero.name}</div>
          <div>${fmtBw(hero.bwGBs)} &middot; ${tensorStr}</div>
          <div>${hero.tdpW} W &middot; ${hero.msrpLabel}</div>
        </div>
      </button>
    `;
  };

  grid.innerHTML = GEN_TIERS.map((tier) => {
    const amp = tier.ampId ? getDie(tier.ampId) : null;
    const ada = tier.adaId ? getDie(tier.adaId) : null;
    const bw = getDie(tier.bwId);
    const extraBw = tier.extraBwId ? getDie(tier.extraBwId) : null;

    return `
      <div class="rounded-xl bg-[var(--content)] border border-[var(--card-border)] p-4 space-y-3 min-w-0">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <div class="space-y-0.5">
            <span class="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">${tier.tier}</span>
            <h3 class="text-sm font-semibold text-[var(--foreground)]">${tier.headline}</h3>
          </div>
          <span class="text-xs font-mono text-[var(--muted-foreground)]">Ampere &rarr; Hopper/Ada &rarr; Blackwell</span>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          ${renderGenCol('Ampere (2020–22)', amp)}
          ${renderGenCol('Hopper / Ada (2022–24)', ada)}
          ${renderGenCol('Blackwell (2025–26)', bw, extraBw)}
        </div>

        <p class="text-xs text-[var(--muted-foreground)] leading-relaxed">${tier.insight}</p>
      </div>
    `;
  }).join('');

  grid.querySelectorAll('.cmp-die-btn').forEach((btn) => {
    btn.addEventListener('click', () => selectDie(btn.dataset.die, null, true));
  });
}

// =========================================================================
// MASTER RENDER & EVENT BINDINGS
// =========================================================================
function renderAll() {
  writeHashState();
  renderSidebar();

  document.getElementById('view-inspector').classList.toggle('hidden', activeView !== 'inspector');
  document.getElementById('view-matrix').classList.toggle('hidden', activeView !== 'matrix');
  document.getElementById('view-compare').classList.toggle('hidden', activeView !== 'compare');

  if (activeView === 'inspector') renderInspector();
  if (activeView === 'matrix') renderMatrix();
  if (activeView === 'compare') renderCompare();
}

document.getElementById('mobile-menu-open').addEventListener('click', openMobileDrawer);
document.getElementById('mobile-menu-close').addEventListener('click', closeMobileDrawer);
document.getElementById('mobile-backdrop').addEventListener('click', closeMobileDrawer);

document.querySelectorAll('.theme-toggle-btn').forEach((btn) => {
  btn.addEventListener('click', toggleTheme);
});

document.querySelectorAll('.nav-view-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeView = btn.dataset.view;
    closeMobileDrawer();
    renderAll();
  });
});

function switchGeneration(gen) {
  if (activeGen === gen) return;
  activeGen = gen;
  const dies = getDiesByGen(gen);
  const defaults = { blackwell: 'GB202', ada_hopper: 'AD102', ampere: 'GA102' };
  let target = dies.find((d) => d.id === defaults[gen]) || dies[0];
  if (segmentFilter !== 'all') {
    const match = dies.find((d) => d.products.some((p) => p.segment === segmentFilter));
    if (match) target = match;
  }
  selectedDieId = target.id;
  const skuMatch = target.products.find(
    (p) => segmentFilter === 'all' || p.segment === segmentFilter
  );
  selectedSkuId = (skuMatch || target.products[0]).id;
  renderAll();
}

document.querySelectorAll('.gen-btn, .gen-pill-mobile').forEach((btn) => {
  btn.addEventListener('click', () => switchGeneration(btn.dataset.gen));
});

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    segmentFilter = btn.dataset.segment;
    if (segmentFilter !== 'all') {
      const curDie = getDie(selectedDieId);
      const curMatches = curDie.products.filter((p) => p.segment === segmentFilter);
      if (curMatches.length === 0) {
        const genDies = getDiesByGen(activeGen);
        const firstMatch =
          genDies.find((d) => d.products.some((p) => p.segment === segmentFilter)) ||
          DIES.find((d) => d.products.some((p) => p.segment === segmentFilter));
        if (firstMatch) {
          activeGen = firstMatch.gen;
          selectedDieId = firstMatch.id;
          selectedSkuId = firstMatch.products.find((p) => p.segment === segmentFilter).id;
        }
      } else if (
        selectedSkuId !== 'FULL' &&
        !curMatches.some((p) => p.id === selectedSkuId)
      ) {
        selectedSkuId = curMatches[0].id;
      }
    }
    renderAll();
  });
});

document.querySelectorAll('.overlay-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    overlayMode = btn.dataset.overlay;
    writeHashState();
    renderMatrix();
  });
});

document.querySelectorAll('.matrix-scope-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    matrixScope = btn.dataset.scope;
    writeHashState();
    renderMatrix();
  });
});

document.querySelectorAll('.sparsity-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    sparsityMode = btn.dataset.sparsity;
    renderAll();
  });
});

document.getElementById('matrix-search').addEventListener('input', (e) => {
  matrixSearch = e.target.value;
  renderMatrix();
});

document.getElementById('btn-layout-mode').addEventListener('click', () => {
  if (!scatterDefects) {
    scatterDefects = true;
    defectSeed = 1;
  } else if (defectSeed < 3) {
    defectSeed += 1;
  } else {
    scatterDefects = false;
  }
  renderInspector();
});

window.addEventListener('hashchange', () => {
  applyHashState();
  renderAll();
});

syncThemeButtons();
applyHashState();
renderAll();

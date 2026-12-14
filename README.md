# NVIDIA Silicon Explorer

An interactive hardware architecture explorer comparing **3 generations of NVIDIA GPUs**—**Blackwell (`GB`)**, **Hopper & Ada Lovelace (`GH` / `AD`)**, and **Ampere (`GA`)**—across **20 physical silicon dies** and **80 verified desktop, laptop, workstation, datacenter, and AI SoC SKUs**.

## Features

- **Physical Silicon Scale Comparison:** True relative die-area visual strip spanning dual-die CoWoS-L `GB100`/`GB110` (~1,600 mm²), reticle-limit `GH100`/`GA100` (814–826 mm²), monolithic `GB20x`/`AD10x`/`GA10x` graphics dies, and the 3nm 2.5D `GB10` (`GB20B`) SoC.
- **Interactive Silicon Floorplan:** Live GPC / SM and Memory Controller / HBM stack harvesting diagrams (including `AD103`'s asymmetric 7-GPC layout, `GA100`'s 64 CUDA cores/SM, odd memory-bus cuts, and a **Simulate Defect Pattern** mode showing realistic TPC-pair floorsweeping).
- **300mm Wafer Economics:** Geometric 300mm wafer die-packing SVG dynamically computed for every die.
- **Full Lineup Comparison Matrix (80 SKUs):** Searchable, filterable comparison with 7 bar overlays (**% of Die**, **CUDA Scale**, **Memory Bandwidth**, **FP4 Tensor**, **FP8 Tensor**, **TDP (W)**, and **Pricing**) plus a **Dense / Sparse 2:4** Tensor toggle.
- **3-Generation Evolution View:** Tier-for-tier side-by-side comparison (`Ampere → Hopper/Ada → Blackwell`) across die size, SMs, memory bandwidth, Tensor precision, power, and flagship pricing.
- **Zero Build Step & Zero Runtime CDNs:** Pre-compiled static CSS + vanilla JS with automatic dark/light theme support and shareable URL hash links (e.g., `#view=inspector&die=GB202&sku=rtx-5090`).

## Project Structure

```text
nvidia-silicon-explorer/
├── index.html     # Application shell & semantic metadata
├── styles.css     # Pre-compiled Tailwind CSS + dark/light theme tokens
├── data.js        # Verified 20-die / 80-SKU database & 3-gen tier pairs
├── app.js         # Floorplan renderer, wafer SVG generator, overlays & routing
├── favicon.svg    # Silicon die favicon
├── README.md
└── LICENSE
```

## Running Locally

Because this is a pure static site with zero dependencies, open `index.html` directly in any browser or serve locally:

```bash
python -m http.server 8000
# then open http://localhost:8000
```

## Deploying to GitHub Pages

1. Push the contents of this folder to the root of a GitHub repository (e.g. `nvidia-silicon-explorer`).
2. Go to **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a branch**.
4. Select **`main`** and folder **`/ (root)`**, then click **Save**.
5. Your site will be live at `https://<your-username>.github.io/nvidia-silicon-explorer/`.

## Data Sources & Notes

- Architectural die specs, GPC/TPC/SM counts, memory bus widths, bandwidths, and TDPs are cross-referenced against NVIDIA whitepapers, official datasheets, and TechPowerUp GPU Database entries.
- Native **FP4** Tensor throughput applies to Blackwell (5th-gen Tensor Cores); native **FP8** applies to Blackwell and Hopper/Ada (4th-gen, FP16-accumulate peak). Ampere (3rd-gen) predates FP8/FP4 and displays native INT8/FP16 reference figures.
- Consumer launch MSRPs are official NVIDIA figures; OEM GPU+VRAM kit estimates (~60–75% of launch MSRP) and datacenter unit equivalents are clearly labeled as estimates based on industry/channel reporting.

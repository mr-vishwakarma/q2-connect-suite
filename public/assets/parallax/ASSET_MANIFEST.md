# Hosteliq Dashboard Showcase — Spatial Parallax Asset Manifest

This manifest documents the **active 5-layer depth architecture** for the Hosteliq Dashboard Showcase (`src/components/landing/stylecraft/DashboardShowcaseSection.tsx`), plus the exact canvas specifications and ready-to-use image-generation prompts if full-raster replacement layers are commissioned later.

> **Status:** Active implementation uses **live DOM + inline SVG + 4 verified transparent PNG 3D emblems + CSS directional lighting**. The full-raster `.webp` filenames listed in Section 4 are *optional future commissioning targets* and are **not** bundled in the repository today.

---

## 1. Active 5-Layer Depth Architecture

Coordinate frame: **`780 × 480` logical stage** (`max-w-[780px]`), `perspective: 1100px` desktop / `800px` mobile (`< 640px`), single central `requestAnimationFrame` interpolation loop (`damping = 0.1`, `maxTiltDeg = 3.5°`) inside `ParallaxScene`.

| Layer | Role | Implementation / Asset | `depth` | `maxMove` | `maxRotate` | Notes |
| --- | --- | --- | :---: | :---: | :---: | --- |
| **Layer 1** | Atmospheric Backdrop | CSS `.ds-purple-stage` slab (`#CFA8FF` with two soft radial highlights + inset glass rim) | `0.15` | `8px` | `1°` | `invert: true` for subtle counter-parallax behind the stage. Zero bitmap bytes; scales cleanly from `rounded-[26px]` mobile to `rounded-[34px]` desktop. |
| **Layer 2** | Rear Geometric Depth Elements | `src/components/ParallaxScene/BackElementsLayer.tsx` inline SVG (`viewBox="0 0 780 480"`, `preserveAspectRatio="xMidYMid slice"`) | `0.35` | `14px` | `1.5°` | Sits strictly between `.ds-purple-stage` and `.ds-dark-panel`. Translucent rounded cards/pills, orbital rings, radial-masked dot matrices, and angled facets using pure SVG gradients (zero `filter: blur(...)`). |
| **Layer 3** | Hero Focal Content (Dual Dashboards) | Live interactive DOM `.ds-dark-panel` pair (`max-w-[660px]`, `#0B0D12`) | `0.55` (left)<br>`0.62` (right) | `10px` (left)<br>`12px` (right) | `2°` (left)<br>`2.5°` (right) | Restrained travel preserves crisp UI typography, accessible interactive tabs (`Overview`, `Complaints`, `Suggestions`, `Rooms`), donut chart, sparkline, and CTA hit targets. |
| **Layer 4** | Foreground Floating 3D Emblems | 4 verified transparent RGBA PNG stickers in `src/assets/landing/` (see Section 2) | `0.85`–`1.00` | `22px`–`28px` | `3°`–`4°` | Corner anchors floating above the dark panels (`z-30`, `hidden sm:block`). Strongest parallax separation without obstructing panel text. |
| **Layer 5** | Directional Light & Cast Shadow Overlay | CSS `.ps-lighting` veil driven by `--ps-lx`, `--ps-ly`, `--ps-light-opacity` | `0` (stage-locked) | `0px` | `0°` | Non-interactive radial specular highlight + inverse soft cast shadow synced to pointer/device-orientation vector. Hidden automatically under `prefers-reduced-motion: reduce`. |

### Layer 4 — Per-Emblem Tuning

| Corner Anchor | File | `depth` | `maxMove` | `maxRotate` | Desktop Placement |
| --- | --- | :---: | :---: | :---: | --- |
| Top-Left | `emblem-hostel-cube.png` | `0.90` | `24px` | `3.5°` | `top-1 left-0` → `lg:top-1 lg:-left-3` (`w-16` → `lg:w-24`) |
| Bottom-Left | `emblem-keycard-cube.png` | `0.85` | `22px` | `3.0°` | `bottom-14 -left-2` → `lg:bottom-16 lg:-left-4` (`w-14` → `lg:w-20`) |
| Top-Right | `emblem-security-prism.png` | `1.00` | `28px` | `4.0°` | `-top-2 right-2` → `lg:-top-2 lg:right-0` (`w-16` → `lg:w-24`) |
| Bottom-Right | `emblem-coin-badge.png` | `0.95` | `26px` | `3.5°` | `bottom-2 right-1` → `lg:bottom-4 lg:-right-2` (`w-16` → `lg:w-[88px]`) |

---

## 2. Verified Existing Transparent PNG Stickers

All four foreground emblems were verified directly in `src/assets/landing/` with genuine alpha transparency (all four corner pixels `alpha = 0`, center pixel `alpha = 255`):

| Asset Path | Dimensions | Pixel Format | File Size | SHA-256 (prefix) | Visual Description |
| --- | :---: | :---: | :---: | :---: | --- |
| `src/assets/landing/emblem-hostel-cube.png` | `320 × 320 px` | `Format32bppArgb` | `86.3 KB` | `DAAE3D26AA74` | Glossy isometric modular hostel building cube in violet, coral, and deep navy-slate with subtle soft bottom contact shadow. |
| `src/assets/landing/emblem-keycard-cube.png` | `320 × 320 px` | `Format32bppArgb` | `107.9 KB` | `50C7F7FA221B` | Translucent glass-armored cobalt-blue and lavender cube with embossed hexagonal Hosteliq-style emblem face and keycard slot. |
| `src/assets/landing/emblem-security-prism.png` | `320 × 320 px` | `Format32bppArgb` | `103.9 KB` | `C7B0B9F002FB` | Deep slate-navy beveled security shield prism with translucent emerald-green glowing rim and luminous white-cyan checkmark. |
| `src/assets/landing/emblem-coin-badge.png` | `320 × 320 px` | `Format32bppArgb` | `100.9 KB` | `08F9F2F72B90` | Metallic gold-bezeled medallion/coin badge with glossy coral enamel center and raised ivory neoclassical residency hall crest. |

### Performance & Motion Safety Rules

- **Zero CSS/SVG blur filter loops:** `BackElementsLayer.tsx` uses strictly `<linearGradient>` and `<radialGradient>` fills plus `<mask>` radial fades — no `filter: blur(...)`, no `backdrop-filter` animation, no `<feGaussianBlur>`.
- **Single animation loop:** Layers register refs with `ParallaxScene` via `ParallaxContext`; no per-layer `requestAnimationFrame` loops exist.
- **Idle CPU = 0%:** rAF pauses when `document.hidden`, outside viewport (`IntersectionObserver`), under `prefers-reduced-motion: reduce`, or once motion settles within epsilon `< 0.002`.
- **Scroll & sensor etiquette:** Stage uses `touch-action: pan-y` with passive touch listeners so vertical page scrolling is never blocked; `DeviceOrientationEvent.requestPermission()` is never called automatically on mount (triggered only by explicit user tap; denial persisted in `sessionStorage` key `hosteliq:3d-motion-denied`).

---

## 3. Master Canvas Specifications (For Optional Full-Raster Replacement)

If full-raster replacement artwork is ever commissioned to replace or augment the live CSS/SVG/DOM layers, enforce these exact master specs across every deliverable so all five layers stack with zero parallax drift or clipped borders:

| Specification | Value |
| --- | --- |
| **Master Canvas Size** | **`1600 × 1000 px`** (`16:10` aspect; >2× retina density for the `780 × 480` [`1.625`] stage) |
| **Safe Bleed Padding** | **`12%`** on all four sides (**`192 px` left/right**, **`120 px` top/bottom**). Critical hero content stays inside the central **`1216 × 760 px`** safe zone so `±28 px` translation and `±4°` 3D tilt never expose clipped edges. |
| **Camera Angle (Identical Across All 5 Layers)** | Centered front-facing elevated product shot, **~`12°` subtle downward pitch**, **`0°` horizontal yaw**, orthographic / long-lens (`~55–65 mm` equivalent) low distortion. |
| **Unified Lighting Rig** | Primary softbox key light from **top-left (`225°`, `35°` elevation)**, cool-white specular highlights, subtle **lavender (`#CFA8FF`) ambient bounce** from bottom-right. |
| **Output Format** | **WebP** — `sRGB` color profile, **straight (non-premultiplied) 8-bit alpha transparency** for Layers 2–5 (`Q90` or lossless). Layer 1 backdrop may use opaque WebP (`Q84–88`). |
| **Target File Budgets** | L1 `≤ 90 KB` · L2 `≤ 70 KB` · L3 `≤ 140 KB` · L4 `≤ 120 KB` · L5 `≤ 50 KB` (combined `≤ 470 KB` gzip/wire) |

### Hosteliq Brand Palette Tokens

| Token | Hex | Usage |
| --- | --- | --- |
| Brand Violet | `#CFA8FF` | Primary backdrop stage slab, highlights, allocated occupancy series |
| Electric Lime | `#D3FC38` | Energetic accent dots, orbital lines, vacant beds series, status highlights |
| Warm Coral | `#FF986D` | Warm secondary balance, enamel badge accents, pending states |
| Obsidian Panel | `#0B0D12` | High-contrast dark dashboard card surfaces |
| Glass White | `#FFFFFF` | Translucent card rims, specular highlights, crisp typography |
| Verified Emerald | `#34D399` | Live indicator dot, security shield glow, resolved ticket badges |

---

## 4. Ready-to-Use Image-Generation Prompts (Optional Future Raster Pack)

Use the **shared framing lock** verbatim at the end of every prompt so generated assets align cleanly inside the `1600×1000 px` canvas.

**Shared Framing Lock (append to all 5 prompts):**
> `1600x1000 pixels, 16:10 canvas, 12% safe bleed margin on all four edges (all focal subjects strictly inside the central 1216x760 zone), locked centered front-facing elevated product camera with 12 degree downward pitch, 0 degree horizontal yaw, 60mm long-lens low distortion, soft studio key light from top-left with lavender bounce fill from bottom-right, cohesive modern SaaS 3D art direction, no text watermarks.`

### 4.1 `hosteliq-background.webp` (Layer 1 — Opaque Atmospheric Backdrop)
> Minimalist sleek rounded rectangular pastel-violet studio stage slab (`#CFA8FF`) resting softly against a clean edge-to-edge lavender atmospheric backdrop, subtle smooth radial white specular sheen in the upper-left corner and gentle deeper orchid-violet gradient falloff in the lower-right corner, delicate matte-satin surface finish with ultra-clean soft studio lighting, completely empty center with zero UI cards, zero icons, zero floating objects, zero text. *(Append shared framing lock.)*

### 4.2 `hosteliq-back-elements.webp` (Layer 2 — Transparent Alpha Rear Elements)
> Isolated floating rear geometric UI depth accents rendered on a **100% pure transparent alpha background** with crisp anti-aliased edges: translucent frosted glass rounded cards and sleek horizontal/vertical pill chips arranged symmetrically along the **outer left, outer right, top-center-left, and bottom-center-right perimeter**, delicate hairline orbital ellipses sweeping diagonally around an **empty open center**, soft corner dot-matrix grids fading smoothly toward the center, and low-opacity faceted isometric translucent planes in Hosteliq brand violet (`#CFA8FF`), electric lime (`#D3FC38`), warm coral (`#FF986D`), and frosted white (`#FFFFFF`). **Keep the central 660×380 area completely clear and empty** for dashboard panels. Zero text, zero opaque background rectangle, zero heavy drop shadows. *(Append shared framing lock.)*

### 4.3 `hosteliq-dashboard.webp` (Layer 3 — Transparent Alpha Hero Dual Dashboard)
> Two crisp floating dark obsidian glass SaaS dashboard panels (`#0B0D12` with fine translucent white 1px rims and subtle top specular edge) arranged side by side with a 20px central gap, left panel shifted slightly downward and right panel slightly upward for balanced editorial rhythm, rendered on a **100% pure transparent alpha background**. Left panel displays clean abstract modern metric tiles, slim occupancy progress bar in `#CFA8FF`-to-`#D3FC38` gradient, and pill CTA button in `#CFA8FF`. Right panel displays a crisp geometric donut chart (`#CFA8FF` 91% and `#D3FC38` 9%), minimal rising/falling sparkline trend graph, and compact status card with white pill CTA. Ultra-sharp vector-like glass UI rendering, zero corner mascot icons, zero background slab, zero blurred edges. *(Append shared framing lock.)*

### 4.4 `hosteliq-foreground.webp` (Layer 4 — Transparent Alpha 4 Corner 3D Emblems)
> Four glossy 3D tactile product emblems positioned precisely at the **four outer corners** framing an **empty transparent center**, rendered on a **100% pure transparent alpha background** with clean crisp edges and no background card: (1) **top-left:** isometric modular hostel building cube in glossy violet, warm coral (`#FF986D`), and deep slate-navy; (2) **bottom-left:** translucent glass-armored cobalt-blue and lavender keycard cube with subtle hexagonal recess and card slot; (3) **top-right:** deep slate-navy beveled shield prism with glowing translucent emerald-green bezel and bright white checkmark; (4) **bottom-right:** polished gold-bezeled round medallion coin badge with glossy coral enamel center and raised ivory neoclassical residency hall crest. Soft consistent top-left specular highlights matching the same camera angle, zero baked rectangular backdrop, zero heavy cast shadows extending to canvas edges. *(Append shared framing lock.)*

### 4.5 `hosteliq-shadows.webp` (Layer 5 — Transparent Alpha Shadows & Directional Specular Overlay)
> Subtle studio lighting and shadow-only compositing pass rendered on a **100% pure transparent alpha background**: soft feathered ambient occlusion and directional contact shadows offset gently toward the bottom-right corresponding to a top-left (`225°`) key light, matching the silhouette footprints of two side-by-side floating rounded rectangular panels and four small outer corner emblems, paired with a very faint delicate white radial specular rim glow concentrated in the upper-left corner. Zero solid shapes, zero color fill objects, zero opaque background, max shadow opacity `<= 28%` so live underlying UI remains crisp and high-contrast. *(Append shared framing lock.)*

---

## 5. Commissioning QA Checklist

Before replacing any active live layer with commissioned WebP files:

1. **Alpha hygiene:** Verify zero white/black fringe halos when composited over both `#0B0D12` and `#FFFFFF`.
2. **Bleed clearance:** Translate each layer across its full `maxMove` range (`±28 px`) and max tilt (`±4°`) at `320px`, `768px`, and `1440px` viewports — confirm zero clipped frame edges.
3. **Perspective & light match:** Confirm all 4 foreground emblems share top-left key highlights and bottom-right ambient bounce consistent with `.ps-lighting`.
4. **Performance check:** Confirm total payload `≤ 470 KB`, zero blur filter animations, `loading="lazy"` + `decoding="async"` where non-LCP, and explicit `width`/`height` attributes to prevent CLS.
5. **Accessibility fallback:** Verify `prefers-reduced-motion: reduce` keeps all content legible and static without hiding foreground UI.

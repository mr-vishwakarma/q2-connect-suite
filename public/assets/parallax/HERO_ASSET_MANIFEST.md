# Hosteliq Hero — 5-Layer Spatial 3D Parallax Asset Manifest

This manifest documents the **active 5-layer photorealistic architectural parallax scene** bundled in `src/assets/landing/hero-parallax/` and wired into `src/components/landing/stylecraft/StylecraftHero.tsx` + `HeroBackground.tsx` via the existing single-`rAF` `ParallaxScene` engine.

---

## 1. Active 5-Layer Composition & Runtime Parameters

- **Coordinate Frame:** `16:9` widescreen (`1600 × 900 px`), oversized `-inset-[5%] w-[110%] h-[110%]` inside `HeroBackground` so `±32 px` movement and `±2°` tilt never expose container edges.
- **Locked Chrome:** `StylecraftHero` passes `maxTiltDeg={0}` to `<ParallaxScene>` so the rounded white card border, dual-pocket curved navbar corners, `TypewriterTagline`, and coral CTA remain razor-sharp while all 5 background depth planes glide smoothly behind them.
- **Mobile Motion Control:** Discreet bottom-right glass pill (`motionToggleTestId="hero-parallax-motion-toggle"`, `controlsPosition="overlay-br"`). Never auto-prompts `DeviceOrientationEvent.requestPermission()` on mount.
- **Fallback:** Passing a custom `imageSrc` prop falls back cleanly to single-image mode; image errors fall back to `src/assets/hero-modern-lounge.jpg`.

| Plane | Asset / Source | Dimensions | Format | Size | SHA-256 (prefix) | Transparency | `depth` | `maxMove` | `maxRotate` |
| --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Layer 1 — Far Exterior** | `src/assets/landing/hero-parallax/hero-l1-exterior.webp` | `1600 × 900` | RGB WebP (Q78) | `75.6 KB` | `AFEF635C894D` | `0.0%` (opaque backdrop; Gaussian DoF `r=3.0`) | `0.10` | `8px` | `0°` |
| **Layer 2 — Room Architecture** *(LCP)* | `src/assets/landing/hero-parallax/hero-l2-architecture.webp` | `1600 × 900` | RGBA WebP (Q84/A92) | `59.2 KB` | `03A5C07289B7` | `9.1%` (alpha-masked walnut window panes; cyan spill-suppressed) | `0.26` | `14px` | `0.5°` |
| **Layer 3 — Midground Furniture** | `src/assets/landing/hero-parallax/hero-l3-furniture.webp` | `1600 × 900` | RGBA WebP (Q84/A92) | `64.4 KB` | `C757D6E29615` | `77.0%` (upper wall clear; edge flood-fill + lamp gap cleanup + white un-premultiply) | `0.50` | `22px` | `1.2°` |
| **Layer 4 — Foreground Framing** | `src/assets/landing/hero-parallax/hero-l4-foreground.webp` | `1600 × 900` | RGBA WebP (Q84/A92) | `119.2 KB` | `C24A6F789E1B` | `83.0%` (center 60% clear; leaves & steel legs un-premultiplied) | `0.85` | `32px` | `2.0°` |
| **Layer 5 — Golden-Hour Lighting** | CSS `.hero-ps-sunbeams` (`src/styles/landingTokens.css`) | Viewport | Pure CSS | `0.0 KB` | — | Directional diagonal sunbeams + vignette synced to `--ps-lx`, `--ps-ly`, `--ps-light-opacity` | Stage-locked | `0px` | `0°` |

**Total bundled WebP payload:** **`318.3 KB`** (vs. `275.4 KB` for the single legacy `hero-modern-lounge.jpg`).

---

## 2. Alpha Cutout & Contrast Design Notes

- **Layer 2 Upper Wall:** Smooth warm sunlit ivory-sand matte plaster (`#EFE5D6` → `#E6D8C4`) directly behind the rotating `<h1>` taglines so dark emerald (`#15803D`), deep purple (`#7E22CE`), and golden yellow (`#CA8A04`) stay legible with zero dark wash (`overlayOpacity={0}`).
- **Hero UI Text Adaptation:** Under the spatial scene, the eyebrow `Badge` and supporting line use frosted dark-ink styling (`text-slate-900/85`, white-backed glass badge) matched to the bright plaster wall.
- **Layer 2 Window Keying:** Generated with flat `#00F0FF` chroma strictly inside the right-hand walnut panes (`x > 74%`) and keyed via cyan excess ramp (`30–105`) with 4 px mullion spill suppression.
- **Layer 3 & Layer 4 Studio Cutouts:** Generated on seamless `#FFFFFF` studio backgrounds, keyed via border flood-fill + narrow neutral-pocket cleanup + white un-premultiplication (`(rgb - (1-a)*255) / a`), preserving cream pillows, rug weave, and brass highlights.

---

## 3. Source Generation Briefs Used

All 4 layers were generated at `16:9` centered eye-level perspective (`0°` yaw, horizon ~`45%`, golden-hour key light from right windows, zero text/watermarks):

1. **Layer 1 (`campus_garden_layer1_bg`):** Lush sunlit green campus garden trees, layered emerald/olive foliage, dappled golden-hour sunlight, soft depth-of-field bokeh, creamy warm sky peeking through upper canopy.
2. **Layer 2 (`hostel_lounge_interior_shell`):** Empty warm minimalist hostel lounge shell — bright sunlit ivory-sand matte plaster back wall (upper-center completely uncluttered), dark charcoal entry door with vertical slit on left, European oak floor, tall walnut-framed right-side floor-to-ceiling & transom windows filled with flat `#00F0FF` chroma cyan.
3. **Layer 3 (`hostel_lounge_furniture_layer3`):** Isolated lower-half lounge island on seamless `#FFFFFF` — charcoal modular 3-seat sofa with oatmeal/cream pillows, walnut slab coffee table, ceramic vase + stone tray, two cognac leather cube poufs, flat-weave bouclé rug, and arched brushed-brass floor lamp on the right.
4. **Layer 4 (`hostel_lounge_foreground_layer4`):** Isolated far-edge foreground framing on seamless `#FFFFFF` (center 60% empty) — tall potted Dracaena in matte charcoal ribbed planter on far right, angled cognac leather/black-steel lounge chair corner + dark ceramic vase with pampas grass on far bottom-left.

# Hosteliq Landing Pages 3, 4 & 5 — Spatial 3D Asset Manifest

Documents all transparent RGBA WebP cutouts and newly generated spatial depth layers powering Pages 3, 4, and 5 of the public Hosteliq landing page.

---

## Page 3 — Feature Pillars (`FeaturePillarsSection.tsx`)

Upgraded all 4 existing square-background JPGs to true-alpha transparent WebPs (`640 × 640`, border flood-fill + color-distance keying + white/color un-premultiplication), removing `createEdgeBlendStyle` completely. Paired with `TiltCard3D` (`maxTilt: 10`), a rear floating translucent depth ring, and inner `.landing-tilt-art` parallax shift (`drop-shadow`).

| Card | File | Size | SHA-256 (prefix) | Transparency |
| --- | --- | :---: | :---: | :---: |
| Rooms & Beds | `src/assets/landing/cutouts/feature-rooms-beds.webp` | `36.5 KiB` | `DDC988126305` | `77.6%` |
| Student Roster | `src/assets/landing/cutouts/feature-student-roster.webp` | `30.5 KiB` | `E5EC36EC344A` | `79.8%` |
| Fees & Payments | `src/assets/landing/cutouts/feature-fees-payments.webp` | `29.8 KiB` | `F774B94244CA` | `71.2%` |
| Daily Operations | `src/assets/landing/cutouts/feature-daily-ops.webp` | `30.3 KiB` | `C3487C432474` | `73.1%` |

---

## Page 4 — Security Obsessed (`SecurityObsessedSection.tsx`)

Upgraded the upper-right focal padlock & keys cluster into a 3-layer `<ParallaxScene>` (`maxTiltDeg={5}`, `perspective={900}`, zero duplicate mobile toggle clutter), removing `mix-blend-multiply` and the radial blur mask.

| Layer | File | Size | SHA-256 (prefix) | `depth` | `maxMove` | `maxRotate` |
| --- | --- | :---: | :---: | :---: | :---: | :---: |
| Layer 2 — Vault Halo | `src/assets/landing/spatial/security-l2-vault-halo.webp` | `78.1 KiB` | `90942FC85AB0` | `0.22` | `12px` | `1°` |
| Layer 3 — Padlock & Keys | `src/assets/landing/cutouts/security-keys-cluster.webp` | `35.7 KiB` | `1267CC826070` | `0.50` | `18px` | `2°` |
| Layer 4 — Emerald Seal | `src/assets/landing/spatial/security-l4-emerald-seal.webp` | `9.5 KiB` | `45625CB0EEE0` | `0.85` | `26px` | `3.5°` |

---

## Page 5 — Mobile Operations Portal (`MobileAppShowcaseSection.tsx`)

Wrapped the dark obsidian section in `<ParallaxScene>` (`maxTiltDeg={0}`, keeping typography and interactive phone tabs locked while 5 depth planes glide smoothly), removing `mix-blend-lighten` and the radial blur mask.

| Layer | File | Size | SHA-256 (prefix) | `depth` | `maxMove` | `maxRotate` |
| --- | --- | :---: | :---: | :---: | :---: | :---: |
| Layer 1 — Dark Atmosphere | `src/assets/landing/spatial/mobile-l1-obsidian-bg.webp` | `11.6 KiB` | `09A1ED31433D` | `0.08` | `10px` | `0°` |
| Layer 2 — Orbital Halo | Pure CSS ring | `0.0 KiB` | — | `0.26` | `14px` | `1°` |
| Layer 3a — Glass Hostel Cluster | `src/assets/landing/cutouts/mobile-warden-cluster.webp` | `40.1 KiB` | `C5D9AEBAD8FA` | `0.44` | `18px` | `1.5°` |
| Layer 3b — Live Phone Console | Crisp DOM bezel | `0.0 KiB` | — | `0.32` | `12px` | `1°` |
| Layer 4a — RFID Keycard | `src/assets/landing/spatial/mobile-l4-rfid-card.webp` | `10.7 KiB` | `7A8EB430D3B6` | `0.82` | `26px` | `3°` |
| Layer 4b — QR Glass Tile | `src/assets/landing/spatial/mobile-l4-qr-tile.webp` | `15.6 KiB` | `D6405A8A19D6` | `0.82` | `28px` | `3°` |
| Layer 5 — Rim Light Sheen | CSS `.mobile-ps-rimlight` | `0.0 KiB` | — | Stage-locked | `0px` | `0°` |

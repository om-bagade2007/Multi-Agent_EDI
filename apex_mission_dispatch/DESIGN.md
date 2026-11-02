---
name: Apex Mission Dispatch
colors:
  surface: '#ebfdff'
  surface-dim: '#bbe1e6'
  surface-bright: '#ebfdff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#d6faff'
  surface-container: '#cef5fa'
  surface-container-high: '#c9eff4'
  surface-container-highest: '#c3e9ef'
  on-surface: '#001f23'
  on-surface-variant: '#3d494c'
  inverse-surface: '#0e353a'
  inverse-on-surface: '#d1f8fd'
  outline: '#6d797d'
  outline-variant: '#bcc9cd'
  surface-tint: '#00687a'
  primary: '#00687a'
  on-primary: '#ffffff'
  primary-container: '#06b6d4'
  on-primary-container: '#00424f'
  inverse-primary: '#4cd7f6'
  secondary: '#0058be'
  on-secondary: '#ffffff'
  secondary-container: '#2170e4'
  on-secondary-container: '#fefcff'
  tertiary: '#006c49'
  on-tertiary: '#ffffff'
  tertiary-container: '#1bbd85'
  on-tertiary-container: '#00452e'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#acedff'
  primary-fixed-dim: '#4cd7f6'
  on-primary-fixed: '#001f26'
  on-primary-fixed-variant: '#004e5c'
  secondary-fixed: '#d8e2ff'
  secondary-fixed-dim: '#adc6ff'
  on-secondary-fixed: '#001a42'
  on-secondary-fixed-variant: '#004395'
  tertiary-fixed: '#6ffbbe'
  tertiary-fixed-dim: '#4edea3'
  on-tertiary-fixed: '#002113'
  on-tertiary-fixed-variant: '#005236'
  background: '#ebfdff'
  on-background: '#001f23'
  surface-variant: '#c3e9ef'
typography:
  headline-xl:
    fontFamily: Inter
    fontSize: 36px
    fontWeight: '700'
    lineHeight: 44px
  headline-xl-mobile:
    fontFamily: Inter
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
  headline-lg:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  headline-lg-mobile:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  headline-md:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
  body-lg:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 22px
  body-md:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
  telemetry-lg:
    fontFamily: JetBrains Mono
    fontSize: 20px
    fontWeight: '700'
    lineHeight: 26px
  telemetry-md:
    fontFamily: JetBrains Mono
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 20px
  telemetry-sm:
    fontFamily: JetBrains Mono
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
  label-caps:
    fontFamily: JetBrains Mono
    fontSize: 10px
    fontWeight: '600'
    lineHeight: 12px
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 0.75rem
  gutter-lg: 1rem
  margin: 0.75rem
  margin-lg: 1.25rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 0.75rem
  space-lg: 1rem
  space-xl: 1.5rem
---

## Brand & Style

This design system is engineered for mission-critical command centers, situational awareness displays, and multi-agency emergency telemetry consoles. The operational context demands split-second decision-making, 24/7 sustained visual ergonomics, zero extraneous latency, and unambiguous priority signaling under high-stress conditions.

The visual style blends aerospace glass-cockpit instrumentation with modern high-density defense console aesthetics:
- **Atmosphere:** Clean light-mode tactical enclosure ensuring high clarity and optical ease in well-lit ops rooms.
- **Instrumental Precision:** Crisp, hair-line visual dividers, micro-glow edge transitions, and distinct operational domain coloration.
- **Tone:** Authoritative, mission-critical, unyielding, and hyper-legible.
- **Behavioral Intent:** Eliminates visual noise, surfaces anomalies instantly via chromatic alert vectors, and organizes massive telemetry streams into scan-optimized structural tiers.

## Colors

The palette employs a clean light-mode base paired with luminescent, high-frequency status chromatic channels to deliver maximum figure-ground separation:

### Canvas & Surface Architecture
- **Base Canvas (`#f8fafc`):** Crisp light void serving as the foundation for the entire viewport.
- **Surface Level 1 (`#ffffff`):** Primary panel containment for module cards and telemetry grids.
- **Surface Level 2 (`#f1f5f9`):** Elevated utility trays, floating command bars, and active inspection drawers.
- **Surface Overlay (`rgba(248, 250, 252, 0.85)`):** Translucent tactical scrim with backdrop blur for situational radar heads-up overlays.

### Tactical Glass & Borders
- **Muted Structural Border (`#8aafb4`):** 1px boundary lines dividing grid columns, card perimeters, and modular bays, tinted with an industrial neutral tone.
- **Active Structural Border (`#cbd5e1`):** Focused panels, hovered data rows, and docked toolbars.

### Domain-Specific Neon Accents
- **Master Command / Telemetry:** Cyber Cyan (`#06b6d4`) with subtle illumination footprint (`rgba(6, 182, 212, 0.15)`).
- **Tactical / Police:** Sapphire Blue (`#3b82f6`) for law enforcement units, tactical perimeters, and security containment.
- **Medical / EMS:** Emerald Green (`#10b981`) for bio-metrics, hospital surge capacity, triage, and stable vitals.
- **Fire & Rescue:** Crimson Red (`#ef4444`) for high-severity hazards and structure fires, paired with Hazard Amber (`#f97316`) for apparatus staging and rescue operations.
- **Disaster / Hazmat:** Purple Magenta (`#a855f7`) for environmental threats, mass evacuation coordinates, and multi-agency overrides.

### Text & Telemetry Contrast Levels
- **Telemetry Primary (`#0f172a`):** Vital readouts, active coordinates, incident codes.
- **Telemetry Secondary (`#475569`):** Data field labels, timestamps, peripheral counts.
- **Telemetry Muted (`#8aafb4`):** Grid markings, inactive sensors, baseline tick marks using the updated neutral tone.

## Typography

The typographic hierarchy enforces a dual-engine structure: **Inter** handles narrative situational overviews, mission logs, and hierarchical interface anchors, while **JetBrains Mono** delivers monospaced certainty for coordinates, UTC timestamps, incident radio frequencies, callsigns, and telemetry tables.

### Rules & Formatting
- **Fixed Width Alignment:** All numerical outputs, sensor readings, and coordinate strings must use `JetBrains Mono` with `font-variant-numeric: tabular-nums` to eliminate jitter during real-time data streaming.
- **Micro Labels:** `label-caps` must render in all caps with `letter-spacing: 0.08em` for field identifiers (e.g., `LAT/LONG`, `ETA`, `STATUS`, `FREQ`).
- **Emergency Priority:** Critical incident titles leverage `headline-md` or `headline-lg` with tight negative tracking (`-0.015em`) for immediate impact without encroaching on viewport space.

## Layout & Spacing

The layout operates on a compact, data-dense 12-column grid engine optimized for ultra-wide command monitors, standard multi-display console setups, and portable field tactical terminals.

### Spatial Rhythm
- **Density Strategy:** Screen real estate is treated as critical operational asset space. Gaps and margins remain compact (`space-xs` through `space-md` predominate) to allow simultaneous visualization of GIS maps, telemetry charts, incident queues, and dispatch logs without scrolling.
- **Docked HUD Frames:** Peripheral panels (radio channels, unit matrices) snap directly to canvas edges with 1px border intersections, ensuring zero dead zones across multi-window consoles.
- **Adaptive Reflow:**
  - **Ultra-Wide / Desktop (> 1440px):** 3-to-4 column modular cockpit (Left: CAD incident stream, Center: GIS/HUD map, Right: Dispatch routing & telemetry status).
  - **Tactical Tablet / Laptop (768px - 1439px):** 2-column layout; HUD map prioritizes top or center with collapsable incident and communications drawers.
  - **Field Handheld (< 768px):** Single-column stacked triage interface; critical actions pinned to thumb-accessible lower dock.

## Elevation & Depth

Visual hierarchy is established strictly through light surface stratification, selective backdrop filters, and precise tactical borders rather than heavy drop shadows.

### Atmospheric Tiers
1. **Bedrock Canvas (`#f8fafc`):** Base coordinate grids, radar background sweep canvas, and dead spaces.
2. **Docked Containers (`#ffffff`):** Bound by `1px solid #8aafb4`. Contains operational modules, unit rosters, and chronological logs.
3. **Floating HUD Panels & Modals (`rgba(255, 255, 255, 0.9)`):** Backed by `backdrop-filter: blur(12px)` and framed by `1px solid #cbd5e1`.
4. **Threat State Alerting:** Active hazard panels project an inner perimeter shadow and clean high-contrast border (`box-shadow: inset 0 0 0 1px #ef4444, 0 4px 12px rgba(239, 68, 68, 0.15)`).
5. **Coordinate Focus & Hover:** Telemetry nodes elevate with cyan-charged highlights (`box-shadow: 0 0 12px rgba(6, 182, 212, 0.2)`).

## Shapes

The design system enforces crisp, low-radius geometric precision (`roundedness: 1`, 0.25rem / 4px base radius) reflecting engineered aerospace chassis and hardened military hardware.

- **Panels & Modules:** 4px radius (`0.25rem`) provides maximum boundary clarity between dense widgets while softening sharp micro-corners.
- **Interactive Badges & HUD Elements:** Micro-chamfered or 2px–4px radius to preserve visual alignment with monospace data blocks.
- **Status Indicators:** Strict geometrical motifs—pulsing 6px circular beacons, 45-degree tactical slashes, and sharp 1px reticle corners on targeting and tracking HUDs.

## Components

### Buttons & Tactical Triggers
- **Primary Dispatch Action:** Cyber Cyan background (`#06b6d4`), text `#ffffff` (Inter 600), 4px radius. On hover: high-intensity cyan glow (`box-shadow: 0 0 14px rgba(6, 182, 212, 0.35)`).
- **Secondary / Acknowledge:** Surface base (`#f1f5f9`), border `1px solid #cbd5e1`, text `#0f172a`. Active state illuminates border to `#06b6d4`.
- **Emergency Priority Action (Override/Mayday):** Crimson background (`#ef4444`), text `#ffffff`, pulsing glow (`0 0 20px rgba(239, 68, 68, 0.4)`).

### Status Pills & Incident Chips
- Constructed with monospaced label typography (`label-caps`), subtle fill (10% domain color), and high-visibility 1px border.
- **Police Unit Chip:** `rgba(59, 130, 246, 0.1)` fill, `#3b82f6` border, `#1d4ed8` text.
- **EMS Unit Chip:** `rgba(16, 185, 129, 0.1)` fill, `#10b981` border, `#047857` text.
- **Fire Unit Chip:** `rgba(239, 68, 68, 0.1)` fill, `#ef4444` border, `#b91c1c` text.
- **Hazmat Unit Chip:** `rgba(168, 85, 247, 0.1)` fill, `#a855f7` border, `#7e22ce` text.

### Telemetry Lists & CAD Queues
- Dense, zebra-free row layout divided by `1px solid #8aafb4`.
- Left-aligned 3px vertical color-bar indicating unit branch and incident priority level.
- Hover interaction triggers immediate background shift to `rgba(241, 245, 249, 0.8)` with zero transition lag for instantaneous operator feedback.

### Input Fields & Frequency Dialers
- Background: `#ffffff` embedded inset with `1px solid #8aafb4`.
- Focus state: `1px solid #06b6d4` with `box-shadow: 0 0 8px rgba(6, 182, 212, 0.2)`.
- Monospaced inputs for search queries, filter commands, GPS coordinates, and patch codes.

### Checkboxes & Binary Toggles
- Custom square glyphs (14px x 14px) with 2px radius, `#f1f5f9` fill, `#cbd5e1` border.
- Active state renders high-contrast `#06b6d4` core with sharp geometric check vector.

### Telemetry Cards & Module Bays
- Header features integrated utility status: all-caps label (`label-caps`), UTC clock or latency readout, and modular collapse/maximize icon.
- Reticle corner markers (`2px` tick accents on top-left and bottom-right corners) indicate tactical sensor feeds.

### Specialized Radar HUD & Map Overlays
- Vector coordinate grids using hairline `#8aafb4` styling.
- Live asset markers: Dynamic circular blips with radial pulsing rings matching branch taxonomy (`#3b82f6`, `#10b981`, `#ef4444`).
- Directional velocity vectors indicated via 1px dashed leader lines terminating in unit callsign labels.
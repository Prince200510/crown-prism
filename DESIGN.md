# CrownPrism Design System

CrownPrism uses the **Crown Ecosystem** design language tailored for desktop-grade file productivity.

## Color Palette

| Token | Hex | Purpose |
|---|---|---|
| `--cf-primary` | `#7C3AED` | Primary actions, active tabs, focus rings |
| `--cf-primary-hover` | `#6D28D9` | Primary hover state |
| `--cf-accent` | `#A78BFA` | Dark-mode highlights |
| `--cf-lavender` | `#C4B5FD` | Subtle dark-mode brand accents |
| `--cf-deep` | `#4C1D95` | Logo anchor & high-contrast accents |
| Dark Background | `#0C0A14` | Primary dark workspace canvas |
| Dark Elevated | `#171321` | Sticky bar, sidebars, panels |
| Dark Card | `#201A30` | Elevated tool & page cards |
| Light Background | `#F8F9FD` | Primary light workspace canvas |
| Light Surface | `#FFFFFF` | Cards, panels, document sheets |
| Light Text | `#171526` | Primary readable body copy |
| Dark Text | `#F5F3FF` | Primary dark-mode text |
| Secondary Text | `#8E8A9F` | Metadata, hints, captions |
| Success / Warning / Error / Info | `#10B981` / `#F59E0B` / `#EF4444` / `#3B82F6` | Semantic validation & compliance states |

## Category Accents

- **PDF**: `#EF4444`
- **Word & Docs**: `#2563EB`
- **Excel & Sheets**: `#16A34A`
- **PowerPoint & Slides**: `#F97316`
- **Images**: `#8B5CF6`
- **Privacy & Security**: `#0D9488`
- **Compression**: `#DB2777`

## Typography & Geometry

- **Interface**: `Inter` (loaded via `next/font/google`)
- **Display Headings**: `Manrope`
- **Technical Specs / Byte Counts / Dimensions**: `JetBrains Mono` with `font-variant-numeric: tabular-nums`
- **Spacing**: Strict 4px / 8px rhythm
- **Radii**: `12px` buttons/inputs, `14px` cards, `16px–20px` workspaces & dropzones
- **Iconography**: Original geometric SVG `CrownPrismLogo` + crisp vector icons (`lucide-react`); zero emojis as interface icons
- **Accessibility**: WCAG 2.2 AA contrast, keyboard command palette (`Ctrl+K` / `Cmd+K`), explicit `:focus-visible` rings, and `@media (prefers-reduced-motion: reduce)` support.

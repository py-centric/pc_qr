# design.md -- pc_qr UI/UX Contract

## Design Tokens

### Web (`@pycentric/m3e-web-kit` CSS Custom Properties)

Components never hard-code hex values. All colors, radii, and typography bind to CSS tokens:

- Foreground modules: `var(--pc-text-primary)` (fallback `currentColor`)
- Quiet-zone background: `var(--pc-bg-surface)` (fallback `transparent`)
- Countdown ring active arc: `var(--pc-accent)`
- Countdown ring track / container border: `var(--pc-border)`
- Error state text & border: `var(--md-sys-color-error, currentColor)`
- Surface radius: `var(--m3e-shape-md, 12px)`

### Flutter (`Theme.of(context).colorScheme`)

- Foreground modules: `colorScheme.onSurface`
- Quiet-zone background: `colorScheme.surface`
- Countdown ring active arc: `colorScheme.primary`
- Countdown ring track: `colorScheme.outlineVariant`
- Error state: `colorScheme.error`

## Tri-Theme Support

All components inherit the active theme without theme-specific branching:
- Light (Default)
- Dark
- High-Contrast Gold (WCAG AAA contrast preserved because QR foreground/background map directly to `onSurface`/`surface` and `--pc-text-primary`/`--pc-bg-surface`)

## Accessibility (WCAG 2.2 AA)

- `QrCode` / `PcQrCode`: exposes `role="img"` + `aria-label` (Web) and `Semantics(image: true, label: ...)` (Flutter).
- `RotatingQr`: announces token refresh and error states via `aria-live="polite"` (Web) and `Semantics(liveRegion: true)` (Flutter); disables smooth ring transitions when `prefers-reduced-motion: reduce` (Web) or `MediaQuery.disableAnimationsOf(context)` (Flutter) is active.
- `QrScanner` / `QrScanView`: always provides a keyboard-operable manual code entry fallback alongside camera scanning; all buttons meet >= 44px touch target height.
- Visible focus indicators are preserved on all interactive controls.

## Responsive Tiers

| Tier | Width | Layout Behavior |
|---|---|---|
| Compact | `< 600px` | Single-column QR card (200px default QR), stacked scanner viewport + manual input |
| Medium | `600px - 839px` | Centered card (240px QR), inline manual input row |
| Expanded | `840px - 1199px` | Side-by-side QR display + metadata/actions or scanner + manual fallback |
| Ultra | `>= 1200px` | Constrained max-width card (`480px`) to prevent oversized scannable distortion |

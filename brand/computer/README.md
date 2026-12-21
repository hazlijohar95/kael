# kael.computer

Kael has two mascots, chosen by colour scheme: **hooded** in dark mode and **white hair** in light mode. Each folder contains a complete set. The compact loader and wordmarks work with either one. Open [the interactive preview](index.html) in a browser; it follows your system theme, and its buttons force dark or light.

Link previews (`og.png`, `social.png`), the home screen icon and the web app manifest can't follow the viewer's theme, so they always use the hooded set.

![Kael link preview](hooded/og.png)

## Files

| Asset | Size | Use |
| --- | --- | --- |
| `white-hair.png`, `hooded.png` | 1254 × 1254 | Transparent illustrations for large placements |
| `mascot.svg`, `mascot.png` | 32 × 32 grid, 512 px PNG | Pixel mascot for product screens |
| `loading.svg`, `loading.gif` | 32 × 32 grid, 192 px GIF | Typing mascot with floating cubes and blinking cursor |
| `loading-small.svg`, `loading-small.gif` | 24 × 10 grid, 144 × 60 GIF | Compact loader for buttons and inline feedback |
| `cubes.svg` | 24 × 10 | Static compact loader |
| `favicon.svg`, `favicon.ico`, `favicon-*.png` | 16, 32, 48 px | Simplified face for browser tabs |
| `apple-touch-icon.png` | 180 × 180 | Home screen icon |
| `og.png`, `social.png` | 1200 × 630 | Horizontal and stacked link previews |
| `logo-on-dark.png`, `logo-on-light.png` | 2070 × 480 | Transparent logos for dark and light surfaces |
| `avatar.png` | 1024 × 1024 | Profile picture with room for circular cropping |
| `wordmark-on-*.svg` | Scalable | Outlined domain name |
| `icon-192.png`, `icon-512.png` (hooded) | as named | Web app manifest icons, safe to mask |
| `site.webmanifest` | | Web app manifest, using the hooded icons |

The three cubes represent the choices you make for each agent. Violet is the model, cyan is the sandbox and amber is the tool set. Keep their order and colours consistent.

## Loading state

Use multiples of 32 px for the mascot and 24 px for the compact loader. Use a static source for reduced motion. Give the status text the plain meaning of the current operation. Remove the status when the operation finishes.

```html
<div role="status">
  <picture>
    <source media="(prefers-color-scheme: dark) and (prefers-reduced-motion: reduce)" srcset="/hooded/mascot.svg">
    <source media="(prefers-color-scheme: dark)" srcset="/hooded/loading.svg">
    <source media="(prefers-reduced-motion: reduce)" srcset="/white-hair/mascot.svg">
    <img src="/white-hair/loading.svg" width="96" height="96" alt="">
  </picture>
  Starting agent…
</div>
```

If the site has its own theme toggle rather than following the system, swap the `src` from your theme code instead of using `media`.

For a small indicator, use `/cubes.svg` and `/loading-small.svg` at 48 × 20. The GIF files loop continuously for clients that lack SVG animation support.

## Website metadata

These examples assume the contents of this kit are available at the site root. Tab icons follow the system theme; browsers that ignore `media` on icons use the last matching one, the hooded `favicon.ico`.

```html
<link rel="icon" href="/white-hair/favicon.svg" type="image/svg+xml" media="(prefers-color-scheme: light)">
<link rel="icon" href="/hooded/favicon.svg" type="image/svg+xml" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/hooded/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="apple-touch-icon" href="/hooded/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#F6F5FA" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0B0B0F" media="(prefers-color-scheme: dark)">
<meta property="og:title" content="kael.computer">
<meta property="og:description" content="Run coding agents with any model, any sandbox, any tools.">
<meta property="og:image" content="https://kael.computer/hooded/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="A hooded Kael at a laptop with three cubes representing the model, sandbox and tools.">
<meta name="twitter:card" content="summary_large_image">
```

## Rebuild

Run `pnpm --filter @kael/brand build`, or `build:gif` to regenerate the GIFs too with ImageMagick 7. The script uses the two PNG originals, Space Grotesk SemiBold and JetBrains Mono, and the hand-drawn grids in [pixels.mjs](pixels.mjs). Both fonts use the SIL Open Font License 1.1. The [generation prompts](prompts.md) describe the two source illustrations.

## Logo in a page

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="/hooded/logo-on-dark.png">
  <img src="/white-hair/logo-on-light.png" width="414" height="96" alt="kael.computer">
</picture>
```

# Kael brand assets

Kael has two kinds of brand asset:

- **The mark** (`assets/`, built by `generate.mjs`): three reagent-coloured strokes, for the repository, npm, the CLI and anywhere that needs one colour or a very small size.
- **The mascots** ([`computer/`](computer/README.md), built by `computer/build.mjs`): the pixel casters for kael.computer, hooded in dark mode and white-haired in light mode. All website icons, link previews and the web app manifest live there.

Both use the tokens in [BRAND_LEXICON.md](../BRAND_LEXICON.md). Edit a script, then rebuild both:

```sh
pnpm --filter @kael/brand build
```

Text is converted to outlines, so every file renders the same without the fonts installed. `pnpm --filter @kael/brand build:gif` also regenerates the mascot GIFs; it needs ImageMagick 7.

## Files

| File | Size | Use |
| --- | --- | --- |
| `assets/mark.svg` | 64×64 | The mark on a transparent ground, for dark backgrounds |
| `assets/mark-mono.svg` | 64×64 | One colour (`currentColor`), for print, embossing and single-ink use |
| `assets/wordmark.svg` | 245×112 | Mark and `kael`, for dark backgrounds |
| `assets/wordmark-light.svg` | 245×112 | Mark and `kael`, for light backgrounds |
| `assets/social-preview.png` | 1280×640 | GitHub repository social preview |
| `assets/banner.svg`, `banner.png` | 1280×320 (PNG at 2×) | README header |

## Website

Use the mascot kit: see [computer/README.md](computer/README.md) for the head tags, the logo and the loading state.

## Rules

- Keep the three strokes in their reagent colours: violet stem, cyan upper arm, amber lower arm. Don't recolour, reorder or rotate them.
- Use the mono mark where only one colour is possible; never a two-colour version.
- Leave clear space around the mark of at least half its width.
- Don't draw or reference any game's characters, orbs or art alongside the mark.

Fonts: [Space Grotesk](https://github.com/floriankarsten/space-grotesk) and [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), both under the SIL Open Font License 1.1. The outlines in these files are derived from them.

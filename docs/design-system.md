# Design system: editorial mono

Off-white page, black ink, heavy rules, square corners and no shadows.
Tokens and primitives live in `src/app/globals.css`.

## Colour tokens

| Token | Use |
| --- | --- |
| `canvas` | Page background |
| `fg` | Ink: text, rules, bars, filled buttons |
| `muted`, `faint` | Secondary text |
| `raised`, `line` | Hover and selected fill, quiet borders |
| `success`, `danger` | Rising and falling, the only colour in the system |

Use tokens, not Tailwind's stock palette.

## Type

`font-display` is Space Grotesk (headings, wordmark). `font-sans` is Space Mono
(everything else). Both are self-hosted through Fontsource.

## Primitives

| Class | Use |
| --- | --- |
| `title`, `eyebrow`, `section-bar`, `wordmark`, `link` | Headings and links |
| `card`, `card-inset`, `card-empty` | Ruled box, nested box, empty state |
| `btn` with `btn-primary` or `btn-secondary` | Buttons |
| `badge` | Square status or class label |
| `meter`, `meter-fill` | Horizontal data bar |

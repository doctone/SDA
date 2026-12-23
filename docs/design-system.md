# Design system: cut paper

Navy paper, cream ink, hand-lettered type and pieces that look cut out and laid
on top. Tokens and primitives live in `src/app/globals.css`.

## Colour tokens

| Token | Use |
| --- | --- |
| `canvas` | Page background |
| `panel`, `raised` | Surfaces; `raised` for table heads and hover |
| `line` | Dividers and quiet borders |
| `fg`, `muted`, `faint` | Text, strongest first |
| `accent` | Primary action and "Required" only, always with `fg` text |
| `gold` | Data bars, highlights, eyebrows, focus ring |
| `teal` | Offset shadow under page titles |
| `success`, `danger` | Run status |

Use tokens, not Tailwind's stock palette.

## Type

Shantell Sans (self-hosted through `@fontsource-variable/shantell-sans`) for
everything. Add `tabular-nums` to columns of figures.

## Primitives

| Class | Use |
| --- | --- |
| `title`, `eyebrow`, `link` | Page heading, small caps label, text link |
| `card`, `card-inset`, `card-empty` | Main surface, nested surface, empty state |
| `btn` with `btn-primary` or `btn-secondary` | Buttons |
| `tag`, `badge` | Cream paper label, status or class label |
| `meter`, `meter-fill` | Horizontal data bar |

# Design

Brief: a calm, precise tool. The code is the only bold thing on the page; everything around it is
quiet paper, hairline rules and plain words. The look borrows from print: a cool paper white, one
process-cyan accent from registration marks, ruler ticks on the preview frame.

## Colors

| Token        | Hex       | Role |
|--------------|-----------|------|
| `--ink`      | `#14181F` | Text; the default code color |
| `--paper`    | `#F4F5F2` | Page background, a cool matte white |
| `--sheet`    | `#FFFFFF` | Fields, the preview frame, the default code background |
| `--graphite` | `#545D69` | Secondary text, hints, rules (5.9:1 on paper) |
| `--register` | `#00739F` | The one accent: selected type, primary button (white text 5.2:1), focus ring, the highlighted site name |
| `--hold`     | `#9A5200` | Warnings (5.3:1 on paper), always with a "!" |
| `--stop`     | `#B3261E` | Errors (6.4:1 on paper), always with a "×" |

Color is never the only signal: warnings and errors carry a symbol and words.

## Type and shape

- System UI fonts for everything; system mono with tabular figures for the code's details
  ("Version 3 · 29×29 modules"), payloads and passwords. No webfonts, so nothing is fetched.
- Sentence case everywhere. Square corners (2 px at most), 1 px rules, no shadows or cards.
- Every control is at least 44 px tall and wide, with a visible 3 px focus ring.

## Layout

- Desktop: the form on the left, the preview on the right and sticky, so the code stays in view
  while you type. Phone: one column, the preview under the form.
- The preview frame is a white square with ruler ticks at two corners. Under it, one mono line of
  facts, then the actions: Download PNG (primary), Download SVG, Copy image, Share, Print Wi-Fi card.
- Read: one status line saying whether this browser can read codes, the two ways in (camera,
  picture), then the result as ruled rows. A link's site name is shown large and highlighted, with
  the full address under it, so the reader looks at where it goes before deciding to open it.

# Tabiki Hand

Use Tabiki Hand for a traveller’s trip title, day names and short notes. Keep times, fares, buttons, warnings and booking details in print.

## Use the pen

The [base stylesheet](../../src/styles/base.css) imports [tabiki-hand.css](../../src/styles/tabiki-hand.css). Put `tabiki-hand` on the words that the traveller wrote. The parent sets the size and line height.

The face shares the printed baseline. Allow four pixels above a title for tall marks. Keep overflow visible when names mix scripts.

The browser uses local fonts for Japanese, Thai and Arabic. The Thai face uses a 94 percent scale to give stacked marks more room. The body font and the system handle other scripts.

Use `tabiki-stamp` on the printed booking status. The text stays in the page. The broken outline uses the text colour. Its size follows the words.

## Rebuild the font

Use Python 3.13 in a virtual environment. Run these commands from the repository root.

```sh
python -m pip install -r fonts/tabiki-hand/requirements.txt
python fonts/tabiki-hand/build.py
python fonts/tabiki-hand/check.py
```

The build writes [one WOFF2 file](../../public/fonts/tabiki-hand.woff2). The app stores it with the other offline files. The browser needs no font service or Python packages.

## What the check proves

The check rebuilds the font in memory and compares every byte. HarfBuzz shapes the sample names, the accent pairs and repeated letters.

| Proof     | Result                                                   |
| --------- | -------------------------------------------------------- |
| Font      | 407 code points and 727 glyphs in 51,360 bytes           |
| Accents   | 202 letters match their decomposed forms                 |
| Repeats   | 912 adjacent pairs have different outlines               |
| Title     | Portugal Sample uses 221.44 of 232 pixels at 32 pixels   |
| Day names | The widest uses less than 150 of 168 pixels at 17 pixels |
| Stop      | The 40 pixel loop leaves the 24 pixel symbol clear       |

The test also checks `letters`, `coffee` and `Mississippi`. It limits the font, seven marks and stylesheet together to 60,000 bytes.

The [browser scenario](../../features/design/tabiki-hand.feature) cuts the connection before it loads the font. It checks the trip title and mixed scripts.

## Drawings and licence

Tabiki owns the original drawings. The [MIT licence](../../LICENSE) covers the font, source code and marks. The font also carries the licence in its name table.

- [strokes.py](strokes.py) describes each stroke of the alphabet and digits. The pen changes its path for repeats and the last letter of a word.
- [signs.py](signs.py) adds original accents, punctuation, arrows and other letters. [build.py](build.py) places the accents at anchors and sets pair spacing.
- [pen.py](pen.py) varies the pressure with speed and direction. A fixed seed keeps every build consistent.
- The [seven SVGs](../../src/assets/pen) use original paths. The ring, arrow, tick and underline follow the pen. The tape and stub show cut paper. The broken stamp shows a booking.

No glyph uses another font or a traced drawing. The local fallback fonts remain on the device.

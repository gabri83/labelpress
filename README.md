# LabelPress

A tiny, dependency-free label maker for DYMO LabelWriter printers — including old ones like the **LabelWriter 400 Turbo** that DYMO's current software no longer supports.

It's a single HTML file. Open it in a browser, type your text, pick a roll size, and print. The printer talks to your Mac/PC through the normal system print driver (CUPS on macOS), so you don't need any DYMO application at all.

![screenshot](screenshot.png)

## Why this exists

DYMO Label v8 is a 32-bit-era app that breaks on recent macOS and Apple Silicon, and DYMO Connect dropped support for older printers like the 400 Turbo. But the printer itself still works fine through the OS print system. LabelPress replaces only the dead part — the label designer — and hands the print job to the driver you already have.

## Features

- Runs entirely in the browser, offline, from one file. No install, no build step, no dependencies.
- **Label types** — *Address*, *Ingredients* and *General*. Each type remembers its own roll, text, font size and alignment, so switching between address and food labels doesn't undo your setup.
- **Address book / saved recipes** — save the current label under a name and reuse it with one click. Each type has its own list (see below).
- Roll presets for common DYMO labels (99010, 99012/30321, 99014, 11354, 11356) plus a custom W×H.
- Exact-size output — the print page is generated at the label's real millimetre dimensions via CSS `@page`, so it prints 1:1 with no scaling.
- **Auto-fit**: shrinks the font until the text fits the label.
- **Allergen bolding** for UK/EU food labels (Ingredients type) — auto-bolds the 14 FSA allergens (egg, soya, milk, wheat, nuts…) and common foods made from them (butter, cheese, cream, yoghurt, whey, semolina, couscous…), or bold any words yourself with `**double asterisks**`. Plant-based look-alikes are left alone: *cocoa butter*, *coconut milk*, *cream of tartar*.
- **Dates** — `{today}` prints today's date and `{today+30}` the date in 30 days (also `+2w`, `+6m`, `-1`), e.g. `Best before {today+30}`. Handy in a saved recipe.
- **Copies** — print several of the same label in one go (or several of each, with an address list).
- **QR codes** — `{qr:https://…}` adds a QR code on the right of the label (up to 213 characters). Built in, no library or internet needed.
- **Sender line** (Address type) — a small return address printed above every address, with a rule under it.
- **Address lists** (Address type) — load a `.csv` or `.xlsx`, tick the rows you want, and print one label per row (see below).
- Left / centre / right alignment, adjustable margin.
- Remembers your last label of each type between sessions.
- **Direct USB printing (experimental)** — prints straight to the printer over WebUSB, with no OS print driver at all (see below).

## Saving addresses and recipes

Every label type has its own saved list: **Address book**, **Saved recipes** and **Saved labels**.

- Type the label, then click **Save**. The name defaults to the first line (the recipient, for an address); type a different one in the name box if you like.
- Click a saved entry to load it into the Text box. Edit it and click **Save** again to update it.
- **Tick** entries to print several at once: the Print buttons then print the ticked entries (times **Copies**) instead of the Text box. **Tick all** / **Untick all** apply to the entries shown.
- Click **×** to delete an entry. A search box appears once a list has more than six entries.

Saved items live in this browser's local storage only. They are tied to this browser and to where `index.html` sits on disk, so moving the file or clearing site data loses them. Use **Export backup** to download everything as one `.json` file, and **Import backup** to load it back (entries with the same name are replaced).

## Printing from an address list

Pick the **Address** label type, then click **Load CSV / Excel…** and pick a `.csv` (comma, semicolon or tab separated) or an `.xlsx` (the first sheet is used). The file is read in the browser and never uploaded or stored.

- The **Text** box becomes a template with one `{Column}` field per column. Rearrange the fields, put two on one line (`{City} {Postcode}`), add fixed text or `**bold**`, and delete the ones you don't want. Lines whose fields are empty for a row are left out.
- Tick the rows to print; ticking one also previews it. **Filter** narrows a long list, and **Select all** applies to the rows currently shown.
- Untick **First row is column names** if the file has no header; the fields are then `{A}`, `{B}`, `{C}`…
- **Print N labels…** sends one label per page to the system dialog; **Print N via USB** sends them one after another. Auto-fit is applied to each label separately.

Old `.xls` files aren't supported — save them as `.xlsx` or CSV. Postcodes that Excel stored as numbers have already lost their leading zeros in the file; format that column as text before saving.

## Direct USB printing (experimental)

The **Direct USB** panel talks to the LabelWriter directly from the browser over WebUSB: it rasterises the label to a 300 dpi 1-bit bitmap and streams the LabelWriter raster protocol to the printer's bulk endpoint. No CUPS queue, no DYMO helper, no driver — which means it keeps working even on an OS that has dropped support for the printer's driver (e.g. macOS releases without Rosetta / classic CUPS drivers).

Chrome or Edge only (WebUSB). To use it: click **Connect printer**, pick your LabelWriter, then **Print via USB**. The `Rotate 90°` toggle orients the bitmap along the feed direction (on for address/ingredient labels).

Status: **verified end to end on a LabelWriter 400 Turbo (macOS 27, Apple Silicon)** — prints a correct label with no driver installed at all. The command constants live at the top of the WebUSB block in `index.html`; other LabelWriter models may need a small tweak.

Troubleshooting:
- **Printer not in the picker** — reseat its USB / dock connection so the OS re-enumerates it, then reconnect.
- **"claim"/"busy" error on connect** — the OS print queue is holding the device; pause or remove the DYMO queue in your printer settings, replug, and reconnect.

## Use it

Open `index.html` in Chrome, Edge, or Safari. Then:

1. Choose the **label type**: Address, Ingredients or General.
2. Choose your **label roll** (or Custom and enter the size in mm).
3. Type or paste your **text**, or click a saved entry. Use new lines for address labels; long ingredient lists wrap automatically.
4. Optional: wrap words in `**asterisks**` to bold them. For Ingredients, allergens are bolded automatically.
5. Leave **Auto-fit** on, or untick it and set an exact font size.
6. Click **Print / Save as PDF…**, choose your DYMO printer, and print at **100% / Actual size** (turn off "Scale to fit").

### Print settings that matter

- Scale: **100%** / Actual size — never "Fit to page".
- Paper size: pick the matching DYMO label. On macOS the 400 Turbo's 36×89 label is listed as **30321** (US part no.), the same label as the European **99012**. If your exact size isn't listed, use the browser's custom paper size.

## Compatibility note

LabelPress depends on your OS still having a working print driver for the printer. For the 400 Turbo that driver is currently provided by CUPS/the system. If a future OS release removes it, no design app can bring the printer back — that's a hardware-support limit, not something this tool controls.

## Tests

The app needs no install, but its behaviour is covered by browser tests (Playwright, Chromium): label types, allergen rules, dates, saved items, address lists, the sender line, QR codes (decoded with an independent reader) and the USB raster bytes. They run on every push and pull request in GitHub Actions. To run them yourself:

```bash
npm install
npx playwright install chromium
npm test
```

## Contributing

It's one file — `index.html`. Roll presets live in the `ROLLS` array, the allergen list in `ALLERGENS`, and each label type's defaults in `MODES` / `DEFAULTS`, all near the top of the `<script>`. Please run `npm test` before sending a PR. PRs welcome.

## License

MIT — see [LICENSE](LICENSE).

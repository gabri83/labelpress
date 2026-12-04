// Behaviour tests for LabelPress. Every test opens index.html in a fresh
// browser profile, so local storage starts empty.
const { test, expect } = require("@playwright/test");
const path = require("path");

const APP = "file://" + path.resolve(__dirname, "../index.html");
const JSQR = require.resolve("jsqr/dist/jsQR.js");

/* open the app; window.print() records the labels it would print instead of
   opening a dialog, and confirm() dialogs are accepted */
async function open(page, { time } = {}) {
  if (time) await page.clock.setFixedTime(new Date(time));
  await page.addInitScript(() => {
    window.__printed = [];
    window.print = () => {
      const batch = document.body.classList.contains("batch");
      const labels = batch ? [...document.querySelectorAll("#batch .label")] : [document.getElementById("label")];
      // the label's lines as text: <br> and the sender line end a line
      const lines = l => { const c = l.cloneNode(true);
        c.querySelectorAll("br, .sender").forEach(e => e.after("\n"));
        return c.textContent.trim(); };
      window.__printed.push(labels.map(lines));
    };
  });
  page.on("dialog", d => d.accept());
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(APP);
  return errors;
}
const printed = page => page.evaluate(() => window.__printed);
const bold = page => page.$$eval("#content strong", els => els.map(e => e.textContent));
const setType = (page, t) => page.click(`#mode button[data-v=${t}]`);
const csv = (name, body) => ({ name, mimeType: "text/csv", buffer: Buffer.from(body) });

/* stand-in printer: records each USB transfer */
async function fakeUsb(page) {
  await page.evaluate(() => {
    window.__usb = [];
    usbDev = { transferOut: async (ep, data) => { window.__usb.push([...data]); } };
    usbEpOut = 1;
  });
}

test.describe("label types", () => {
  test("each type shows its own controls", async ({ page }) => {
    const errors = await open(page);
    await expect(page.locator("#listSection")).toBeVisible();
    await expect(page.locator("#senderRow")).toBeVisible();
    await expect(page.locator("#allergenRow")).toBeHidden();
    await expect(page.locator("#savedTitle")).toHaveText("Address book");

    await setType(page, "ingredients");
    await expect(page.locator("#listSection")).toBeHidden();
    await expect(page.locator("#senderRow")).toBeHidden();
    await expect(page.locator("#allergenRow")).toBeVisible();
    await expect(page.locator("#savedTitle")).toHaveText("Saved recipes");

    await setType(page, "general");
    await expect(page.locator("#allergenRow")).toBeHidden();
    await expect(page.locator("#savedTitle")).toHaveText("Saved labels");
    expect(errors).toEqual([]);
  });

  test("each type keeps its own text, roll and alignment", async ({ page }) => {
    await open(page);
    await page.fill("#text", "My address");
    await page.click("#align button[data-v=right]");
    await setType(page, "ingredients");
    await page.fill("#text", "My recipe");
    await page.selectOption("#roll", "4");
    await setType(page, "address");
    await expect(page.locator("#text")).toHaveValue("My address");
    await expect(page.locator("#align button[data-v=right]")).toHaveAttribute("aria-pressed", "true");
    await setType(page, "ingredients");
    await expect(page.locator("#text")).toHaveValue("My recipe");
    await expect(page.locator("#roll")).toHaveValue("4");
  });

  test("settings survive a reload", async ({ page }) => {
    await open(page);
    await setType(page, "ingredients");
    await page.fill("#text", "Kept");
    await page.reload();
    await expect.poll(() => page.evaluate(() => mode)).toBe("ingredients");
    await expect(page.locator("#text")).toHaveValue("Kept");
  });

  test("settings from the version before label types are carried over", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("labelpress",
      JSON.stringify({ roll: "0", text: "Old milk label", size: "9", allergen: true, autofit: false, align: "right" })));
    await open(page);
    expect(await page.evaluate(() => mode)).toBe("ingredients");
    await expect(page.locator("#text")).toHaveValue("Old milk label");
    await expect(page.locator("#size")).toHaveValue("9");
    expect(await bold(page)).toEqual(["milk"]);
  });
});

test.describe("allergens", () => {
  const cases = [
    ["wheat flour, sugar, free-range eggs", ["wheat", "eggs"]],
    ["butter, buttermilk, cheese, double cream, yoghurt, whey", ["butter", "buttermilk", "cheese", "cream", "yoghurt", "whey"]],
    ["cocoa butter, coconut milk, coconut cream, cream of tartar", []],
    ["peanut butter, oat milk", ["peanut", "oat"]],
    ["May contain nuts. Nutmeg, coconut.", ["nuts"]],
    ["semolina, durum, couscous, bulgur, celeriac", ["semolina", "durum", "couscous", "bulgur", "celeriac"]],
  ];
  for (const [text, expected] of cases) {
    test(`bolds: ${text}`, async ({ page }) => {
      await open(page);
      await setType(page, "ingredients");
      await page.fill("#text", text);
      expect(await bold(page)).toEqual(expected);
      // the USB renderer uses the same rules
      const usb = await page.evaluate(t => lineToRuns(t).filter(r => r.b).map(r => r.t), text);
      expect(usb).toEqual(expected);
    });
  }

  test("only on Ingredients labels", async ({ page }) => {
    await open(page);
    await page.fill("#text", "1 Fish Lane, Milk Street");
    expect(await bold(page)).toEqual([]);
  });
});

test.describe("text", () => {
  test("**double asterisks** bold, and HTML is shown as text", async ({ page }) => {
    await open(page);
    await page.fill("#text", "**Bold** plain <b>x</b>");
    expect(await bold(page)).toEqual(["Bold"]);
    await expect(page.locator("#content")).toHaveText("Bold plain <b>x</b>");
  });

  test("date fields", async ({ page }) => {
    await open(page, { time: "2027-01-31T10:00:00" });
    await page.fill("#text", "{today}|{today+30}|{today+2w}|{today+1m}|{today+13m}|{today-1}");
    await expect(page.locator("#content")).toHaveText(
      "31 Jan 2027|2 Mar 2027|14 Feb 2027|28 Feb 2027|29 Feb 2028|30 Jan 2027");
  });

  test("auto-fit shrinks long text and grows back for short text", async ({ page }) => {
    await open(page);
    await page.fill("#text", "word ".repeat(300));
    expect(Number(await page.inputValue("#size"))).toBeLessThan(7);
    await page.fill("#text", "short");
    await expect(page.locator("#size")).toHaveValue("7");
  });

  test("print page is the label's exact size", async ({ page }) => {
    await open(page);
    await page.selectOption("#roll", "4");
    expect(await page.$eval("#pagesize", s => s.textContent)).toBe("@page{size:101mm 54mm;margin:0}");
  });
});

test.describe("saved items", () => {
  test("save, load, update and delete", async ({ page }) => {
    await open(page);
    await page.fill("#text", "Alice Smith\n1 High St");
    await page.click("#savedSave");
    await page.fill("#text", "Bob Jones\n2 Low Rd");
    await expect(page.locator("#savedName")).toHaveValue("");   // a new address, not an edit of Alice
    await page.click("#savedSave");
    const names = () => page.$$eval("#savedRows .item button:not(.del)", b => b.map(x => x.firstChild.textContent));
    expect(await names()).toEqual(["Alice Smith", "Bob Jones"]);

    await page.locator("#savedRows .item", { hasText: "Alice" }).locator("button").first().click();
    await expect(page.locator("#text")).toHaveValue("Alice Smith\n1 High St");
    await page.fill("#text", "Alice Smith\n9 New Rd");
    await page.click("#savedSave");
    await expect(page.locator("#savedInfo")).toHaveText("Updated “Alice Smith”.");

    await page.reload();
    expect(await names()).toEqual(["Alice Smith", "Bob Jones"]);
    await page.locator("#savedRows .item", { hasText: "Bob" }).locator(".del").click();
    expect(await names()).toEqual(["Alice Smith"]);
  });

  test("each type has its own list", async ({ page }) => {
    await open(page);
    await page.click("#savedSave");
    await setType(page, "ingredients");
    await expect(page.locator("#savedRows .item")).toHaveCount(0);
  });

  test("backup export and import", async ({ page }) => {
    await open(page);
    await page.fill("#text", "Alice Smith\n1 High St");
    await page.click("#savedSave");
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#savedExport")]);
    const file = await download.path();

    await page.evaluate(() => localStorage.clear());
    await page.goto("about:blank");
    await page.goto(APP);
    await page.evaluate(() => { localStorage.clear(); });
    await page.reload();
    await expect(page.locator("#savedRows .item")).toHaveCount(0);
    await page.setInputFiles("#savedFile", file);
    await expect(page.locator("#savedInfo")).toHaveText("Imported 1 item.");
    await expect(page.locator("#savedRows .item")).toHaveCount(1);
  });

  test("ticked entries print instead of the Text box, with copies", async ({ page }) => {
    await open(page);
    for (const t of ["Alice Smith\n1 High St", "Bob Jones\n2 Low Rd", "Cat Lee\n3 Mid Way"]) {
      await page.fill("#text", t);
      await page.click("#savedSave");
    }
    await page.fill("#text", "Not this one");
    await page.locator("#savedRows .item", { hasText: "Alice" }).locator("input").check();
    await page.locator("#savedRows .item", { hasText: "Cat" }).locator("input").check();
    await page.fill("#copies", "2");
    await expect(page.locator("#printBtn")).toHaveText("Print 4 labels…");
    await page.click("#printBtn");
    const pages = (await printed(page))[0].map(t => t.split("\n")[0]);
    expect(pages).toEqual(["Alice Smith", "Alice Smith", "Cat Lee", "Cat Lee"]);
    await expect(page.locator("#content")).toHaveText(/Not this one/);   // preview put back

    await page.click("#savedNone");
    await page.fill("#copies", "1");
    await expect(page.locator("#printBtn")).toHaveText("Print / Save as PDF…");
  });
});

test.describe("address list", () => {
  const FILE = csv("people.csv",
    "Name;Street;City;Postcode\nAlice Smith;1 High St;London;N1 1AA\nBob Jones;;Leeds;LS1 2BB\n");

  test("one label per ticked row, empty fields dropped", async ({ page }) => {
    await open(page);
    await page.setInputFiles("#listFile", FILE);
    await expect(page.locator("#text")).toHaveValue("{Name}\n{Street}\n{City}\n{Postcode}");
    await expect(page.locator("#savedSection")).toBeHidden();
    await page.click("#listAll");
    await page.fill("#copies", "2");
    await expect(page.locator("#printBtn")).toHaveText("Print 4 labels…");
    await page.click("#printBtn");
    const labels = (await printed(page))[0];
    expect(labels).toHaveLength(4);
    expect(labels[2]).toBe("Bob Jones\nLeeds\nLS1 2BB");
  });

  test("removing the list restores the Text box", async ({ page }) => {
    await open(page);
    await page.fill("#text", "Before");
    await page.setInputFiles("#listFile", FILE);
    await page.click("#listClear");
    await expect(page.locator("#text")).toHaveValue("Before");
    await expect(page.locator("#savedSection")).toBeVisible();
  });
});

test.describe("sender line", () => {
  test("printed small above every address, Address type only", async ({ page }) => {
    await open(page);
    await page.fill("#sender", "From: G. Rossi, London");
    await expect(page.locator("#content .sender")).toHaveText("From: G. Rossi, London");
    await page.setInputFiles("#listFile", csv("a.csv", "Name\nAlice\nBob\n"));
    await page.click("#listAll");
    await page.click("#printBtn");
    expect((await printed(page))[0]).toEqual(["From: G. Rossi, London\nAlice", "From: G. Rossi, London\nBob"]);

    await setType(page, "general");
    await expect(page.locator("#content .sender")).toHaveCount(0);
  });
});

test.describe("QR codes", () => {
  /* decode a QR matrix drawn on a canvas with jsQR, an independent reader */
  async function roundTrip(page, strings) {
    await page.addScriptTag({ path: JSQR });
    return page.evaluate(strings => strings.map(s => {
      const M = qrEncode(s), mod = 4, q = 4, n = M.length, size = (n + 2 * q) * mod;
      const c = document.createElement("canvas"); c.width = c.height = size;
      const x = c.getContext("2d");
      x.fillStyle = "#fff"; x.fillRect(0, 0, size, size); x.fillStyle = "#000";
      M.forEach((row, j) => row.forEach((on, i) => { if (on) x.fillRect((i + q) * mod, (j + q) * mod, mod, mod); }));
      const r = jsQR(x.getImageData(0, 0, size, size).data, size, size);
      return { version: (n - 17) / 4, ok: !!r && r.data === s };
    }), strings);
  }

  test("error correction matches the QR standard's worked example", async ({ page }) => {
    await open(page);
    // ISO/IEC 18004 annex: "01234567", version 1-M
    const ec = await page.evaluate(() => rsEC(
      [0x10,0x20,0x0c,0x56,0x61,0x80,0xec,0x11,0xec,0x11,0xec,0x11,0xec,0x11,0xec,0x11], 10));
    expect(ec).toEqual([0xa5,0x24,0xd4,0xc1,0xed,0x36,0xc7,0x87,0x2c,0x55]);
    // and for every block size used: data + EC is a valid codeword (all syndromes zero)
    const bad = await page.evaluate(() => {
      const out = [];
      for (const [n, ...groups] of QR_BLOCKS.slice(1)) for (const [, len] of groups) {
        const data = Array.from({ length: len }, (_, i) => (i * 37 + n) & 255), cw = data.concat(rsEC(data, n));
        for (let i = 0; i < n; i++) {
          let s = 0; for (const c of cw) s = gfMul(s, GF_EXP[i]) ^ c;
          if (s) out.push([n, len, i]);
        }
      }
      return out;
    });
    expect(bad).toEqual([]);
  });

  test("every version (1–10) decodes", async ({ page }) => {
    await open(page);
    // the longest text that fits each version at level M
    const caps = [14, 26, 42, 62, 84, 106, 122, 152, 180, 213];
    const strings = caps.flatMap(n => [n, n + 1].filter(k => k <= 213).map(k => "https://x.io/" + "a".repeat(k - 13)));
    strings.push("Zürich café ☕", "A", "HTTPS://EXAMPLE.COM/PATH?Q=1&R=2");
    const results = await roundTrip(page, strings);
    expect(results.filter(r => !r.ok)).toEqual([]);
    expect(new Set(results.map(r => r.version)).size).toBe(10);
  });

  test("{qr:…} draws a code on the label and the USB bitmap", async ({ page }) => {
    await open(page);
    await page.fill("#text", "Consulate\n{qr:https://example.com/a}");
    await expect(page.locator("#qr svg")).toBeVisible();
    await expect(page.locator("#content")).toHaveText("Consulate");   // the field's line is dropped
    await page.addScriptTag({ path: JSQR });
    const decoded = await page.evaluate(() => {
      const c = drawLabelCanvas(), d = c.getContext("2d").getImageData(0, 0, c.width, c.height);
      const r = jsQR(d.data, c.width, c.height);
      return r && r.data;
    });
    expect(decoded).toBe("https://example.com/a");
  });

  test("too long a text warns instead of drawing", async ({ page }) => {
    await open(page);
    await page.fill("#text", "x {qr:" + "a".repeat(214) + "}");
    await expect(page.locator("#qr")).toBeHidden();
    await expect(page.locator("#fitInfo")).toContainText("QR text too long");
  });
});

test.describe("direct USB", () => {
  test("bitmap follows the alignment", async ({ page }) => {
    await open(page);
    await page.fill("#text", "Centred");
    // dark-pixel bounds of the unrotated bitmap: [left gap, right gap]
    const gaps = () => page.evaluate(() => {
      const c = drawLabelCanvas(), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let lo = c.width, hi = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] < 128) { const x = (i / 4) % c.width; lo = Math.min(lo, x); hi = Math.max(hi, x); }
      return [lo, c.width - 1 - hi];
    });
    await page.click("#align button[data-v=center]");
    const [l, r] = await gaps();
    expect(Math.abs(l - r)).toBeLessThan(6);
    await page.click("#align button[data-v=right]");
    const [, r2] = await gaps();
    expect(r2).toBeLessThan(l);
  });

  test("streams the LabelWriter raster commands, once per copy", async ({ page }) => {
    await open(page);
    await fakeUsb(page);
    await page.fill("#copies", "2");
    await page.click("#usbRotate");   // unrotated: one raster line per label row
    await page.evaluate(() => usbPrint());
    const sent = await page.evaluate(() => window.__usb.flat());
    const job = sent.slice(0, sent.length / 2);
    expect(sent.slice(sent.length / 2)).toEqual(job);

    // 89 × 36 mm at 300 dpi
    const w = Math.round(89 / 25.4 * 300), h = Math.round(36 / 25.4 * 300), bpl = Math.ceil(w / 8);
    expect(job.slice(0, 8)).toEqual([0x1b, 0x42, 0, 0x1b, 0x44, bpl, 0x1b, 0x4c]);
    expect(job[8] + job[9] * 256).toBe(h);
    expect(job.length).toBe(10 + h * (1 + bpl) + 2);
    expect(job.slice(-2)).toEqual([0x1b, 0x45]);
    for (let r = 0; r < h; r++) expect(job[10 + r * (1 + bpl)]).toBe(0x16);
  });
});

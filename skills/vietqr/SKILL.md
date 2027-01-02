---
name: vietqr
description: Generate or decode VietQR bank-transfer QR codes (NAPAS 247 / EMVCo) for Vietnamese banks, with CRC16 validation and PNG/SVG output. Use when the user asks for a payment QR, "QR thanh toán", "mã QR chuyển khoản", "tạo QR VietQR", "quét mã chuyển tiền", needs to parse a VietQR string, look up a bank by SWIFT/BIC code ("mã SWIFT", "SWIFT code của Techcombank"), look up a bank BIN (Vietcombank 970436, MB 970422, ...), or integrate Vietnamese bank-transfer payments.
license: MIT
compatibility: Requires Node.js 22+ (runs npx -y @vn-skills/cli). No network access needed.
metadata:
  author: vn-skills
  version: '0.1.0'
---

# VietQR

Build and parse **VietQR** payloads: the EMVCo merchant-presented QR format used by every Vietnamese bank app for
inter-bank transfers (NAPAS 247 service `QRIBFTTA`). Everything runs offline; the bank BIN list ships with the CLI.

## When to use

- "Tạo mã QR chuyển 500k vào Vietcombank số tài khoản X, nội dung Y"
- "Generate a payment QR for invoice #123"
- "What bank/account/amount is in this QR string?" (decode + CRC check)
- "Which BIN is Techcombank?"

## How to do it

All commands print JSON when piped (or with `--json`). Inside this repo use `pnpm vn-skills` instead of `npx -y @vn-skills/cli`.

1. **Build a QR** (dynamic QR with amount + note):

   ```bash
   npx -y @vn-skills/cli vietqr build --bank VCB --account 0011001234567 --amount 500000 --note "Thanh toan don 123" --out qr.png
   ```

   Output (JSON):

   ```json
   {
     "ok": true,
     "payload": "00020101021238540010A0000007270124000697043601100011001234567 ...6304XXXX",
     "bank": { "bin": "970436", "code": "VCB", "shortName": "Vietcombank" },
     "amount": 500000,
     "note": "Thanh toan don 123",
     "file": "qr.png",
     "warnings": []
   }
   ```

   - `--bank` accepts a BIN (`970436`), a code (`VCB`), a short name (`Vietcombank`) or a common alias (`MB`, `Vietin`).
   - Omit `--amount` for a **static** QR (payer types the amount). Add `--static` to force it.
   - `--out file.svg` writes SVG; `--ascii` prints the QR in the terminal; `--data-url` adds a base64 PNG to the JSON.
   - Show the user the payload **and** the image path. Never retype the payload by hand; copy it from the output.

2. **Decode a QR string** (after scanning the image with any QR reader):

   ```bash
   npx -y @vn-skills/cli vietqr parse "00020101021238530010A000000727012300069704230109mynamebvh0208QRIBFTTA53037045405500005802VN62080804test6304AB76"
   ```

   Check `crcValid` and `isVietQR` before trusting `bank`, `account`, `amount`, `note`. Other tag 62 sub-fields are
   returned by ID in `additionalData` (build with `--data 05=ORDER123`); vn-skills does not interpret them.

   Parse also reports `kind` (`account` for `QRIBFTTA`, `card` for `QRIBFTTC`, otherwise `other`) and, when the QR
   carries them, `merchantName`, `merchantCity` and `merchantCategoryCode`. vn-skills does not interpret other service
   codes.

   **From an image** (PNG only): `npx -y @vn-skills/cli vietqr decode qr.png` reads the QR and prints the same fields
   plus `payload`. It fails with `no QR code found` when the image has no readable QR; ask the user for a sharper,
   uncropped PNG (convert screenshots or JPEGs to PNG first). The MCP tool `vietqr_decode` accepts `path` (server file)
   or `data` (base64 PNG or `data:image/png;base64,` URL, max 5 MB and 20 megapixels; exactly one of the two) for remote servers.

3. **Find a bank**: `npx -y @vn-skills/cli vietqr banks techcom` (empty query lists all 58 banks with BIN/code/name).

4. **Custom banks**: add `--banks banks.json` (JSON array of `{bin, code, shortName, name, swift?, vietqr?, keywords?}`) to `vietqr build|parse|decode|banks`, or to `@vn-skills/mcp`, to add or override banks. vn-skills does not verify user-supplied entries. Errors: `READ_ERROR`, `INVALID_BANKS`.

Library use (TypeScript): `import { buildVietQR, parseVietQR, findBank } from '@vn-skills/core'`.

## Printable card

For "in mã QR", "bảng QR quầy" or a QR to print/send with the bank, account and amount in words, add `--template card|print` (SVG only; `.png` gives `UNSUPPORTED_FORMAT`):

```bash
npx -y @vn-skills/cli vietqr build --bank VCB --account 0011001234567 --amount 500000 --template card --account-name "NGUYEN VAN A" -o card.svg
```

The MCP `vietqr_build` tool returns the same SVG as `card` when `template` is set. `--account-name` is display text only, not in the payload.

## Shop logo

For "chèn logo cửa hàng vào giữa mã QR", add `--logo logo.png` (PNG only; needs `-o`). The QR is built at error-correction level H and the logo is centred on a white plate of at most 22% of the QR side. Errors: `LOGO_NEEDS_OUT`, `LOGO_READ_ERROR`, `INVALID_OPTION`. With `--template card|print`, `--logo logo.png|logo.svg` instead puts the logo in the card header beside the bank name (never over the QR); MCP `vietqr_build` takes a `logo` data URL (PNG/SVG base64, max 256 KB), core error `INVALID_LOGO`. The user supplies the logo and is responsible for the right to use it; vn-skills ships no bank or NAPAS logos. Always test-scan the printed result with a banking app before using it.

```bash
npx -y @vn-skills/cli vietqr build --bank VCB --account 0011001234567 --amount 500000 --logo logo.png -o qr.png
```

## No `npx` (claude.ai, Claude API)

If `npx` is unavailable (no network, Node.js missing), run the bundled Python 3 script (standard library only, offline) from the skill folder. It prints the same JSON as the CLI but cannot write PNG/SVG (`--out` returns an error; use the Node CLI for images).

```bash
python3 scripts/vietqr.py build --bank VCB --account 0011001234567 --amount 500000 --note "don 123"
python3 scripts/vietqr.py parse "00020101021238530010A000000727012300069704230109mynamebvh0208QRIBFTTA53037045405500005802VN62080804test6304AB76"
python3 scripts/vietqr.py banks techcom
```

## Rules and gotchas

- **Amount is integer VND.** "500k" means 500000; "1,5 triệu" means 1500000. The CLI rejects decimals and shorthand: convert first (e.g. `vn-skills numfmt parse 500k`), then pass the plain integer to `--amount`.
- **Note is sanitized**: diacritics removed, only `A-Z a-z 0-9` and spaces, max 25 characters. Tell the user if it was changed (see `warnings`).
- **Do not invent BINs.** If the bank is unknown, run `vietqr banks <query>` and ask the user to pick.
- The CRC (tag 63) is CRC-16/CCITT-FALSE over the payload up to and including `6304`. The tool computes it; do not edit the payload after building.
- A QR for a card number uses service `QRIBFTTC` (`--card`); account transfers use `QRIBFTTA` (default).
- The payload format follows NAPAS "QR Switching v1.5.2" / EMVCo MPQR; see [references/vietqr-spec.md](references/vietqr-spec.md) for the field layout.

## Common mistakes to avoid

- Writing the note with Vietnamese diacritics (many bank apps garble it).
- Using the SWIFT code or the bank's 3-letter code as the BIN. The BIN is 6 digits starting with 9704/5460/4225/4587/9633.
- Typing spaces inside the account number: they are removed (grouped numbers like `0011 0012 34567` are fine) and a warning shows both values; check the account.
- Passing an amount with `,` separators such as `"1,000"`. It is accepted as 1000 VND, but in Vietnamese `,` is the decimal mark, so `buildVietQR` adds a warning naming the input and the value it was read as. Pass plain digits (`1000`) to avoid ambiguity.
- Putting the amount in the note instead of tag 54.
- Trusting a scanned payload without checking `crcValid`.
- Promising payment confirmation. This skill only builds/validates QR offline; it is not a cổng thanh toán, so it cannot xác nhận (confirm) that a transfer arrived.

---
name: vn-money-words
description: Convert VND amounts to Vietnamese words ("1.200.000 đồng" -> "một triệu hai trăm nghìn đồng") with correct rules for mốt/lăm/tư, lẻ/linh, nghìn/ngàn, zero groups and very large numbers (tỷ tỷ). Use for invoices, contracts, receipts, bank transfer forms, "số tiền bằng chữ", "đọc số tiền thành chữ", "viết bằng chữ", "đọc số", "số thứ tự", "thứ nhất", "số bằng chữ", "viết số thành chữ", "đọc văn bản", "chuyển số thành chữ trong câu", "chuẩn hóa văn bản cho TTS", "text to speech", "bằng chữ tiếng Anh", "in words", "bilingual contract", or any time an amount must be spelled out in Vietnamese.
license: MIT
compatibility: Requires Node.js 22+ (runs npx -y @vn-skills/cli).
metadata:
  author: vn-skills
  version: '0.1.0'
---

# Money in Vietnamese words (số tiền bằng chữ)

Deterministic, tested reading of integer VND amounts. Use it instead of writing the words yourself; the edge cases
(`105` → "một trăm **lẻ** năm", `1005` → "một nghìn **không trăm lẻ** năm", `24` → "hai mươi **tư**") are easy to get wrong.

## When to use

- "Số tiền bằng chữ" on hóa đơn / hợp đồng / phiếu thu / ủy nhiệm chi.
- Bank transfer notes that must spell the amount.
- Any UI or document that needs the amount in words next to the digits.

## How to do it

Inside this repo use `pnpm vn-skills` instead of `npx -y @vn-skills/cli`.

```bash
npx -y @vn-skills/cli money words 1200000
# một triệu hai trăm nghìn đồng
npx -y @vn-skills/cli money words 1.200.000 --capitalize --chan
# Một triệu hai trăm nghìn đồng chẵn
npx -y @vn-skills/cli money words 2500000 --thousand ngàn --odd linh
# hai triệu năm trăm ngàn đồng
```

English ("bằng chữ tiếng Anh", "in words" on bilingual contracts): `money words 1200000 --en` → `one million two hundred thousand dong`
(short scale, no "and", hyphenated 21–99, default unit `dong`, below 10^21; combines with `--plain`, `--unit`, `--capitalize`;
`--thousand`, `--odd`, `--no-tu`, `--chan` are ignored). Core: `lang: 'en'`; MCP: `lang: 'en'`.

Plain numbers (not money, e.g. "ba mươi (30) ngày"): `money words 30 --plain` → `ba mươi`. `--plain` cannot be combined
with `--unit` or `--chan`. MCP: `vn_money_to_words` with `plain: true`.

### Decimals (số thập phân)

`money words 8,5 --plain` → `tám phẩy năm`; `3.14` → `ba phẩy một bốn`; `0,05` → `không phẩy không năm`; `-8.5` → `âm tám phẩy năm`.
The integer part is read as a cardinal, then `phẩy`, then each fraction digit on its own. Source: Unicode CLDR `common/rbnf/vi.xml`,
rule set `%spellout-cardinal` (`x.x: << phẩy >>`, `-x: âm >>`; Unicode licence). Strings like `1.200` and `1,200` still mean 1200
(thousands separator). Numbers in exponent notation (`1e-7`) return `INVALID_AMOUNT`: pass a string. Decimals with `--en` return
`INVALID_OPTIONS`. Digit limit applies to integer and fraction together. `money words` without `--plain` still rejects fractions.
Core: `numberToWords('8,5')`; MCP: `vn_money_to_words` with `plain: true`.

### Ordinals (số thứ tự)

`money words 4 --ordinal` → `thứ tư`; 1 → `thứ nhất`, 2 → `thứ nhì` (`--second hai` → `thứ hai`), other n → `thứ ` + cardinal
(`24` → `thứ hai mươi tư`). Integers ≥ 1 only; `--ordinal` implies `--plain` and cannot be combined with `--unit`, `--chan` or `--en`.
Core: `numberToWords(4, { ordinal: true })`; MCP: `vn_money_to_words` with `ordinal: true`.
Source: Unicode CLDR `common/rbnf/vi.xml`, rule set `%spellout-ordinal` (Unicode licence).

JSON output: `{ "ok": true, "amount": "1200000", "words": "một triệu hai trăm nghìn đồng" }`.

Options:

| Flag               | Effect                                                   |
| ------------------ | -------------------------------------------------------- |
| `--thousand ngàn`  | southern "ngàn" instead of "nghìn"                       |
| `--odd linh`       | "linh" instead of "lẻ" for x0y (105 → một trăm linh năm) |
| `--no-tu`          | read 24 as "hai mươi bốn" instead of "hai mươi tư"       |
| `-u, --unit ""`    | change/remove the unit word (default "đồng")             |
| `-c, --capitalize` | capital first letter (invoice style)                     |
| `--chan`           | append "chẵn" when the amount is a round thousand        |
| `--plain`          | read a plain number without "đồng" (30 → ba mươi)        |

Library: `moneyToWords(1200000, { capitalize: true })` and `numberToWords(2024)` from `@vn-skills/core`.

### Words to digits (chữ sang số)

```bash
npx -y @vn-skills/cli money parse "một triệu hai trăm nghìn đồng"
# { "ok": true, "value": "1200000", "negative": false, "unit": "đồng", "chan": false }
```

Library: `wordsToNumber(text)`; MCP tool `vn_money_parse`. Inverse of `money words`: accepts every form it produces
(nghìn/ngàn, lẻ/linh, mốt, tư/bốn, lăm/năm, `âm`, `chẵn`, trailing unit, capitalised). `value` is an exact digit string.
Errors: `EMPTY` (blank/non-string), `INVALID_WORDS` (unknown word or impossible order, e.g. colloquial "trăm rưỡi").

### Text for TTS (đọc văn bản)

```bash
npx -y @vn-skills/cli money speak "Đơn 1.250.000đ giao ngày 08/02/2019, gọi 0912 345 678"
echo "giảm 15%" | npx -y @vn-skills/cli money speak - --pretty
```

Library: `toSpokenText(text)`; MCP tool `vn_text_speech_normalize` (`{ text }`). Returns `{ text, changes, skipped }`;
`changes` are `{ start, end, original, spoken, kind }` and `skipped` are `{ start, end, original, reason }` (offsets index
the original text). Tokens are checked in this order, and the rest of the text is kept byte-for-byte:

1. `phone`: digits (spaces/dots/dashes, optional `+84`) accepted by `parsePhone`, read digit by digit.
2. `date`: full `dd/mm/yyyy` that is a valid date → `ngày … tháng … năm …`. Invalid dates (`31/02/2024`) and partial forms
   (`8/2019`, `08/02`) stay unchanged and are `skipped`.
3. `money`: number + `đ`/`₫`/`đồng`/`vnđ`/`VND` (`.` groups thousands) or shorthand (`500k`, `1tr2`, `2 tỷ`) → `moneyToWords`.
4. `percent`: integer + `%` → `<số> phần trăm`.
5. `number`: integer, optionally `.`-grouped or negative → `numberToWords`.

Decimals (`1,5`, `3.14`) are left unchanged and `skipped` with reason `decimal`. Empty input → `EMPTY`.

## Rules implemented

See [references/reading-rules.md](references/reading-rules.md). Summary:

- Maximum 1000 digits (`MAX_MONEY_DIGITS`, sign and separators excluded); longer amounts return `INVALID_AMOUNT`.
- Groups of three digits with scale words `nghìn`, `triệu`, `tỷ`; above 10¹² the scale repeats: `nghìn tỷ`, `triệu tỷ`, `tỷ tỷ`.
- `mười` for 10–19, `mươi` for 20–90; `mốt` for x1 (x ≥ 2), `lăm` for x5 (x ≥ 1), `tư` for x4 (x ≥ 2, optional).
- `lẻ`/`linh` when tens = 0 and units > 0 inside a group that has hundreds (or is not the leading group).
- Non-leading groups with hundreds = 0 read `không trăm`; groups that are entirely 0 are skipped.
- `0` → "không đồng"; negatives get "âm" in front.
- Inputs: integers only (number, bigint, or string with `.`/`,` thousands separators). `moneyToWords` rejects decimals: VND has no sub-unit (only `--plain` reads them).

## Common mistakes to avoid

- Rounding or truncating amounts before converting. Convert the exact integer.
- Mixing "nghìn" and "ngàn" in one document; pick one via `--thousand`.
- Forgetting "không trăm" (1.005.000 → "một triệu **không trăm lẻ năm** nghìn đồng").
- Forgetting the unit or "chẵn" convention your template uses; ask or follow the existing document style.

## Without npx (offline fallback)

If `npx` is unavailable (no network or Node.js), run the bundled Python 3 script (standard library only) from the skill folder:

```bash
python3 scripts/money_words.py words 1200000 --thousand nghin --odd le
python3 scripts/money_words.py parse "một triệu hai trăm nghìn đồng"
```

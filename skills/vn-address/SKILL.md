---
name: vn-address
description: Parse, normalise and convert Vietnamese addresses using the post-01/07/2025 administrative structure (34 provinces, 3,321 wards, no districts) with fuzzy matching for missing diacritics and abbreviations (TP.HCM, Q.1, P. Bến Nghé). Converts old addresses (63 tỉnh, quận/huyện) to the new 2-level structure via the official old→new ward mapping. Use for "địa chỉ mới sau sáp nhập", "schema.org", "JSON-LD", "địa chỉ website", "chuyển đổi địa chỉ", "đổi địa chỉ cũ sang mới", "chuyển hàng loạt địa chỉ", "file CSV địa chỉ", "tỉnh nào sau sáp nhập", "sổ đỏ", "thửa đất", "tờ bản đồ", address validation, shipping/e-commerce forms, or when the user mentions phường/xã/tỉnh.
license: MIT
compatibility: Requires Node.js 22+ (runs npx -y @vn-skills/cli). Data is bundled; no network.
metadata:
  author: vn-skills
  version: '0.1.0'
---

# Vietnamese addresses (34 provinces, 2025+)

Since **01/07/2025** Vietnam has 34 provinces/cities and a two-level structure: `street, ward (phường/xã/đặc khu), province`.
Districts (quận/huyện/thị xã) no longer exist. Models trained before 2025 still produce 63 provinces and districts;
this skill fixes that with bundled data and an old→new mapping. See [references/address-rules.md](references/address-rules.md).

## When to use

- "Địa chỉ này giờ thuộc tỉnh nào / phường nào?" or "convert this address to the new format".
- Normalising user-typed addresses (no diacritics, abbreviations, missing commas) for forms, shipping, invoices.
- Listing provinces/wards, checking that a ward exists, getting postal codes.

## How to do it

Inside this repo use `pnpm vn-skills` instead of `npx -y @vn-skills/cli`. Output is JSON when piped.

1. **Convert an old address** (most common request):

   ```bash
   npx -y @vn-skills/cli address convert "12 Nguyễn Huệ, P. Bến Nghé, Q.1, TP.HCM"
   ```

   ```json
   {
     "ok": true,
     "mappingType": "merged",
     "old": {
       "province": "Thành phố Hồ Chí Minh",
       "district": "Quận 1",
       "ward": "Phường Bến Nghé",
       "street": "12 Nguyễn Huệ"
     },
     "new": {
       "province": { "code": "79", "fullName": "Thành phố Hồ Chí Minh" },
       "ward": { "code": "26740", "fullName": "Phường Sài Gòn", "postalCode": "..." },
       "formatted": "12 Nguyễn Huệ, Phường Sài Gòn, Thành phố Hồ Chí Minh"
     },
     "candidates": [{ "fullName": "Phường Sài Gòn", "isDefault": true }],
     "confidence": 0.98,
     "warnings": []
   }
   ```

   `mappingType` is one of `unchanged`, `merged`, `divided`, `province-only`, `already-new`.
   When it is **`divided`**, the old ward was split: show all `candidates` and ask the user which one (street/house number decides). Never silently pick.

2. **Parse / normalise** a current address:

   ```bash
   npx -y @vn-skills/cli address parse "12 nguyen hue, phuong sai gon, hcm"
   ```

   Returns `province`, `ward`, `street`, `formatted`, `confidence`, `matches` (how each part matched: exact / alias / fuzzy / abbreviation).
   Add `--legacy` to parse with the pre-2025 catalogue (province/district/ward) or `--new` to force the current one.

3. **Bulk convert** ("chuyển hàng loạt địa chỉ", "file CSV"): `address convert-file <file>` (`-` = stdin) reads one address per line and prints NDJSON (`line` is 1-based; failed lines give `{ ok: false, line, input, error }`). With `--csv --column <name>` it reads a CSV with a header and writes CSV with `new_address`, `new_ward_code`, `new_province_code`, `mapping_type`, `confidence`, `warnings` appended. For CSVs with separate columns use `--csv --province-column <name>` (required) plus optional `--district-column`, `--ward-column`, `--street-column` instead of `--column` (combining both gives `CONFLICTING_OPTIONS`); blank cells are left out and a blank province fails the row. Exit code 2 if any row failed (`converted N, failed M` on stderr).

   ```bash
   npx -y @vn-skills/cli address convert-file customers.csv --csv --column address > converted.csv
   ```

4. **Look things up**: `address provinces`, `address province "Gia Lai"`, `address wards "Tân Thành" -p "Tây Ninh"`.

5. **Former wards of a new ward** ("phường X gồm những phường cũ nào", "trước sáp nhập", "phường cũ nào nhập vào"): `address history <ward...> [-p <province>]` takes a new ward code or name and lists each old ward (with district and province) that maps to it, with the mapping flag `isDefault` and `otherNewWards` when the old ward was split. Errors: `EMPTY`, `NOT_FOUND` (add `--province`), `AMBIGUOUS` (same name in several provinces; add `--province`). MCP: `vn_address_history` (`{ ward, province? }`).

   ```bash
   npx -y @vn-skills/cli address history "Phường Sài Gòn" -p "Hồ Chí Minh"
   ```

6. **Land-certificate parcel line** ("sổ đỏ", "thửa đất", "tờ bản đồ"): `address parcel "<text>"` reads `tờ … thửa …` (either order, with or without `số`/`bản đồ`/`đất`, accents optional; `tổ 5` is a neighbourhood group, not a sheet) and converts the rest of the line as an old address. Returns `sheet`, `parcel`, `parcelCode`, `address` (`null` when nothing is left or it does not convert) and `rest`. A labelled `mã thửa` is passed through as written and never decoded. vn-skills does not look up parcels or zoning. Errors: `EMPTY`, `NOT_FOUND` (no sheet or parcel number). MCP: `vn_address_parcel` (`{ text }`).

   ```bash
   npx -y @vn-skills/cli address parcel "Thửa đất số 91, tờ bản đồ số 32, P. Bến Nghé, Q.1, TP.HCM"
   ```

MCP: when the client supports elicitation, `vn_address_convert` asks the user to pick the new ward for a `divided` address and returns `chosenBy` (`user` or `default`).

MCP: `vn_address_convert_batch` converts up to 1000 addresses in one call (`{ addresses: string[] }`) and returns per-row results plus `summary: { total, converted, failed }`; null, empty or non-string entries come back as failed rows (`ok: false` with an error code) instead of failing the whole call; use `address convert-file` for larger inputs.

### Website structured data / JSON-LD

For "schema.org", "JSON-LD" or "địa chỉ website" requests, `address convert --schema "<old address>"` prints the new address as a schema.org `PostalAddress` (the same object is `new.postalAddress` in `--json` and in the `vn_address_convert` result). `postalCode` is included only when the bundled ward has one. When the old ward was split, `--schema` uses the default ward and lists the `candidates:` on stderr: show them and ask, as for `divided` above. The ward → `addressLocality` / province → `addressRegion` mapping is this project's choice for the 2-level layout, not a rule from schema.org or Google. Check the result with Google's Rich Results Test.

Library: `parseAddress`, `convertAddress`, `toPostalAddress`, `convertAddresses`, `findProvince`, `searchWards`, `formerUnits`, `PROVINCES` from `@vn-skills/core`.

4. **Export the catalogue** (seed a DB/dropdown): `address export <provinces|wards|mapping|legacy-provinces|legacy-districts|legacy-wards> [--format json|csv|sql] [--out <file>]`. CSV/SQL start with a comment naming the dataset version, the decree and `SOURCES.md`; `--out` prints `{ ok, file, rows }`.

## Rules and gotchas

- Always write results as `street, ward, province` with full unit names (`Phường Sài Gòn, Thành phố Hồ Chí Minh`). Do not add a district.
- Confidence < 0.8 or any `warnings` → show the user what was matched and ask to confirm.
- Fuzzy matching is diacritics-insensitive, but some wards differ only by tone marks (Xã Văn Lang / Xã Văn Lăng). If the user typed diacritics, they are used to disambiguate; if not, mention the ambiguity.
- Legacy district names (e.g. "Quận 1") are **not** part of a new address; the tool warns when it sees one.
- Data provenance: see `packages/core/data/SOURCES.md` (MIT-licensed datasets derived from the National Statistics Office). Not an official government service.

## Common mistakes to avoid

- Guessing the new province from memory ("Bình Dương" and "Bà Rịa – Vũng Tàu" are now part of Thành phố Hồ Chí Minh; Bình Định is in Gia Lai; Thừa Thiên Huế is Thành phố Huế).
- Keeping the district when converting, or "converting" by just dropping it (ward names changed too).
- Assuming one old ward maps to one new ward; 471 old wards were split.

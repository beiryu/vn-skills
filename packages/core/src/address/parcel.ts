import { fail, type Result } from '../shared/result.js';
import { convertAddress, type ConvertedAddress } from './convert.js';

export interface ParcelRef {
  /** Map-sheet number (số tờ bản đồ), as written. */
  sheet: string | null;
  /** Parcel number (số thửa), as written. */
  parcel: string | null;
  /** Labelled parcel code (mã thửa), returned raw and never decoded. */
  parcelCode: string | null;
  /** The remaining text converted to the 2025 layout; null when nothing is left or it does not convert. */
  address: ConvertedAddress | null;
  /** Text left after removing the parcel wording. */
  rest: string;
}

// Same length as the input (NFC in, one char out per char), so indexes map back to the original.
const fold = (s: string) =>
  Array.from(s, (ch) => {
    if (ch === 'đ' || ch === 'Đ') return 'd';
    return ch.normalize('NFD')[0]!.toLowerCase();
  }).join('');

const CODE = /\bma\s+thua(?:\s+dat)?\s*[:.]?\s*([^,;\n]+)/;
const SHEET = /\bto(?:\s+ban\s+do)?(?:\s+so)?[\s:.]+(\d+)\b/;
const PARCEL = /\bthua(?:\s+dat)?(?:\s+so)?[\s:.]+(\d+)\b/;

/** Read a land-certificate parcel line ("tờ 32 thửa 91, xã …") and convert the address left over. */
export function parseParcelRef(text: unknown): Result<ParcelRef> {
  if (typeof text !== 'string' || !text.trim()) return fail('EMPTY', 'Provide a parcel line');
  const src = text.normalize('NFC');
  const folded = fold(src);
  const cut: Array<[number, number]> = [];
  const take = (re: RegExp, from: string): RegExpExecArray | null => {
    const m = re.exec(from);
    if (m) cut.push([m.index, m.index + m[0].length]);
    return m;
  };

  const code = take(CODE, folded);
  const codeText = code
    ? src.slice(code.index + code[0].length - code[1]!.length).split(/[,;\n]/)[0]!
    : null;
  // Blank the code so "mã thửa 12" is not read as a parcel number.
  const masked = code
    ? folded.slice(0, code.index) +
      ' '.repeat(code[0].length) +
      folded.slice(code.index + code[0].length)
    : folded;
  // Accept "tờ"/"to" only: "tổ 5" (tổ dân phố) folds to the same letters but is not a sheet.
  let sheet: RegExpExecArray | null = null;
  for (const m of masked.matchAll(new RegExp(SHEET.source, 'g'))) {
    if (/^t(?:o|ờ)$/i.test(src.slice(m.index, m.index + 2))) {
      sheet = m;
      cut.push([m.index, m.index + m[0].length]);
      break;
    }
  }
  const parcel = take(PARCEL, masked);
  if (!sheet && !parcel)
    return fail(
      'NOT_FOUND',
      'No sheet (tờ) or parcel (thửa) number found',
      'Write e.g. "tờ 32 thửa 91, <address>"',
    );

  let rest = '';
  let at = 0;
  for (const [a, b] of cut.sort((x, y) => x[0] - y[0])) {
    rest += src.slice(at, a) + ',';
    at = b;
  }
  rest += src.slice(at);
  rest = rest
    .split(/[,;\n]/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(', ');

  const out: ParcelRef = {
    sheet: sheet?.[1] ?? null,
    parcel: parcel?.[1] ?? null,
    parcelCode: codeText?.trim() || null,
    address: null,
    rest,
  };
  if (rest) {
    const r = convertAddress(rest);
    if (r.ok) {
      const { ok: _ok, ...addr } = r;
      out.address = addr;
    }
  }
  return { ok: true, ...out };
}

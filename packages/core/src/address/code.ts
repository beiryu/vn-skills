import { fail, type Result } from '../shared/result.js';
import {
  MAPPING,
  provinceByKey,
  wardByCode,
  legacyDistrictByCode,
  legacyProvinceByCode,
  legacyWardByCode,
  type LegacyDistrict,
  type LegacyProvince,
  type LegacyWard,
  type Province,
  type Ward,
} from './data.js';
import { MAX_BATCH_ADDRESSES, type ConvertCandidate } from './convert.js';

export type CodeLevel = 'ward' | 'district' | 'province';

export interface ConvertedCode {
  old: { province?: LegacyProvince; district?: LegacyDistrict; ward?: LegacyWard };
  new: { province: Province; ward?: Ward };
  mappingType: 'unchanged' | 'merged' | 'divided' | 'province-only';
  candidates: ConvertCandidate[];
  confidence: number;
  warnings: string[];
}

const LEVELS: CodeLevel[] = ['ward', 'district', 'province'];

/** Convert an old (pre-2025) ward, district or province code to the 2025 units using the bundled mapping. */
export function convertAddressCode(
  code: unknown,
  opts?: { level?: CodeLevel },
): Result<ConvertedCode> {
  if (code === null || code === undefined) return fail('EMPTY', 'Code is empty');
  if (typeof code !== 'string')
    return fail('INVALID_FORMAT', 'Code must be a string of digits', 'Pass the code as a string.');
  const c = code.trim();
  if (c === '') return fail('EMPTY', 'Code is empty');
  if (!/^\d+$/.test(c))
    return fail('INVALID_FORMAT', `Code "${c}" must contain digits only`, 'Use digits only.');

  const hits = LEVELS.filter(
    (l) =>
      (!opts?.level || opts.level === l) &&
      (l === 'ward'
        ? legacyWardByCode.has(c)
        : l === 'district'
          ? legacyDistrictByCode.has(c)
          : legacyProvinceByCode.has(c)),
  );
  if (hits.length === 0)
    return fail(
      'NOT_FOUND',
      opts?.level
        ? `No old ${opts.level} with code ${c}`
        : `No old ward, district or province with code ${c}`,
    );
  if (hits.length > 1)
    return fail(
      'AMBIGUOUS_CODE',
      `Code ${c} matches several levels (${hits.join(', ')})`,
      'Pass level: ward, district or province.',
    );

  const level = hits[0]!;
  const w = level === 'ward' ? legacyWardByCode.get(c) : undefined;
  const d = level === 'district' ? legacyDistrictByCode.get(c) : undefined;
  const oldProvince = w?.province ?? d?.province ?? legacyProvinceByCode.get(c)!;
  const old: ConvertedCode['old'] = { province: oldProvince };
  if (w) {
    old.district = w.district;
    old.ward = w.ward;
  } else if (d) old.district = d.district;

  const newProvinceKey = MAPPING.provinces[oldProvince.key];
  const newProvince = newProvinceKey ? provinceByKey.get(newProvinceKey) : undefined;
  if (!newProvince)
    return fail('MAPPING_MISSING', `No province mapping for ${oldProvince.fullName}`);

  let targets: Array<[string, boolean]> | undefined;
  if (w) targets = MAPPING.wards[w.ward.code];
  else if (d) {
    const t = MAPPING.districts[d.district.code];
    if (t) targets = [[t, true]];
  }

  const candidates: ConvertCandidate[] = (targets ?? []).flatMap(([wc, isDefault]) => {
    const hit = wardByCode.get(wc);
    return hit ? [{ ward: hit.ward, province: hit.province, isDefault }] : [];
  });
  if (candidates.length === 0) {
    const name = w?.ward.fullName ?? d?.district.fullName ?? oldProvince.fullName;
    return {
      ok: true,
      old,
      new: { province: newProvince },
      mappingType: 'province-only',
      candidates: [],
      confidence: level === 'province' ? 1 : 0.5,
      warnings: [
        level === 'province'
          ? 'Province codes convert only the province; the ward cannot be determined.'
          : `No ward mapping found for ${name}; only the province was converted.`,
      ],
    };
  }

  const chosen = candidates.find((x) => x.isDefault) ?? candidates[0]!;
  const divided = candidates.length > 1;
  const warnings = divided
    ? [
        `${w?.ward.fullName ?? 'This unit'} was split into ${candidates.length} new wards (${candidates.map((x) => x.ward.fullName).join(' / ')}). The default was chosen; verify using the street/house number.`,
      ]
    : [];
  const unchanged =
    !divided &&
    w !== undefined &&
    chosen.ward.key === w.ward.key &&
    chosen.province.code === newProvince.code;
  return {
    ok: true,
    old,
    new: { province: chosen.province, ward: chosen.ward },
    mappingType: divided ? 'divided' : unchanged ? 'unchanged' : 'merged',
    candidates,
    confidence: divided ? 0.7 : 1,
    warnings,
  };
}

export type ConvertCodesResult =
  | {
      ok: true;
      results: Array<Result<ConvertedCode>>;
      summary: { total: number; converted: number; failed: number };
    }
  | { ok: false; error: { code: string; message: string; hint?: string } };

/** Convert many old codes; bad rows become per-row errors, never throws. */
export function convertAddressCodes(codes: unknown): ConvertCodesResult {
  if (!Array.isArray(codes))
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'codes must be an array of code strings',
        hint: 'Pass an array such as ["26881"].',
      },
    };
  if (codes.length > MAX_BATCH_ADDRESSES)
    return {
      ok: false,
      error: {
        code: 'TOO_MANY',
        message: `at most ${MAX_BATCH_ADDRESSES} codes per call, got ${codes.length}`,
        hint: 'Split the list, or use `vn-skills address convert-file --csv --code-column`.',
      },
    };
  const results = codes.map((c: unknown) => convertAddressCode(c));
  const converted = results.filter((r) => r.ok).length;
  return {
    ok: true,
    results,
    summary: { total: results.length, converted, failed: results.length - converted },
  };
}

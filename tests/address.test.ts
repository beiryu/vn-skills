import { describe, expect, it } from 'vitest';
import {
  parseAddress,
  parseAddress2025,
  convertAddress,
  convertAddresses,
  findProvince,
  searchWards,
  PROVINCES,
  LEGACY_PROVINCES,
  MAPPING,
  formatAddress,
  wardByCode,
  toPostalAddress,
  convertAddress as convertAddressFn,
  formerUnits,
  parseAddressLegacy,
  type ConvertInput,
} from '@vn-skills/core';
import { loadGolden, title } from './golden.js';

interface Case<I, E> {
  name?: string;
  input: I;
  expected: E;
}
type Subset = Record<string, unknown>;

const golden = loadGolden<{
  findProvince: Case<string, Subset | null>[];
  parseAddress2025: Case<string, Subset>[];
  parseAddressLegacy: Case<string, Subset>[];
  parseAddress: Case<string, Subset>[];
  convertAddress: Case<string | ConvertInput, Subset>[];
  formerUnits: Case<[query: string, province?: string], Subset>[];
  searchWardsFirst: Case<[query: string, province?: string], Subset>[];
  formatAddress: Case<Parameters<typeof formatAddress>[0], string>[];
  toPostalAddress: Case<
    Omit<Parameters<typeof toPostalAddress>[0], 'ward'> & { ward?: string; wardCode?: string },
    Record<string, string>
  >[];
}>('vn-address');

const cases = <I, E>(list: Case<I, E>[]) => list.map((c) => [title(c), c] as const);

describe('dataset sanity', () => {
  it('has 34 provinces and 3321 wards', () => {
    expect(PROVINCES.length).toBe(34);
    expect(PROVINCES.reduce((n, p) => n + p.wards.length, 0)).toBe(3321);
  });
  it('has 63 legacy provinces', () => expect(LEGACY_PROVINCES.length).toBe(63));
  it('maps every legacy ward', () => {
    const legacyWards = LEGACY_PROVINCES.reduce(
      (n, p) => n + p.districts.reduce((m, d) => m + d.wards.length, 0),
      0,
    );
    expect(Object.keys(MAPPING.wards).length).toBe(legacyWards);
  });
  it('every mapping target exists in the new catalogue', () => {
    const codes = new Set(PROVINCES.flatMap((p) => p.wards.map((w) => w.code)));
    for (const list of Object.values(MAPPING.wards))
      for (const [code] of list) expect(codes.has(code)).toBe(true);
  });
});

describe('golden fixtures', () => {
  it.each(cases(golden.findProvince))('findProvince: %s', (_, c) => {
    const p = findProvince(c.input);
    if (c.expected === null) expect(p).toBeUndefined();
    else expect(p).toMatchObject(c.expected);
  });
  it.each(cases(golden.parseAddress2025))('parseAddress2025: %s', (_, c) =>
    expect(parseAddress2025(c.input)).toMatchObject(c.expected),
  );
  it.each(cases(golden.parseAddressLegacy))('parseAddressLegacy: %s', (_, c) =>
    expect(parseAddressLegacy(c.input)).toMatchObject(c.expected),
  );
  it.each(cases(golden.parseAddress))('parseAddress: %s', (_, c) =>
    expect(parseAddress(c.input)).toMatchObject(c.expected),
  );
  it.each(cases(golden.convertAddress))('convertAddress: %s', (_, c) =>
    expect(convertAddress(c.input)).toMatchObject(c.expected),
  );
  it.each(cases(golden.formerUnits))('formerUnits: %s', (_, c) => {
    const r = formerUnits(c.input[0], { province: c.input[1] }) as unknown as {
      former: unknown[];
    };
    expect({ ...r, former: r.former.slice(0, 1) }).toMatchObject(c.expected);
  });
  it.each(cases(golden.searchWardsFirst))('searchWards first: %s', (_, c) =>
    expect(searchWards(...c.input)[0]).toMatchObject(c.expected),
  );
  it.each(cases(golden.formatAddress))('formatAddress: %s', (_, c) =>
    expect(formatAddress(c.input)).toBe(c.expected),
  );
  it.each(cases(golden.toPostalAddress))('toPostalAddress: %s', (_, c) => {
    const { wardCode, ...rest } = c.input;
    const ward = wardCode ? wardByCode.get(wardCode)?.ward : rest.ward;
    expect(toPostalAddress({ ...rest, ward })).toEqual(c.expected);
  });
  it('convertAddress returns the README example as a PostalAddress', () => {
    const r = convertAddressFn('12 Nguyễn Huệ, P. Bến Nghé, Q.1, TP.HCM');
    if (!r.ok) throw new Error('convert failed');
    expect(r.new.postalAddress).toEqual({
      '@type': 'PostalAddress',
      streetAddress: '12 Nguyễn Huệ',
      addressLocality: 'Phường Sài Gòn',
      addressRegion: 'Thành phố Hồ Chí Minh',
      postalCode: '71016',
      addressCountry: 'VN',
    });
  });
});

describe('parseAddress2025', () => {
  it('warns on legacy district tokens', () => {
    const r = parseAddress2025('12 Nguyễn Huệ, P. Bến Nghé, Q.1, TP.HCM');
    expect(r.ok && r.warnings.some((w) => w.includes('district'))).toBe(true);
  });
});

describe('convertAddress', () => {
  it('reports divided wards with candidates', () => {
    // Xã Tân Thạnh, huyện Thới Lai, Cần Thơ was split (see mapping data)
    const r = convertAddress('Xã Tân Thạnh, Huyện Thới Lai, Cần Thơ');
    expect(r.ok && r.mappingType).toBe('divided');
    expect(r.ok && r.candidates.length).toBeGreaterThan(1);
    expect(r.ok && r.candidates.filter((c) => c.isDefault).length).toBe(1);
    expect(r.ok && r.warnings.some((w) => w.includes('split'))).toBe(true);
  });
});

describe('searchWards', () => {
  it('finds wards across provinces', () => {
    const list = searchWards('Tân Thành');
    expect(list.length).toBeGreaterThan(1);
  });
});

describe('convertAddresses', () => {
  const good = 'P. Bến Nghé, Q.1, TP.HCM';
  it('handles a mixed batch', () => {
    const r = convertAddresses([good, 'zzz không có địa chỉ này', null, '', 5]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.summary).toEqual({ total: 5, converted: 1, failed: 4 });
    expect(r.results.map((x) => x.ok)).toEqual([true, false, false, false, false]);
    expect(r.results[3]).toMatchObject({ index: 3, input: '' });
  });
  it('matches convertAddress per item', () => {
    const items = [good, 'Phường 1, Quận 3, TP.HCM', 'Xã Thanh Xuân, Huyện Sóc Sơn, Hà Nội'];
    const r = convertAddresses(items);
    if (!r.ok) throw new Error('unexpected');
    items.forEach((input, i) => {
      const one = convertAddress(input);
      const row = r.results[i]!;
      expect(row.index).toBe(i);
      if (!one.ok) {
        expect(row).toMatchObject({ ok: false, error: one.error });
        return;
      }
      expect(row.ok).toBe(true);
      if (!row.ok) return;
      expect(row.mappingType).toBe(one.mappingType);
      expect(row.old.formatted).toBe(one.old.formatted);
      expect(row.new.formatted).toBe(one.new.formatted);
      expect(row.new.ward?.code).toBe(one.new.ward?.code);
      expect(row.candidates.map((c) => c.code)).toEqual(one.candidates.map((c) => c.ward.code));
      expect(row.confidence).toBe(one.confidence);
      expect(row.warnings).toEqual(one.warnings);
    });
  });
  it('empty array', () => {
    expect(convertAddresses([])).toEqual({
      ok: true,
      results: [],
      summary: { total: 0, converted: 0, failed: 0 },
    });
  });
  it('rejects too many and non-arrays', () => {
    const r = convertAddresses(new Array(1001).fill(good));
    expect(r.ok === false && r.error.code).toBe('TOO_MANY');
    const n = convertAddresses('x');
    expect(n.ok === false && n.error.code).toBe('INVALID_INPUT');
  });
});

describe('convertAddress: old ward without district', () => {
  const inferred = expect.stringMatching(/district.*inferred|inferred.*district/i);
  const ok = (i: Parameters<typeof convertAddress>[0]) => {
    const r = convertAddress(i);
    if (!r.ok) throw new Error('not ok');
    return r;
  };
  it('unique ward: same target as with district', () => {
    const a = ok('Phúc Xá, Hà Nội');
    const b = ok('Phúc Xá, Ba Đình, Hà Nội');
    expect(a.new.ward?.code).toBe(b.new.ward?.code);
    expect(a.old.district?.fullName).toBe('Quận Ba Đình');
  });
  it('warns that the district was inferred', () => {
    expect(ok('Phúc Xá, Hà Nội').warnings).toEqual(expect.arrayContaining([inferred]));
  });
  it('no inferred warning when district given', () => {
    expect(ok('Phúc Xá, Ba Đình, Hà Nội').warnings).not.toEqual(expect.arrayContaining([inferred]));
  });
  it('accents stripped', () => {
    const r = ok('phuc xa, ha noi');
    expect(r.new.ward?.fullName).toBe('Phường Hồng Hà');
    expect(r.warnings).toEqual(expect.arrayContaining([inferred]));
  });
  it('abbreviation P.', () => {
    const r = ok('P. Phúc Xá, Hà Nội');
    expect(r.new.ward?.fullName).toBe('Phường Hồng Hà');
    expect(r.warnings).toEqual(expect.arrayContaining([inferred]));
  });
  it('street prefix kept', () => {
    const r = ok('12 Hoàng Hoa Thám, Phúc Xá, Hà Nội');
    expect(r.new.street).toBe('12 Hoàng Hoa Thám');
    expect(r.new.ward?.fullName).toBe('Phường Hồng Hà');
  });
  it('structured input without district', () => {
    const r = ok({ ward: 'Phúc Xá', province: 'Hà Nội' });
    expect(r.new.ward?.fullName).toBe('Phường Hồng Hà');
    expect(r.warnings).toEqual(expect.arrayContaining([inferred]));
  });
  it('ambiguous name: ok, default first match, warning, candidates with old district', () => {
    const r = ok('Chương Dương, Hà Nội');
    expect(r.candidates).toHaveLength(2);
    expect(r.candidates.filter((c) => c.isDefault)).toHaveLength(1);
    expect(r.candidates[0]!.isDefault).toBe(true);
    expect(r.warnings.length).toBeGreaterThan(0);
    const olds = r.candidates.map(
      (c) => (c as unknown as { old: { district: { fullName: string } } }).old.district.fullName,
    );
    expect(olds).toEqual(['Quận Hoàn Kiếm', 'Huyện Thường Tín']);
  });
  it('ambiguous name with structured input', () => {
    const r = ok({ ward: 'Chương Dương', province: 'Hà Nội' });
    expect(r.candidates.map((c) => c.ward.fullName)).toEqual(['Phường Hồng Hà', 'Xã Chương Dương']);
  });
  it('ambiguous name with district resolves to one', () => {
    const r = ok('Chương Dương, Thường Tín, Hà Nội');
    expect(r.new.ward?.fullName).toBe('Xã Chương Dương');
    expect(r.candidates).toHaveLength(1);
  });
  it('new-style address is not treated as an old ward', () => {
    const r = ok('12 Nguyễn Huệ, Phường Sài Gòn, TP.HCM');
    expect(r.mappingType).toBe('already-new');
  });
});

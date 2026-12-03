import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { LEGACY_PROVINCES, MAPPING, convertAddress } from '@vn-skills/core';
import { convertAddressCode } from '../packages/core/src/address/code.js';
import {
  legacyDistrictByCode,
  legacyProvinceByCode,
  legacyWardByCode,
} from '../packages/core/src/address/data.js';

const CLI = resolve(__dirname, '..', 'packages', 'cli', 'dist', 'index.js');
const wards = LEGACY_PROVINCES.flatMap((p) =>
  p.districts.flatMap((d) => d.wards.map((w) => ({ p, d, w }))),
);
const single = wards.find((x) => MAPPING.wards[x.w.code]?.length === 1)!;
const split = wards.find((x) => (MAPPING.wards[x.w.code]?.length ?? 0) > 1)!;

describe('AMBIGUOUS_CODE', () => {
  // The bundled data has no code shared between levels, so overlap is injected into the indexes.
  const injected: Array<() => void> = [];
  afterEach(() => {
    while (injected.length) injected.pop()!();
  });

  it('is returned when a code matches ward and district, with a level hint', () => {
    const code = single.w.code;
    const entry = legacyDistrictByCode.get(single.d.code)!;
    legacyDistrictByCode.set(code, entry);
    injected.push(() => legacyDistrictByCode.delete(code));
    const r = convertAddressCode(code);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('AMBIGUOUS_CODE');
      expect(r.error.hint).toContain('level');
    }
  });

  it('is resolved by passing level', () => {
    const code = single.w.code;
    legacyDistrictByCode.set(code, legacyDistrictByCode.get(single.d.code)!);
    legacyProvinceByCode.set(code, legacyProvinceByCode.get(single.p.code)!);
    injected.push(() => {
      legacyDistrictByCode.delete(code);
      legacyProvinceByCode.delete(code);
    });
    expect(convertAddressCode(code).ok).toBe(false);
    const w = convertAddressCode(code, { level: 'ward' });
    expect(w.ok && w.old.ward?.code).toBe(code);
    const d = convertAddressCode(code, { level: 'district' });
    expect(d.ok && d.old.district?.code).toBe(single.d.code);
    expect(d.ok && d.old.ward).toBeUndefined();
    const p = convertAddressCode(code, { level: 'province' });
    expect(p.ok && p.mappingType).toBe('province-only');
  });

  it('data has the injected entry removed afterwards', () => {
    expect(legacyWardByCode.has(single.w.code)).toBe(true);
    expect(legacyDistrictByCode.has(single.w.code)).toBe(false);
  });
});

describe('district codes', () => {
  const mappedDistrict = LEGACY_PROVINCES.flatMap((p) => p.districts).find(
    (d) => MAPPING.districts[d.code],
  );

  it('has a district with a mapping in the bundled data', () => {
    expect(mappedDistrict).toBeDefined();
  });

  it('converts to the new ward in MAPPING.districts', () => {
    const r = convertAddressCode(mappedDistrict!.code, { level: 'district' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.new.ward?.code).toBe(MAPPING.districts[mappedDistrict!.code]);
    expect(r.candidates).toHaveLength(1);
    expect(r.candidates[0]!.isDefault).toBe(true);
    expect(r.old.district?.code).toBe(mappedDistrict!.code);
    expect(r.old.ward).toBeUndefined();
  });
});

describe('name lookup parity', () => {
  it('matches convertAddress for every sampled ward whose names resolve', () => {
    const sample = wards.filter((_, i) => i % 97 === 0);
    const skipped: string[] = [];
    let compared = 0;
    for (const { p, d, w } of sample) {
      const byName = convertAddress({
        province: p.fullName,
        district: d.fullName,
        ward: w.fullName,
      });
      if (!byName.ok || byName.old.ward?.code !== w.code) {
        skipped.push(w.code);
        continue;
      }
      const byCode = convertAddressCode(w.code);
      expect(byCode.ok).toBe(true);
      if (byCode.ok) {
        expect(byCode.new.ward?.code).toBe(byName.new.ward?.code);
        expect(byCode.candidates.map((c) => c.ward.code)).toEqual(
          byName.candidates.map((c) => c.ward.code),
        );
      }
      compared++;
    }
    expect(compared + skipped.length).toBe(sample.length);
    expect(compared).toBeGreaterThan(sample.length * 0.8);
  });
});

describe('convert-file --code-column output', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vn-skills-'));
  const file = join(dir, 'codes.csv');
  writeFileSync(file, `id,ward_code\n1,${single.w.code}\n2,99999999\n3,${split.w.code}\n`);
  const run = (args: string[], f = file) =>
    spawnSync(process.execPath, [CLI, 'address', 'convert-file', f, ...args], {
      encoding: 'utf8',
    });

  it('appends columns, marks failed rows, exits 2 and summarises on stderr', () => {
    const r = run(['--csv', '--code-column', 'ward_code']);
    expect(r.status).toBe(2);
    const lines = r.stdout.trim().split('\n');
    expect(lines[0]).toBe(
      'id,ward_code,new_ward_code,new_province_code,mapping_type,confidence,warnings',
    );
    const ok = lines[1]!.split(',');
    expect(ok.slice(0, 3)).toEqual(['1', single.w.code, MAPPING.wards[single.w.code]![0]![0]]);
    expect(ok[4]).not.toBe('');
    expect(lines[2]).toMatch(/^2,99999999,,,,,.*error:/);
    expect(lines[3]).toContain('divided');
    expect(r.stderr).toContain('converted 2, failed 1');
  });

  it('exits 0 with no stderr summary when every row converts', () => {
    const ok = join(dir, 'ok.csv');
    writeFileSync(ok, `id,ward_code\n1,${single.w.code}\n`);
    const r = run(['--csv', '--code-column', 'ward_code'], ok);
    expect(r.status).toBe(0);
    expect(r.stderr).not.toContain('failed');
  });

  it('rejects --code-column without --csv', () => {
    const r = run(['--code-column', 'ward_code']);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('--csv');
  });

  it('rejects a missing column', () => {
    const r = run(['--csv', '--code-column', 'nope']);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('nope');
  });
});

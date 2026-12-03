import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import * as core from '@vn-skills/core';
import { LEGACY_PROVINCES, MAPPING, convertAddress } from '@vn-skills/core';

const CLI = resolve(__dirname, '..', 'packages', 'cli', 'dist', 'index.js');
const SERVER = resolve(__dirname, '..', 'packages', 'mcp', 'dist', 'index.js');

interface Res {
  ok: boolean;
  old?: {
    province?: { code: string };
    district?: { code: string };
    ward?: { code: string };
  };
  new?: { province: { code: string }; ward?: { code: string } };
  mappingType?: string;
  candidates?: Array<{ ward: { code: string }; isDefault: boolean }>;
  confidence?: number;
  warnings?: string[];
  error?: { code: string; message: string; hint?: string };
}
interface Batch {
  ok?: boolean;
  results: Res[];
  summary: { total: number; converted: number; failed: number };
}
type Fn = (c: unknown, o?: { level?: 'ward' | 'district' | 'province' }) => Res;
const convertAddressCode = (c: unknown, o?: { level?: 'ward' | 'district' | 'province' }): Res =>
  (core as unknown as { convertAddressCode: Fn }).convertAddressCode(c, o);
const convertAddressCodes = (c: unknown[]): Batch =>
  (core as unknown as { convertAddressCodes: (c: unknown[]) => Batch }).convertAddressCodes(c);

const wards = LEGACY_PROVINCES.flatMap((p) =>
  p.districts.flatMap((d) => d.wards.map((w) => ({ p, d, w }))),
);
const sample = wards.filter((_, i) => i % 97 === 0);
const mapped = (code: string) => MAPPING.wards[code];
const split = wards.find((x) => (mapped(x.w.code)?.length ?? 0) > 1)!;
const single = wards.find((x) => mapped(x.w.code)?.length === 1)!;
const unmappedDistrict = LEGACY_PROVINCES.flatMap((p) => p.districts).find(
  (d) => !MAPPING.districts[d.code],
);
const province = LEGACY_PROVINCES[0]!;
const allWardCodes = new Set(wards.map((x) => x.w.code));
const allProvinceCodes = new Set(LEGACY_PROVINCES.map((p) => p.code));

describe('convertAddressCode (core)', () => {
  it('is exported', () => {
    expect(typeof (core as Record<string, unknown>).convertAddressCode).toBe('function');
    expect(typeof (core as Record<string, unknown>).convertAddressCodes).toBe('function');
  });

  it('converts a single-target ward code', () => {
    const r = convertAddressCode(single.w.code);
    expect(r.ok).toBe(true);
    expect(r.old!.ward!.code).toBe(single.w.code);
    expect(r.old!.district!.code).toBe(single.d.code);
    expect(r.old!.province!.code).toBe(single.p.code);
    expect(r.new!.ward!.code).toBe(mapped(single.w.code)![0]![0]);
    expect(r.candidates).toHaveLength(1);
    expect(typeof r.confidence).toBe('number');
    expect(Array.isArray(r.warnings)).toBe(true);
  });

  it('trims whitespace', () => {
    expect(convertAddressCode(`  ${single.w.code} `).new!.ward!.code).toBe(
      mapped(single.w.code)![0]![0],
    );
  });

  it('accepts level: ward', () => {
    expect(convertAddressCode(single.w.code, { level: 'ward' }).ok).toBe(true);
  });

  it('returns every candidate of a split ward with exactly one default', () => {
    const r = convertAddressCode(split.w.code);
    expect(r.ok).toBe(true);
    expect(r.mappingType).toBe('divided');
    expect(r.candidates!.map((c) => c.ward.code).sort()).toEqual(
      mapped(split.w.code)!
        .map((t) => t[0])
        .sort(),
    );
    expect(r.candidates!.filter((c) => c.isDefault)).toHaveLength(1);
    expect(r.warnings!.length).toBeGreaterThan(0);
  });

  it('matches convertAddress for a sample of old ward codes', () => {
    let compared = 0;
    for (const { p, d, w } of sample) {
      const byName = convertAddress({
        province: p.fullName,
        district: d.fullName,
        ward: w.fullName,
      });
      if (!byName.ok || byName.old.ward?.code !== w.code) continue;
      const byCode = convertAddressCode(w.code, { level: 'ward' });
      expect(byCode.ok, w.code).toBe(true);
      expect(byCode.new!.ward?.code, w.code).toBe(byName.new.ward?.code);
      expect(byCode.new!.province.code, w.code).toBe(byName.new.province.code);
      expect(byCode.mappingType, w.code).toBe(byName.mappingType);
      expect(
        byCode.candidates!.map((c) => [c.ward.code, c.isDefault]),
        w.code,
      ).toEqual(byName.candidates.map((c) => [c.ward.code, c.isDefault]));
      compared++;
    }
    expect(compared).toBeGreaterThan(10);
  });

  it('converts a district code with a mapping', () => {
    const d = LEGACY_PROVINCES.flatMap((p) => p.districts).find(
      (x) =>
        MAPPING.districts[x.code] && !allWardCodes.has(x.code) && !allProvinceCodes.has(x.code),
    );
    if (!d) return;
    const r = convertAddressCode(d.code, { level: 'district' });
    expect(r.ok).toBe(true);
    expect(r.old!.district!.code).toBe(d.code);
    expect(r.old!.ward).toBeUndefined();
  });

  it('converts an unmapped district code to province-only with a warning', () => {
    expect(unmappedDistrict).toBeDefined();
    const r = convertAddressCode(unmappedDistrict!.code, { level: 'district' });
    expect(r.ok).toBe(true);
    expect(r.mappingType).toBe('province-only');
    expect(r.new!.ward).toBeUndefined();
    expect(r.warnings!.length).toBeGreaterThan(0);
  });

  it('converts a province code to province-only', () => {
    const r = convertAddressCode(province.code, { level: 'province' });
    expect(r.ok).toBe(true);
    expect(r.mappingType).toBe('province-only');
    expect(r.old!.province!.code).toBe(province.code);
    expect(r.new!.province.code).toBeTruthy();
    expect(r.warnings!.length).toBeGreaterThan(0);
  });

  it('returns NOT_FOUND for an unknown code', () => {
    expect(convertAddressCode('99999999').error!.code).toBe('NOT_FOUND');
  });

  it('returns NOT_FOUND when the code exists only at another level', () => {
    expect(convertAddressCode(single.w.code, { level: 'province' }).error!.code).toBe('NOT_FOUND');
  });

  it.each(['', '   '])('returns EMPTY for %j', (v) => {
    expect(convertAddressCode(v).error!.code).toBe('EMPTY');
  });

  it.each(['26x81', 'abc', '-1', '12.5'])('returns INVALID_FORMAT for %j', (v) => {
    expect(convertAddressCode(v).error!.code).toBe('INVALID_FORMAT');
  });

  it.each([null, undefined])('does not throw on %s', (v) => {
    expect(['EMPTY', 'INVALID_FORMAT']).toContain(convertAddressCode(v).error!.code);
  });

  it('does not throw on non-string input', () => {
    expect(['EMPTY', 'INVALID_FORMAT']).toContain(convertAddressCode({}).error!.code);
    expect(['EMPTY', 'INVALID_FORMAT']).toContain(convertAddressCode([]).error!.code);
  });
});

describe('convertAddressCodes (core)', () => {
  it('returns per-row results and a summary', () => {
    const b = convertAddressCodes([single.w.code, '99999999', 'abc']);
    expect(b.results).toHaveLength(3);
    expect(b.summary).toEqual({ total: 3, converted: 1, failed: 2 });
    expect(b.results[0]!.ok).toBe(true);
    expect(b.results[1]!.error!.code).toBe('NOT_FOUND');
    expect(b.results[2]!.error!.code).toBe('INVALID_FORMAT');
  });

  it('fails only the null row', () => {
    const b = convertAddressCodes([single.w.code, null, split.w.code]);
    expect(b.summary).toEqual({ total: 3, converted: 2, failed: 1 });
    expect(b.results[1]!.ok).toBe(false);
  });

  it('handles an empty list', () => {
    expect(convertAddressCodes([]).summary).toEqual({ total: 0, converted: 0, failed: 0 });
  });
});

describe('address convert --code (CLI)', () => {
  const run = (args: string[]) =>
    spawnSync(process.execPath, [CLI, 'address', 'convert', ...args], { encoding: 'utf8' });

  it('prints JSON equal to the core result', () => {
    const r = run(['--code', single.w.code]);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual(
      JSON.parse(JSON.stringify(convertAddressCode(single.w.code))),
    );
  });

  it('accepts --level', () => {
    const r = run(['--code', province.code, '--level', 'province']);
    expect(r.status).toBe(0);
    expect((JSON.parse(r.stdout) as Res).mappingType).toBe('province-only');
  });

  it('fails with a non-zero exit for an unknown code', () => {
    const r = run(['--code', '99999999']);
    expect(r.status).not.toBe(0);
  });

  describe('convert-file --code-column', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), 'codes.csv');
    writeFileSync(file, `id,ward_code\n1,${single.w.code}\n2,${split.w.code}\n`);
    const runFile = (args: string[]) =>
      spawnSync(process.execPath, [CLI, '--json', 'address', 'convert-file', file, ...args], {
        encoding: 'utf8',
      });

    it('converts a column of codes', () => {
      const r = runFile(['--csv', '--code-column', 'ward_code']);
      expect(r.status).toBe(0);
      expect(r.stdout).toContain(mapped(single.w.code)![0]![0]);
    });

    it('rejects --column together with --code-column', () => {
      const r = runFile(['--csv', '--code-column', 'ward_code', '--column', 'ward_code']);
      expect(r.status).not.toBe(0);
    });

    it('rejects --province-column together with --code-column', () => {
      const r = runFile(['--csv', '--code-column', 'ward_code', '--province-column', 'id']);
      expect(r.status).not.toBe(0);
    });
  });
});

describe('MCP code conversion', () => {
  let client: Client;
  beforeAll(async () => {
    client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER] }));
  });
  afterAll(async () => {
    await client.close();
  });
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await client.callTool({ name, arguments: args });
    const c = (r.content as Array<{ type: string; text?: string }>).find((x) => x.type === 'text');
    return { isError: r.isError, j: JSON.parse(c!.text!) as Res & Batch };
  };

  it('vn_address_convert accepts code', async () => {
    const { j } = await call('vn_address_convert', { code: single.w.code });
    expect(j.ok).toBe(true);
    expect(j.new!.ward!.code).toBe(mapped(single.w.code)![0]![0]);
  });

  it('vn_address_convert accepts code with level', async () => {
    const { j } = await call('vn_address_convert', { code: province.code, level: 'province' });
    expect(j.mappingType).toBe('province-only');
  });

  it('vn_address_convert reports NOT_FOUND for an unknown code', async () => {
    const { j } = await call('vn_address_convert', { code: '99999999' });
    expect(j.error!.code).toBe('NOT_FOUND');
  });

  it('vn_address_convert rejects code combined with text', async () => {
    const { isError, j } = await call('vn_address_convert', {
      code: single.w.code,
      text: 'P. Bến Nghé, Q.1, TP.HCM',
    });
    expect(isError === true || j.ok === false).toBe(true);
  });

  it('vn_address_convert_batch accepts codes', async () => {
    const { j } = await call('vn_address_convert_batch', {
      codes: [single.w.code, '99999999', split.w.code],
    });
    expect(j.summary).toEqual({ total: 3, converted: 2, failed: 1 });
    expect(j.results[1]!.error!.code).toBe('NOT_FOUND');
  });
});

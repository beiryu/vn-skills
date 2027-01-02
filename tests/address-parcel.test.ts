import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import * as core from '@vn-skills/core';

const CLI = resolve(__dirname, '..', 'packages', 'cli', 'dist', 'index.js');
const SERVER = resolve(__dirname, '..', 'packages', 'mcp', 'dist', 'index.js');

interface Parcel {
  ok: boolean;
  sheet?: string | null;
  parcel?: string | null;
  parcelCode?: string | null;
  address?: {
    mappingType: string;
    new: { ward?: { fullName: string }; formatted: string };
    candidates: unknown[];
    warnings: string[];
  } | null;
  rest?: string;
  error?: { code: string };
}
const parseParcelRef = (t: unknown): Parcel =>
  (core as unknown as { parseParcelRef: (t: unknown) => Parcel }).parseParcelRef(t);

const BEN_NGHE = 'P. Bến Nghé, Q.1, TP.HCM';
const DIVIDED = 'Xã Tân Thạnh, Huyện Thới Lai, Cần Thơ';

describe('parseParcelRef', () => {
  it.each([
    ['sheet first, with số', `Tờ bản đồ số 32, thửa đất số 91, ${BEN_NGHE}`],
    ['parcel first, with số', `Thửa đất số 91, tờ bản đồ số 32, ${BEN_NGHE}`],
    ['short wording', `tờ 32 thửa 91, ${BEN_NGHE}`],
    ['thửa đất without số', `thửa đất 91, tờ bản đồ 32, ${BEN_NGHE}`],
    ['tờ bản đồ without số', `tờ bản đồ 32 thửa 91 ${BEN_NGHE}`],
    ['no accents', `to ban do so 32, thua dat so 91, ${BEN_NGHE}`],
    ['upper case', `TỜ BẢN ĐỒ SỐ 32, THỬA ĐẤT SỐ 91, ${BEN_NGHE}`],
    ['upper case, no accents', `TO BAN DO 32, THUA 91, ${BEN_NGHE}`],
    ['address first', `${BEN_NGHE}, thửa 91, tờ 32`],
  ])('sheet 32 / parcel 91: %s', (_, text) => {
    const r = parseParcelRef(text);
    expect(r.ok).toBe(true);
    expect(r).toMatchObject({ sheet: '32', parcel: '91' });
    expect(r.address?.new.ward?.fullName).toBe('Phường Sài Gòn');
  });

  it('returns the remaining text without the parcel wording', () => {
    const r = parseParcelRef(`Thửa đất số 91, tờ bản đồ số 32, ${BEN_NGHE}`);
    expect(r.rest).toContain('Bến Nghé');
    expect(r.rest?.toLowerCase()).not.toMatch(/thửa|tờ|91|32/);
  });
  it('matches convertAddress on the remaining text', () => {
    const r = parseParcelRef(`tờ 32 thửa 91, ${BEN_NGHE}`);
    const direct = core.convertAddress(r.rest!);
    expect(direct.ok).toBe(true);
    if (!direct.ok) return;
    expect(r.address?.new.formatted).toBe(direct.new.formatted);
  });
  it('missing sheet', () => {
    expect(parseParcelRef(`thửa đất số 91, ${BEN_NGHE}`)).toMatchObject({
      ok: true,
      sheet: null,
      parcel: '91',
    });
  });
  it('missing parcel', () => {
    expect(parseParcelRef(`tờ bản đồ số 32, ${BEN_NGHE}`)).toMatchObject({
      ok: true,
      sheet: '32',
      parcel: null,
    });
  });
  it('no address part gives address null', () => {
    expect(parseParcelRef('tờ 32 thửa 91')).toMatchObject({
      ok: true,
      sheet: '32',
      parcel: '91',
      address: null,
    });
  });
  it('passes candidates and warnings of a divided ward through', () => {
    const r = parseParcelRef(`Thửa đất số 91, tờ bản đồ số 32, ${DIVIDED}`);
    expect(r.ok).toBe(true);
    expect(r.address?.mappingType).toBe('divided');
    expect(r.address?.candidates.length).toBeGreaterThan(1);
    expect(r.address?.warnings.some((w) => w.includes('split'))).toBe(true);
  });
  it('returns a labelled parcel code raw, never decoded', () => {
    const r = parseParcelRef(`tờ 32 thửa 91 mã thửa: AB-12/345, ${BEN_NGHE}`);
    expect(r).toMatchObject({ ok: true, sheet: '32', parcel: '91', parcelCode: 'AB-12/345' });
  });
  it('parcelCode is null when unlabelled', () => {
    expect(parseParcelRef(`tờ 32 thửa 91, ${BEN_NGHE}`).parcelCode).toBeNull();
  });
  it.each(['', '   ', null, undefined, 5])('EMPTY for %j', (v) => {
    expect(parseParcelRef(v)).toMatchObject({ ok: false, error: { code: 'EMPTY' } });
  });
  it.each([BEN_NGHE, 'không có gì ở đây'])('NOT_FOUND without sheet or parcel: %s', (t) => {
    expect(parseParcelRef(t)).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });
});

describe('address parcel CLI', () => {
  const run = (args: string[]) => {
    const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
    return { code: r.status, json: () => JSON.parse(r.stdout) as Parcel };
  };
  it('parses a parcel line', () => {
    const r = run(['address', 'parcel', '--json', `tờ 32 thửa 91, ${BEN_NGHE}`]);
    expect(r.code).toBe(0);
    expect(r.json()).toMatchObject({ ok: true, sheet: '32', parcel: '91' });
    expect(r.json().address?.new.ward?.fullName).toBe('Phường Sài Gòn');
  });
  it('reports NOT_FOUND', () => {
    expect(run(['address', 'parcel', '--json', BEN_NGHE]).json()).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
  });
});

describe('vn_address_parcel MCP tool', () => {
  let client: Client;
  beforeAll(async () => {
    client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER] }));
  });
  afterAll(async () => {
    await client.close();
  });
  const call = async (text: string) => {
    const r = await client.callTool({ name: 'vn_address_parcel', arguments: { text } });
    const c = (r as { content: Array<{ type: string; text?: string }> }).content.find(
      (x) => x.type === 'text',
    );
    return { isError: (r as { isError?: boolean }).isError, body: JSON.parse(c!.text!) as Parcel };
  };
  it('is listed as read-only', async () => {
    const { tools } = await client.listTools();
    const t = tools.find((x) => x.name === 'vn_address_parcel');
    expect(t).toBeDefined();
    expect(t?.annotations?.readOnlyHint).toBe(true);
  });
  it('parses a parcel line', async () => {
    const { isError, body } = await call(`Thửa đất số 91, tờ bản đồ số 32, ${BEN_NGHE}`);
    expect(isError).toBeFalsy();
    expect(body).toMatchObject({ sheet: '32', parcel: '91' });
    expect(body.address?.new.ward?.fullName).toBe('Phường Sài Gòn');
  });
  it('flags NOT_FOUND as an error', async () => {
    expect((await call(BEN_NGHE)).isError).toBe(true);
  });
});

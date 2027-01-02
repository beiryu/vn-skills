import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { PNG } from 'pngjs';
import { PROVINCES, numberToWords, solarToLunar, lunarToSolar } from '@vn-skills/core';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const SERVER = resolve(__dirname, '..', 'packages', 'mcp', 'dist', 'index.js');

const text = (r: unknown) => {
  const content = (r as { content?: Array<{ type: string; text?: string }> }).content ?? [];
  const c = content.find((x) => x.type === 'text');
  return JSON.parse(c!.text!) as Record<string, unknown>;
};

describe('vn-skills MCP server', () => {
  let client: Client;
  beforeAll(async () => {
    client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER] }));
  });
  afterAll(async () => {
    await client.close();
  });

  it('vn_holidays_count_working_days', async () => {
    const ok = await client.callTool({
      name: 'vn_holidays_count_working_days',
      arguments: { from: '2026-02-10', to: '2026-03-02' },
    });
    expect(ok.isError).toBeFalsy();
    const bad = await client.callTool({
      name: 'vn_holidays_count_working_days',
      arguments: { from: '2026-02-10', to: 'nope' },
    });
    expect(bad.isError).toBe(true);
  });

  it('vn_number_format date style', async () => {
    const r = await client.callTool({
      name: 'vn_number_format',
      arguments: { mode: 'date', value: '2026-11-18', style: 'long' },
    });
    expect(text(r)).toMatchObject({ ok: true, text: '18 tháng 11, 2026' });
    const d = await client.callTool({
      name: 'vn_number_format',
      arguments: { mode: 'date', value: '2026-11-18' },
    });
    expect(text(d)).toMatchObject({ text: '18/11/2026' });
  });

  it('vn_holidays_ics', async () => {
    const ok = await client.callTool({ name: 'vn_holidays_ics', arguments: { year: 2026 } });
    expect(ok.isError).toBeFalsy();
    const j = text(ok);
    expect(j).toMatchObject({ year: 2026, announced: true });
    expect(String(j.ics)).toContain('BEGIN:VCALENDAR');
    expect(typeof j.events).toBe('number');
    const bad = await client.callTool({ name: 'vn_holidays_ics', arguments: { year: 1999 } });
    expect(bad.isError).toBe(true);
  });

  it('vn_lunar_ics', async () => {
    const ok = await client.callTool({
      name: 'vn_lunar_ics',
      arguments: { from: '2026-03-10', months: 3 },
    });
    expect(ok.isError).toBeFalsy();
    const j = text(ok);
    expect(String(j.ics)).toContain('BEGIN:VCALENDAR');
    expect((j.rows as unknown[]).length).toBeGreaterThan(0);
    const bad = await client.callTool({ name: 'vn_lunar_ics', arguments: { days: [31] } });
    expect(bad.isError).toBe(true);
  });

  it('declares a title and read-only, closed-world annotations on every tool', async () => {
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(0);
    for (const t of tools) {
      expect(typeof t.title, `${t.name} title`).toBe('string');
      expect(t.title!.trim().length, `${t.name} title`).toBeGreaterThan(0);
      expect(t.annotations?.readOnlyHint, `${t.name} readOnlyHint`).toBe(true);
      expect(t.annotations?.destructiveHint, `${t.name} destructiveHint`).toBe(false);
      expect(t.annotations?.idempotentHint, `${t.name} idempotentHint`).toBe(true);
      expect(t.annotations?.openWorldHint, `${t.name} openWorldHint`).toBe(false);
    }
  });

  it('lists the expected tools', async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual(
      [
        'vietqr_build',
        'vietqr_parse',
        'vietqr_banks',
        'vietqr_decode',
        'vn_address_parse',
        'vn_address_convert',
        'vn_address_convert_batch',
        'vn_address_history',
        'vn_address_search_wards',
        'vn_tax_id_validate',
        'vn_tax_id_validate_batch',
        'vn_id_parse_batch',
        'vn_phone_parse_batch',
        'vn_text_speech_normalize',
        'vn_id_parse',
        'vn_money_to_words',
        'vn_money_parse',
        'vn_number_format',
        'vn_lunar_from_solar',
        'vn_lunar_to_solar',
        'vn_lunar_month',
        'vn_lunar_ics',
        'vn_lunar_parse_date',
        'vn_lunar_holidays',
        'vn_einvoice_validate',
        'vn_einvoice_totals',
        'vn_einvoice_vat',
        'vn_einvoice_mock_issue',
        'vn_lunar_tet',
        'vn_lunar_canchi',
        'vn_tax_id_check_digit',
        'vn_address_provinces',
        'vn_address_province',
        'vn_einvoice_example',
        'vn_name',
        'vn_holidays_add_working_days',
        'vn_holidays_count_working_days',
        'vn_holidays_is_working_day',
        'vn_holidays_year',
        'vn_holidays_ics',
        'vn_phone',
      ].sort(),
    );
    for (const t of tools) expect(t.description?.length ?? 0).toBeGreaterThan(30);
  });

  it('vn_name sortAs text sorts whole strings', async () => {
    const r = text(
      await client.callTool({
        name: 'vn_name',
        arguments: { names: ['Hạ', 'Đông', 'Hà', 'Dương', 'Ha'], sortAs: 'text' },
      }),
    );
    expect(r.sorted).toEqual(['Dương', 'Đông', 'Ha', 'Hà', 'Hạ']);
  });

  it('vn_name capitalize returns the capitalizeName result', async () => {
    const r = text(
      await client.callTool({
        name: 'vn_name',
        arguments: { name: 'nguyễn VĂN a', capitalize: true },
      }),
    );
    expect(r).toMatchObject({ ok: true, name: 'Nguyễn Văn A', changed: true });
  });

  it('vietqr_build accepts additionalData and vietqr_parse returns it', async () => {
    const b = text(
      await client.callTool({
        name: 'vietqr_build',
        arguments: { bank: 'VCB', account: '0011001234567', additionalData: { '05': 'ORDER123' } },
      }),
    );
    expect(b.ok).toBe(true);
    const p = text(
      await client.callTool({ name: 'vietqr_parse', arguments: { payload: b.payload } }),
    );
    expect(p.additionalData).toEqual({ '05': 'ORDER123' });
  });
  it('vietqr_parse returns merchant fields and kind', async () => {
    const p = text(
      await client.callTool({
        name: 'vietqr_parse',
        arguments: {
          payload:
            '00020101021138570010A00000072701270006970436011300110012345670208QRIBFTTA5204581253037045802VN5910CUA HANG A6006HA NOI63047523',
        },
      }),
    );
    expect(p).toMatchObject({
      kind: 'account',
      merchantName: 'CUA HANG A',
      merchantCity: 'HA NOI',
      merchantCategoryCode: '5812',
    });
  });
  it('vietqr_build with template returns a card SVG; without it no card', async () => {
    const args = { bank: 'VCB', account: '0011001234567', amount: 500000 };
    const withCard = text(
      await client.callTool({
        name: 'vietqr_build',
        arguments: { ...args, template: 'card', accountName: 'NGUYEN VAN A' },
      }),
    );
    expect(withCard.ok).toBe(true);
    expect(String(withCard.card)).toContain('<svg');
    expect(String(withCard.card)).toContain('NGUYEN VAN A');
    const plain = text(await client.callTool({ name: 'vietqr_build', arguments: args }));
    expect(plain.card).toBeUndefined();
  });
  it('vietqr_build with template and logo embeds the logo; bad logo is an error', async () => {
    const args = { bank: 'VCB', account: '0011001234567', template: 'card' };
    const href = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}`;
    const ok = text(
      await client.callTool({ name: 'vietqr_build', arguments: { ...args, logo: href } }),
    );
    expect(ok.ok).toBe(true);
    expect(String(ok.card)).toContain(`href="${href}"`);
    const bad = text(
      await client.callTool({
        name: 'vietqr_build',
        arguments: { ...args, logo: 'http://example.com/a.png' },
      }),
    );
    expect(bad).toMatchObject({ ok: false, error: { code: 'INVALID_LOGO' } });
  });
  it('vietqr_build returns payload and image', async () => {
    const r = await client.callTool({
      name: 'vietqr_build',
      arguments: {
        bank: 'VCB',
        account: '0011001234567',
        amount: 500000,
        note: 'test',
        image: true,
      },
    });
    const j = text(r);
    expect(j.ok).toBe(true);
    expect(String(j.payload)).toMatch(/6304[0-9A-F]{4}$/);
    expect((r.content as Array<{ type: string }>).some((c) => c.type === 'image')).toBe(true);
  });
  it('vietqr_decode reads back the fields of a PNG from vietqr_build', async () => {
    const built = await client.callTool({
      name: 'vietqr_build',
      arguments: {
        bank: 'MB',
        account: '0123456789',
        amount: 150000,
        note: 'don hang 42',
        image: true,
      },
    });
    const b = text(built);
    const img = (built.content as Array<{ type: string; data?: string }>).find(
      (c) => c.type === 'image',
    );
    const file = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), 'qr.png');
    writeFileSync(file, Buffer.from(img!.data!, 'base64'));
    const r = await client.callTool({ name: 'vietqr_decode', arguments: { path: file } });
    expect(r.isError).toBeFalsy();
    const j = text(r);
    expect(j.ok).toBe(true);
    expect(j.payload).toBe(b.payload);
    expect(j.crcValid).toBe(true);
    expect(j.bin).toBe('970422');
    expect(j.account).toBe('0123456789');
    expect(j.amount).toBe(150000);
  });
  describe('vietqr_decode data input', () => {
    const buildPng = async () => {
      const built = await client.callTool({
        name: 'vietqr_build',
        arguments: { bank: 'MB', account: '0123456789', amount: 150000, image: true },
      });
      const img = (built.content as Array<{ type: string; data?: string }>).find(
        (c) => c.type === 'image',
      );
      return img!.data!;
    };
    const decode = async (args: Record<string, unknown>) => {
      const r = await client.callTool({ name: 'vietqr_decode', arguments: args });
      return { isError: r.isError, j: text(r) };
    };
    it('matches the path result for base64 data', async () => {
      const b64 = await buildPng();
      const file = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), 'qr.png');
      writeFileSync(file, Buffer.from(b64, 'base64'));
      const a = await decode({ path: file });
      const b = await decode({ data: b64, mimeType: 'image/png' });
      expect(b.isError).toBeFalsy();
      expect(b.j).toEqual(a.j);
      expect(b.j.account).toBe('0123456789');
    });
    it('accepts a data: URL', async () => {
      const b64 = await buildPng();
      const r = await decode({ data: `data:image/png;base64,${b64}` });
      expect(r.j.ok).toBe(true);
      expect(r.j.bin).toBe('970422');
    });
    it('returns INVALID_INPUT for neither or both of path/data', async () => {
      for (const args of [{}, { path: 'a.png', data: 'AAAA' }]) {
        const r = await decode(args);
        expect(r.isError).toBe(true);
        expect((r.j.error as { code: string; hint?: string }).code).toBe('INVALID_INPUT');
        expect((r.j.error as { hint?: string }).hint).toBeTruthy();
      }
    });
    it('returns READ_ERROR for bad base64 and non-PNG bytes', async () => {
      const bad = await decode({ data: '***not base64***' });
      expect((bad.j.error as { code: string }).code).toBe('READ_ERROR');
      const notPng = await decode({ data: Buffer.from('hello').toString('base64') });
      expect((notPng.j.error as { code: string }).code).toBe('READ_ERROR');
    });
    it('returns TOO_LARGE over the cap', async () => {
      const r = await decode({ data: Buffer.alloc(6 * 1024 * 1024).toString('base64') });
      expect(r.isError).toBe(true);
      expect((r.j.error as { code: string }).code).toBe('TOO_LARGE');
    });
    it('returns TOO_LARGE for a small PNG that declares a huge size, before decoding it', async () => {
      // 16000x16000 RGBA in the header but only a few bytes of data: pngjs would allocate ~1 GB.
      const chunk = (type: string, data: Buffer) => {
        const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(body));
        return Buffer.concat([len, body, crc]);
      };
      const ihdr = Buffer.alloc(13);
      ihdr.writeUInt32BE(16000, 0);
      ihdr.writeUInt32BE(16000, 4);
      ihdr.set([8, 6, 0, 0, 0], 8);
      const png = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr),
        chunk('IDAT', deflateSync(Buffer.alloc(16))),
        chunk('IEND', Buffer.alloc(0)),
      ]);
      const r = await decode({ data: png.toString('base64') });
      expect(r.isError).toBe(true);
      expect(r.j.error).toMatchObject({ code: 'TOO_LARGE' });
      expect((r.j.error as { message: string }).message).toContain('16000x16000');
    });
  });
  it('vietqr_decode returns NO_QR for a PNG without a QR code', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), 'blank.png');
    const png = new PNG({ width: 64, height: 64 });
    png.data.fill(255);
    writeFileSync(file, PNG.sync.write(png));
    const r = await client.callTool({ name: 'vietqr_decode', arguments: { path: file } });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatchObject({ ok: false, error: { code: 'NO_QR' } });
  });
  it('vietqr_decode returns READ_ERROR for a file that is not a PNG', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), 'x.png');
    writeFileSync(file, 'not a png');
    const r = await client.callTool({ name: 'vietqr_decode', arguments: { path: file } });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatchObject({ ok: false, error: { code: 'READ_ERROR' } });
  });
  it('vietqr_build error is flagged', async () => {
    const r = await client.callTool({
      name: 'vietqr_build',
      arguments: { bank: 'zzz', account: '1' },
    });
    expect(r.isError).toBe(true);
  });
  it('vn_text_speech_normalize', async () => {
    const j = text(
      await client.callTool({ name: 'vn_text_speech_normalize', arguments: { text: 'giảm 15%' } }),
    );
    expect(j.text).toBe(`giảm ${words15()} phần trăm`);
  });
  it('vn_money_to_words', async () => {
    const j = text(
      await client.callTool({ name: 'vn_money_to_words', arguments: { amount: 1200000 } }),
    );
    expect(j.words).toBe('một triệu hai trăm nghìn đồng');
  });
  it('vn_money_to_words lang en', async () => {
    const j = text(
      await client.callTool({
        name: 'vn_money_to_words',
        arguments: { amount: 1200000, lang: 'en' },
      }),
    );
    expect(j.words).toBe('one million two hundred thousand dong');
  });
  it('vn_money_to_words plain', async () => {
    const call = async (args: Record<string, unknown>) =>
      text(await client.callTool({ name: 'vn_money_to_words', arguments: args }));
    expect((await call({ amount: 105, plain: true })).words).toBe('một trăm lẻ năm');
    expect((await call({ amount: 1500, plain: true, thousand: 'ngàn' })).words).toBe(
      'một ngàn năm trăm',
    );
    expect((await call({ amount: 30, plain: false })).words).toBe('ba mươi đồng');
    expect((await call({ amount: 30, plain: true, unit: 'đồng' })).ok).toBe(false);
  });
  it('vn_money_to_words ordinal', async () => {
    const call = async (args: Record<string, unknown>) =>
      text(await client.callTool({ name: 'vn_money_to_words', arguments: args }));
    expect((await call({ amount: 4, ordinal: true })).words).toBe('thứ tư');
    expect((await call({ amount: 2, ordinal: true, second: 'hai' })).words).toBe('thứ hai');
    expect((await call({ amount: 0, ordinal: true })).ok).toBe(false);
  });
  it('vn_tax_id_validate', async () => {
    const j = text(
      await client.callTool({ name: 'vn_tax_id_validate', arguments: { taxId: '0100233488' } }),
    );
    expect(j.valid).toBe(true);
  });
  it('vn_id_parse', async () => {
    const j = text(
      await client.callTool({ name: 'vn_id_parse', arguments: { id: '001090123456' } }),
    );
    expect(j.provinceCode).toBe('001');
  });
  it('vn_lunar_from_solar', async () => {
    const j = text(
      await client.callTool({ name: 'vn_lunar_from_solar', arguments: { date: '2025-01-29' } }),
    );
    expect(j.yearCanChi).toBe('Ất Tỵ');
  });
  it('vn_lunar_from_solar with hour', async () => {
    const j = text(
      await client.callTool({
        name: 'vn_lunar_from_solar',
        arguments: { date: '2024-02-10', hour: 23 },
      }),
    );
    expect(j).toMatchObject({ hourCanChi: 'Giáp Tý', hourBranch: 'Tý', hourRange: '23:00-01:00' });
  });
  it('vn_lunar_from_solar / to_solar with timeZone', async () => {
    let found: { date: string; day: number; month: number } | undefined;
    for (let y = 1950; y <= 1967 && !found; y++)
      for (let m = 1; m <= 12 && !found; m++)
        for (let d = 1; d <= 28 && !found; d++) {
          const a = solarToLunar(d, m, y, 7);
          const b = solarToLunar(d, m, y, 8);
          if (a.ok && b.ok && (a.day !== b.day || a.month !== b.month))
            found = {
              date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
              day: b.day,
              month: b.month,
            };
        }
    expect(found).toBeDefined();
    const j = text(
      await client.callTool({
        name: 'vn_lunar_from_solar',
        arguments: { date: found!.date, timeZone: 8 },
      }),
    );
    expect(j).toMatchObject({ day: found!.day, month: found!.month });
    const c = lunarToSolar(1, 7, 1960, false, 8);
    const t = text(
      await client.callTool({
        name: 'vn_lunar_to_solar',
        arguments: { day: 1, month: 7, year: 1960, timeZone: 8 },
      }),
    );
    if (c.ok) expect(t).toMatchObject({ day: c.day, month: c.month, year: c.year });
    for (const [name, args] of [
      ['vn_lunar_from_solar', { date: '1960-01-15', timeZone: 99 }],
      ['vn_lunar_to_solar', { day: 1, month: 7, year: 1960, timeZone: 99 }],
    ] as const) {
      const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean };
      expect(r.isError).toBe(true);
    }
  });
  it('vn_lunar_month', async () => {
    const j = text(
      await client.callTool({ name: 'vn_lunar_month', arguments: { month: 2, year: 2027 } }),
    );
    const days = j.days as Array<{ date: string; lunar: { day: number; month: number } }>;
    expect(days).toHaveLength(28);
    expect(days.find((d) => d.date === '2027-02-06')?.lunar).toMatchObject({ day: 1, month: 1 });
    const bad = await client.callTool({
      name: 'vn_lunar_month',
      arguments: { month: 13, year: 2026 },
    });
    expect(bad.isError).toBe(true);
  });
  it('vn_lunar_to_solar', async () => {
    const j = text(
      await client.callTool({
        name: 'vn_lunar_to_solar',
        arguments: { day: 1, month: 1, year: 2026 },
      }),
    );
    expect(j.date).toBe('2026-02-17');
  });
  it('vn_address_convert', async () => {
    const j = text(
      await client.callTool({
        name: 'vn_address_convert',
        arguments: { text: 'P. Bến Nghé, Q.1, TP.HCM' },
      }),
    );
    expect((j.new as { ward: { fullName: string } }).ward.fullName).toBe('Phường Sài Gòn');
    expect((j.new as { postalAddress: { addressRegion: string } }).postalAddress).toMatchObject({
      '@type': 'PostalAddress',
      addressRegion: 'Thành phố Hồ Chí Minh',
    });
  });
  it('vn_address_convert_batch', async () => {
    const j = text(
      await client.callTool({
        name: 'vn_address_convert_batch',
        arguments: { addresses: ['P. Bến Nghé, Q.1, TP.HCM', 'zzz không có địa chỉ này'] },
      }),
    );
    expect(j.summary).toEqual({ total: 2, converted: 1, failed: 1 });
  });
  it('vn_address_convert_batch returns per-row errors for null and empty entries', async () => {
    const j = text(
      await client.callTool({
        name: 'vn_address_convert_batch',
        arguments: { addresses: ['Hà Nội', null, ''] },
      }),
    );
    expect(j.ok).toBe(true);
    const results = j.results as Array<{ ok: boolean; error?: { code?: string } }>;
    expect(results).toHaveLength(3);
    expect(results[1]?.ok).toBe(false);
    expect(typeof results[1]?.error?.code).toBe('string');
    expect((j.summary as { failed: number }).failed).toBeGreaterThanOrEqual(1);
  });
  it('vn_address_convert_batch still rejects more than 1000 entries', async () => {
    const addresses = Array.from({ length: 1001 }, () => 'Hà Nội');
    const r = await client
      .callTool({ name: 'vn_address_convert_batch', arguments: { addresses } })
      .then(
        (x) => ({ isError: (x as { isError?: boolean }).isError === true }),
        () => ({ isError: true }),
      );
    expect(r.isError).toBe(true);
  });
  it('vn_address_parse', async () => {
    const j = text(
      await client.callTool({
        name: 'vn_address_parse',
        arguments: { text: 'Phường Sài Gòn, TP.HCM' },
      }),
    );
    expect((j.province as { code: string }).code).toBe('79');
  });
  it('vn_einvoice_totals', async () => {
    const invoice = {
      series: '1C25TAA',
      issueDate: '2025-10-15',
      seller: { name: 'A', taxId: '0100233488', address: 'HN' },
      buyer: { name: 'B', address: 'HCM' },
      lines: [{ name: 'X', quantity: 1, unitPrice: 100000, vatRate: 10 }],
    };
    const j = text(await client.callTool({ name: 'vn_einvoice_totals', arguments: { invoice } }));
    expect(j.grandTotal).toBe(110000);
    const issued = text(
      await client.callTool({ name: 'vn_einvoice_mock_issue', arguments: { invoice } }),
    );
    expect(issued.status).toBe('issued');
  });
  it('vn_einvoice_totals reports overflow instead of a blank amount', async () => {
    const invoice = {
      series: '1C25TAA',
      issueDate: '2025-10-15',
      seller: { name: 'A', taxId: '0100233488', address: 'HN' },
      buyer: { name: 'B', address: 'HCM' },
      lines: [{ name: 'X', quantity: 1, unitPrice: 100000, vatRate: 10 }],
    };
    const r = await client.callTool({ name: 'vn_einvoice_totals', arguments: { invoice } });
    expect(text(r).ok).toBe(true);
    const line = { name: 'X', quantity: 1, unitPrice: 4e15, vatRate: 10 };
    invoice.lines = [line, line, line];
    const bad = text(
      await client.callTool({ name: 'vn_einvoice_totals', arguments: { invoice } }),
    ) as { ok: boolean; error?: { code: string } };
    expect(bad.ok).toBe(false);
    expect(bad.error?.code).toBe('INVALID_AMOUNT');
  });
  it('vn_lunar_holidays', async () => {
    const j = text(
      await client.callTool({
        name: 'vn_lunar_holidays',
        arguments: { year: 2026, publicOnly: true },
      }),
    );
    expect((j.holidays as unknown[]).length).toBeGreaterThan(5);
  });
  it('vn_lunar_tet', async () => {
    const j = text(await client.callTool({ name: 'vn_lunar_tet', arguments: { year: 2026 } }));
    expect(j).toMatchObject({ ok: true, date: '2026-02-17', canChi: 'Bính Ngọ' });
  });
  it('vn_lunar_tet error is flagged', async () => {
    const r = await client.callTool({ name: 'vn_lunar_tet', arguments: { year: 1 } });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatchObject({ ok: false, error: { code: expect.any(String) } });
  });
  it('vn_lunar_canchi', async () => {
    const j = text(await client.callTool({ name: 'vn_lunar_canchi', arguments: { year: 2024 } }));
    expect(j).toMatchObject({ ok: true, year: 2024, canChi: 'Giáp Thìn' });
  });
  it('vn_lunar_canchi error is flagged', async () => {
    const r = await client.callTool({ name: 'vn_lunar_canchi', arguments: { year: 'abc' } });
    expect(r.isError).toBe(true);
  });
  it('vn_lunar_canchi out-of-range year returns error result', async () => {
    const r = await client.callTool({ name: 'vn_lunar_canchi', arguments: { year: 5000 } });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatchObject({ ok: false, error: { code: 'OUT_OF_RANGE' } });
  });
  it('vn_tax_id_check_digit', async () => {
    const j = text(
      await client.callTool({ name: 'vn_tax_id_check_digit', arguments: { first9: '010023348' } }),
    );
    expect(j).toMatchObject({ ok: true, first9: '010023348', checkDigit: 8, taxId: '0100233488' });
  });
  it('vn_tax_id_check_digit error is flagged', async () => {
    const r = await client.callTool({
      name: 'vn_tax_id_check_digit',
      arguments: { first9: '12345' },
    });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatchObject({ ok: false, error: { code: expect.any(String) } });
  });
  it('vn_address_provinces', async () => {
    const j = text(await client.callTool({ name: 'vn_address_provinces', arguments: {} }));
    expect(j.ok).toBe(true);
    expect(j.count).toBe(34);
    expect((j.provinces as unknown[]).length).toBe(34);
  });
  it('vn_address_province', async () => {
    const j = text(
      await client.callTool({ name: 'vn_address_province', arguments: { query: 'TP.HCM' } }),
    );
    expect(j).toMatchObject({ ok: true, code: '79' });
  });
  it('vn_address_province error is flagged', async () => {
    const r = await client.callTool({
      name: 'vn_address_province',
      arguments: { query: 'zzzz không tồn tại' },
    });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatchObject({ ok: false, error: { code: expect.any(String) } });
  });
  it('vn_einvoice_example', async () => {
    const j = text(await client.callTool({ name: 'vn_einvoice_example', arguments: {} }));
    expect(j.series).toBe('1C25TAA');
    expect((j.seller as { taxId: string }).taxId).toBe('0100233488');
  });
  it('vn_einvoice_example result validates', async () => {
    const invoice = text(await client.callTool({ name: 'vn_einvoice_example', arguments: {} }));
    const v = text(await client.callTool({ name: 'vn_einvoice_validate', arguments: { invoice } }));
    expect(v.ok).toBe(true);
  });
  describe('prompts', () => {
    const PROMPTS: Record<string, string> = {
      'tao-vietqr': 'vietqr_build',
      'doi-dia-chi-moi': 'vn_address_convert',
      'kiem-tra-mst': 'vn_tax_id_validate',
      'doc-cccd': 'vn_id_parse',
      'so-tien-bang-chu': 'vn_money_to_words',
      'ngay-lam-viec': 'vn_holidays_add_working_days',
      'doi-am-duong': 'vn_lunar_from_solar',
      'kiem-tra-hoa-don': 'vn_einvoice_validate',
    };

    it('advertises the prompts capability', () => {
      expect(client.getServerCapabilities()?.prompts).toBeDefined();
    });
    it('prompts/list returns every prompt with title and description', async () => {
      const { prompts } = await client.listPrompts();
      expect(prompts.map((p) => p.name).sort()).toEqual(Object.keys(PROMPTS).sort());
      for (const p of prompts) {
        expect(p.title).toBeTruthy();
        expect(p.description).toBeTruthy();
      }
    });
    it('each prompt names a tool that exists in tools/list', async () => {
      const tools = new Set((await client.listTools()).tools.map((t) => t.name));
      for (const tool of Object.values(PROMPTS)) expect(tools.has(tool)).toBe(true);
      const { prompts } = await client.listPrompts();
      for (const p of prompts) {
        const args: Record<string, string> = {};
        for (const a of p.arguments ?? []) if (a.required) args[a.name] = '1';
        const r = await client.getPrompt({ name: p.name, arguments: args });
        expect(r.messages).toHaveLength(1);
        expect(r.messages[0]!.role).toBe('user');
        const c = r.messages[0]!.content as { type: string; text: string };
        expect(c.text).toContain(PROMPTS[p.name]!);
      }
    });
    it('tao-vietqr embeds the given arguments', async () => {
      const r = await client.getPrompt({
        name: 'tao-vietqr',
        arguments: { bank: 'VCB', account: '0123456789', amount: '50000', note: 'cafe' },
      });
      const c = r.messages[0]!.content as { type: string; text: string };
      for (const v of ['vietqr_build', 'VCB', '0123456789', '50000', 'cafe'])
        expect(c.text).toContain(v);
    });
    it('missing required argument is an error', async () => {
      await expect(
        client.getPrompt({ name: 'tao-vietqr', arguments: { bank: 'VCB' } }),
      ).rejects.toThrow();
    });
  });

  describe('resources', () => {
    const readJson = async (uri: string) => {
      const r = await client.readResource({ uri });
      const c = r.contents[0] as { mimeType?: string; text?: string };
      expect(c.mimeType).toBe('application/json');
      return JSON.parse(c.text!) as Record<string, unknown>;
    };

    it('declares the resources capability and lists static resources', async () => {
      expect(client.getServerCapabilities()?.resources).toBeDefined();
      const { resources } = await client.listResources();
      const uris = resources.map((x) => x.uri);
      expect(uris).toContain('vn-skills://provinces');
      expect(uris).toContain('vn-skills://banks');
    });

    it('lists both resource templates', async () => {
      const { resourceTemplates } = await client.listResourceTemplates();
      const t = resourceTemplates.map((x) => x.uriTemplate);
      expect(t).toContain('vn-skills://province/{code}/wards');
      expect(t).toContain('vn-skills://holidays/{year}');
    });

    it('reads vn-skills://provinces', async () => {
      const j = await readJson('vn-skills://provinces');
      expect((j.provinces as unknown[]).length).toBe(34);
    });

    it('reads vn-skills://banks with the vietqr_banks count', async () => {
      const j = await readJson('vn-skills://banks');
      const tool = text(await client.callTool({ name: 'vietqr_banks', arguments: {} }));
      expect((j.banks as unknown[]).length).toBe((tool.banks as unknown[]).length);
    });

    it('reads the wards of a province', async () => {
      const p = PROVINCES[0]!;
      const j = await readJson(`vn-skills://province/${p.code}/wards`);
      expect((j.wards as unknown[]).length).toBe(p.wards.length);
    });

    it('reads vn-skills://holidays/2026 equal to vn_holidays_year', async () => {
      const j = await readJson('vn-skills://holidays/2026');
      const tool = text(
        await client.callTool({ name: 'vn_holidays_year', arguments: { year: 2026 } }),
      );
      expect(j).toEqual(tool);
    });

    it('errors on an unknown province code', async () => {
      await expect(client.readResource({ uri: 'vn-skills://province/zzz/wards' })).rejects.toThrow(
        /zzz|province|tỉnh/i,
      );
    });

    it('errors on an out-of-range year', async () => {
      await expect(client.readResource({ uri: 'vn-skills://holidays/1900' })).rejects.toThrow(
        /Supported years: 2023-2199/,
      );
    });
  });
});

function words15() {
  const r = numberToWords(15);
  if (!r.ok) throw new Error(r.error.message);
  return r.words;
}

import { describe, expect, it } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PNG } from 'pngjs';
import jsqrModule from 'jsqr';
import { parseCsv } from '../packages/cli/src/csv.js';
import {
  solarToLunar,
  lunarToSolar,
  convertAddress,
  numberToWords,
  parseVietQR,
  VERSION,
} from '@vn-skills/core';

const CLI = resolve(__dirname, '..', 'packages', 'cli', 'dist', 'index.js');

// jsqr ships CommonJS; depending on the loader the function is the module itself or its `default`.
type JsQR = (data: Uint8ClampedArray, width: number, height: number) => { data: string } | null;
const jsQR: JsQR = (
  typeof jsqrModule === 'function' ? jsqrModule : (jsqrModule as { default: unknown }).default
) as JsQR;

function run(args: string[], input?: string) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', input });
  return {
    code: r.status,
    out: r.stdout,
    err: r.stderr,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    json: () => JSON.parse(r.stdout) as Record<string, any>,
  };
}

describe('vn-skills CLI', () => {
  it('name sort --text sorts whole strings with Vietnamese collation', () => {
    const r = run(['name', 'sort', '--text', 'Hạ', 'Đông', 'Hà', 'Dương', 'Ha', '--json']);
    expect(r.code).toBe(0);
    expect(r.json().names).toEqual(['Dương', 'Đông', 'Ha', 'Hà', 'Hạ']);
  });

  it('name sort --file - reads one item per line', () => {
    const r = run(['name', 'sort', '--file', '-'], 'Há\nĐông\n\nHà\nDương\n');
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out).names).toEqual(['Dương', 'Đông', 'Hà', 'Há']);
  });

  it('is built', () => expect(existsSync(CLI)).toBe(true));
  it('--version is the released package version', () => {
    const pkg = (name: string) =>
      (
        JSON.parse(
          readFileSync(resolve(__dirname, '..', 'packages', name, 'package.json'), 'utf8'),
        ) as { version: string }
      ).version;
    expect(run(['--version']).out.trim()).toBe(pkg('cli'));
    expect(VERSION).toBe(pkg('core'));
  });
  it('numfmt date --style full', () => {
    expect(run(['--json', 'numfmt', 'date', '2026-11-18', '--style', 'full']).json()).toEqual({
      ok: true,
      text: 'Thứ Tư, 18 tháng 11, 2026',
    });
    expect(run(['--json', 'numfmt', 'date', '2026-11-18']).json().text).toBe('18/11/2026');
    expect(run(['numfmt', 'date', '2026-11-18', '--style', 'x']).code).not.toBe(0);
  });
  it('numfmt parse "" reports EMPTY', () => {
    const r = run(['--json', 'numfmt', 'parse', '']);
    expect(r.json()).toMatchObject({ ok: false, error: { code: 'EMPTY' } });
  });

  it('id parse "" reports EMPTY', () => {
    const r = run(['--json', 'id', 'parse', '']);
    expect(r.json()).toMatchObject({ ok: false, error: { code: 'EMPTY' } });
  });
  it('--help lists commands', () => {
    const r = run(['--help']);
    for (const c of ['vietqr', 'address', 'taxid', 'id', 'money', 'lunar', 'einvoice'])
      expect(r.out).toContain(c);
  });

  it('vietqr build --data adds tag 62 sub-fields and parse shows them', () => {
    const b = run([
      'vietqr',
      'build',
      '--bank',
      'VCB',
      '--account',
      '0011001234567',
      '--data',
      '05=ORDER123',
      '--data',
      '07=POS01',
      '--json',
    ]);
    expect(b.code).toBe(0);
    const p = run(['vietqr', 'parse', String(b.json().payload), '--json']);
    expect(p.json().additionalData).toEqual({ '05': 'ORDER123', '07': 'POS01' });
    expect(run(['vietqr', 'parse', String(b.json().payload)]).out).toContain('ORDER123');
  });
  it('vietqr build --template card writes an SVG card; .png is UNSUPPORTED_FORMAT', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vn-skills-'));
    const base = ['vietqr', 'build', '--bank', 'VCB', '--account', '0011001234567'];
    const svgFile = join(dir, 'x.svg');
    const ok = run([
      ...base,
      '--amount',
      '500000',
      '--template',
      'card',
      '--account-name',
      'NGUYEN VAN A',
      '-o',
      svgFile,
      '--json',
    ]);
    expect(ok.code).toBe(0);
    const svg = readFileSync(svgFile, 'utf8');
    expect(svg).toContain('<svg');
    expect(svg).toContain('NGUYEN VAN A');
    const bad = run([...base, '--template', 'card', '-o', join(dir, 'x.png'), '--json']);
    expect(bad.json()).toMatchObject({ ok: false, error: { code: 'UNSUPPORTED_FORMAT' } });
  });

  it('vietqr build writes a scannable PNG whose payload parses back', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vn-skills-'));
    const file = join(dir, 'qr.png');
    const r = run([
      'vietqr',
      'build',
      '--bank',
      'VCB',
      '--account',
      '0011001234567',
      '--amount',
      '500000',
      '--note',
      'thanh toan',
      '--out',
      file,
      '--json',
    ]);
    expect(r.code).toBe(0);
    const j = r.json();
    expect(j.ok).toBe(true);
    expect(existsSync(file)).toBe(true);
    const png = PNG.sync.read(readFileSync(file));
    const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    expect(decoded?.data).toBe(j.payload);
    const parsed = parseVietQR(decoded!.data);
    expect(parsed.ok && parsed.crcValid).toBe(true);
    expect(parsed.ok && parsed.bin).toBe('970436');
    expect(parsed.ok && parsed.amount).toBe(500000);
  });
  it('vietqr decode reads back the fields of a PNG written by build', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vn-skills-'));
    const file = join(dir, 'qr.png');
    const built = run([
      'vietqr',
      'build',
      '--bank',
      'MB',
      '--account',
      '0123456789',
      '--amount',
      '150000',
      '--note',
      'don hang 42',
      '--out',
      file,
      '--json',
    ]).json();
    const r = run(['vietqr', 'decode', file, '--json']);
    expect(r.code).toBe(0);
    const j = r.json();
    expect(j.payload).toBe(built.payload);
    expect(j.crcValid).toBe(true);
    expect(j.isVietQR).toBe(true);
    expect(j.bin).toBe('970422');
    expect(j.account).toBe('0123456789');
    expect(j.amount).toBe(150000);
    expect(j.note).toBe(built.note);
  });
  it('vietqr decode fails clearly for an image without a QR', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vn-skills-'));
    const file = join(dir, 'blank.png');
    const png = new PNG({ width: 64, height: 64 });
    png.data.fill(255);
    writeFileSync(file, PNG.sync.write(png));
    const r = run(['vietqr', 'decode', file, '--json']);
    expect(r.code).not.toBe(0);
    expect(r.out + r.err).toMatch(/no QR code found/);
  });
  it('vietqr decode fails clearly for a file that is not a PNG', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vn-skills-'));
    const file = join(dir, 'qr.jpg');
    writeFileSync(file, 'not an image');
    const r = run(['vietqr', 'decode', file]);
    expect(r.code).not.toBe(0);
    expect(r.out + r.err).toMatch(/cannot read .* as PNG/);
  });
  it('vietqr decode with an empty path reports EMPTY, not ENOENT', () => {
    const r = run(['--json', 'vietqr', 'decode', '']);
    expect(r.code).not.toBe(0);
    const e = (r.json() as { error: { code: string; message: string; hint: string } }).error;
    expect(e.code).toBe('EMPTY');
    expect(e.message).toBe('No image file given');
    expect(e.hint).toBe('Pass the path to a PNG file, e.g. vn-skills vietqr decode qr.png.');
    expect(r.out).not.toMatch(/ENOENT/);
  });
  it('vietqr decode with a missing file names the file and says to check the path', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), 'does-not-exist.png');
    const r = run(['--json', 'vietqr', 'decode', file]);
    expect(r.code).not.toBe(0);
    const e = (r.json() as { error: { code: string; message: string; hint: string } }).error;
    expect(e.code).toBe('READ_ERROR');
    expect(e.message).toBe(`File "${file}" not found`);
    expect(e.hint).toBe('Check the path.');
    expect(r.out).not.toMatch(/ENOENT/);
  });
  it('vietqr decode quotes the file name for an existing non-PNG file', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), 'note.txt');
    writeFileSync(file, 'not an image');
    const r = run(['--json', 'vietqr', 'decode', file]);
    expect(r.code).not.toBe(0);
    const e = (r.json() as { error: { code: string; message: string; hint: string } }).error;
    expect(e.code).toBe('READ_ERROR');
    expect(e.message).toContain(`"${file}"`);
    expect(e.hint).toMatch(/Only PNG images are supported/);
  });
  it('holidays count', () => {
    expect(run(['holidays', 'count', '2026-02-10', '2026-03-02', '--json']).json()).toMatchObject({
      from: '2026-02-10',
      to: '2026-03-02',
      certain: true,
    });
    const bad = run(['holidays', 'count', '2026-02-10', 'nope', '--json']);
    expect(bad.code).not.toBe(0);
    expect(bad.json()).toMatchObject({ ok: false });
  });
  it('holidays year/check/add', () => {
    const y = run(['holidays', 'year', '2026', '--json']).json();
    expect(y.announced).toBe(true);
    expect((y.daysOff as Array<{ date: string }>).map((d) => d.date)).toContain('2026-11-24');
    expect(run(['holidays', 'check', '2026-02-16', '--json']).json()).toMatchObject({
      working: false,
      certain: true,
    });
    expect(run(['holidays', 'add', '12/02/2026', '3', '--json']).json()).toMatchObject({
      date: '2026-02-24',
    });
    const bad = run(['holidays', 'year', '1999', '--json']);
    expect(bad.code).not.toBe(0);
    expect(bad.json()).toMatchObject({ ok: false, error: { code: 'OUT_OF_RANGE' } });
  });
  it('holidays year --format nager', () => {
    const r = run(['holidays', 'year', '2026', '--format', 'nager']);
    expect(r.code).toBe(0);
    const arr = JSON.parse(r.out) as Array<{ date: string; countryCode: string }>;
    const y = run(['holidays', 'year', '2026', '--json']).json();
    expect(arr.map((h) => h.date)).toEqual(
      (y.daysOff as Array<{ date: string }>).map((d) => d.date),
    );
    expect(arr.every((h) => h.countryCode === 'VN')).toBe(true);
    expect(run(['holidays', 'year', '2026', '--format', 'xml']).code).toBe(1);
    const bad = run(['holidays', 'year', '1999', '--format', 'nager', '--json']);
    expect(bad.code).toBe(1);
    expect(bad.json()).toMatchObject({ ok: false, error: { code: 'OUT_OF_RANGE' } });
    const plain = run(['holidays', 'year', '1999', '--format', 'nager']);
    expect(plain.code).toBe(1);
    const base = run(['holidays', 'year', '1999']);
    expect(plain.code).toBe(base.code);
    expect(plain.out).toBe(base.out);
    expect(plain.err).toBe(base.err);
  });
  it('holidays ics --out writes the file', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), 'nghi-le.ics');
    const r = run(['holidays', 'ics', '2026', '--out', file]);
    expect(r.code).toBe(0);
    const j = r.json();
    expect(j).toMatchObject({ ok: true, year: 2026, path: file, announced: true });
    const t = readFileSync(file, 'utf8');
    expect(t.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(t.match(/BEGIN:VEVENT/g)?.length).toBe(j.events);
  });
  it('holidays ics without --out prints raw ICS', () => {
    const r = run(['holidays', 'ics', '2026']);
    expect(r.code).toBe(0);
    expect(r.out.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(r.out).toContain('END:VCALENDAR');
  });
  it('holidays ics --no-working-saturdays and bad year', () => {
    const r = run(['holidays', 'ics', '2026', '--no-working-saturdays']);
    expect(r.out).toContain('BEGIN:VCALENDAR');
    expect(r.out).not.toContain('Đi làm bù');
    const bad = run(['holidays', 'ics', '1999', '--json']);
    expect(bad.code).not.toBe(0);
    expect(bad.json()).toMatchObject({ ok: false, error: { code: 'OUT_OF_RANGE' } });
  });
  it('lunar ics prints raw ICS, writes -o file and --json rows', () => {
    const r = run(['lunar', 'ics', '--from', '10/03/2026', '--months', '3']);
    expect(r.code).toBe(0);
    expect(r.out.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    const file = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), 'am.ics');
    expect(run(['lunar', 'ics', '--from', '10/03/2026', '--days', '1', '-o', file]).code).toBe(0);
    expect(readFileSync(file, 'utf8')).toContain('BEGIN:VEVENT');
    const j = run(['lunar', 'ics', '--from', '10/03/2026', '--json']).json();
    expect(j.rows.length).toBeGreaterThan(20);
    expect(run(['lunar', 'ics', '--days', '31', '--json']).code).not.toBe(0);
  });
  it('vietqr build writes SVG', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vn-skills-'));
    const file = join(dir, 'qr.svg');
    const r = run(['vietqr', 'build', '--bank', '970422', '--account', '123', '--out', file]);
    expect(r.code).toBe(0);
    expect(readFileSync(file, 'utf8')).toContain('<svg');
  });
  it('vietqr build fails with JSON error for unknown bank', () => {
    const r = run(['vietqr', 'build', '--bank', 'nope', '--account', '1']);
    expect(r.code).toBe(1);
    expect((r.json().error as { code: string }).code).toBe('BANK_NOT_FOUND');
  });
  it('vietqr parse', () => {
    const r = run([
      'vietqr',
      'parse',
      '00020101021238530010A000000727012300069704230109mynamebvh0208QRIBFTTA53037045405500005802VN62080804test6304AB76',
    ]);
    expect(r.code).toBe(0);
    expect(r.json().crcValid).toBe(true);
    expect(r.json().bin).toBe('970423');
  });
  it('vietqr parse shows merchant fields and kind', () => {
    const p =
      '00020101021138570010A00000072701270006970436011300110012345670208QRIBFTTA5204581253037045802VN5910CUA HANG A6006HA NOI63047523';
    const j = run(['vietqr', 'parse', p]).json();
    expect(j).toMatchObject({
      kind: 'account',
      merchantName: 'CUA HANG A',
      merchantCity: 'HA NOI',
      merchantCategoryCode: '5812',
    });
    const t = run(['vietqr', 'parse', p, '--pretty']).out;
    expect(t).toContain('CUA HANG A');
    expect(t).toContain('account');
  });
  it('vietqr banks text shows SWIFT and finds by SWIFT', () => {
    const r = run(['vietqr', 'banks', 'bftvvnvx', '--pretty']);
    expect(r.out).toContain('BFTVVNVX');
    expect(r.out).toContain('970436');
  });
  it('vietqr banks', () => {
    const r = run(['vietqr', 'banks', 'vietcom']);
    expect((r.json().banks as unknown[]).length).toBeGreaterThan(0);
  });

  it('taxid validate ok', () => {
    const r = run(['taxid', 'validate', '0100233488-001']);
    expect(r.code).toBe(0);
    expect(r.json().kind).toBe('branch');
  });
  it('--json id parse keeps warnings out of stderr', () => {
    const r = run(['--json', 'id', 'parse', '001099012345']);
    expect(r.err).toBe('');
    expect((r.json().warnings as unknown[]).length).toBeGreaterThan(0);
  });
  it('--pretty id parse prints warnings to stderr', () => {
    expect(run(['--pretty', 'id', 'parse', '001099012345']).err).toContain('warning: ');
  });
  it('--json taxid validate keeps warnings out of stderr', () => {
    const r = run(['--json', 'taxid', 'validate', '001099012345']);
    expect(r.err).toBe('');
    expect((r.json().warnings as unknown[]).length).toBeGreaterThan(0);
  });
  it('--pretty taxid validate prints warnings to stderr', () => {
    expect(run(['--pretty', 'taxid', 'validate', '001099012345']).err).toContain('warning: ');
  });
  it('taxid validate empty', () => {
    const r = run(['taxid', 'validate', '']);
    expect(r.code).toBe(1);
    expect((r.json().error as { code: string }).code).toBe('EMPTY');
  });
  it('taxid validate bad', () => {
    const r = run(['taxid', 'validate', '0100233480']);
    expect(r.code).toBe(1);
    expect((r.json().error as { code: string }).code).toBe('INVALID_CHECKSUM');
  });

  it('money speak rewrites text', () => {
    const r = run(['money', 'speak', 'giảm 15%']);
    expect(r.json().text).toBe(`giảm ${words15()} phần trăm`);
  });
  it('money speak --pretty prints plain text and reads stdin', () => {
    expect(run(['money', 'speak', '-', '--pretty'], '15%').out.trim()).toBe(
      `${words15()} phần trăm`,
    );
  });
  it('money words', () => {
    const r = run(['money', 'words', '1200000']);
    expect(r.json().words).toBe('một triệu hai trăm nghìn đồng');
  });
  it('money words --en', () => {
    expect(run(['money', 'words', '1200000', '--en']).json().words).toBe(
      'one million two hundred thousand dong',
    );
    expect(run(['money', 'words', '105', '--en', '--plain', '--pretty']).out.trim()).toBe(
      'one hundred five',
    );
  });
  it('money words --plain reads without a unit', () => {
    expect(run(['money', 'words', '30', '--plain', '--pretty']).out.trim()).toBe('ba mươi');
    expect(run(['money', 'words', '105', '--plain', '--pretty']).out.trim()).toBe(
      'một trăm lẻ năm',
    );
    expect(run(['money', 'words', '0', '--plain', '--pretty']).out.trim()).toBe('không');
  });
  it('money words --plain honours --thousand and negatives', () => {
    expect(run(['money', 'words', '--plain', '--thousand', 'ngàn', '1500']).json().words).toBe(
      'một ngàn năm trăm',
    );
    expect(run(['money', 'words', '--plain', '--', '-5']).json().words).toBe('âm năm');
  });
  it('money words --plain rejects unit and chan', () => {
    for (const extra of [['--unit', 'USD'], ['-u', ''], ['--chan']]) {
      const r = run(['money', 'words', '1000', '--plain', ...extra]);
      expect(r.code).not.toBe(0);
      expect(r.out + r.err).toContain('--plain');
    }
  });
  it('money words --ordinal reads an ordinal', () => {
    expect(run(['money', 'words', '4', '--ordinal', '--pretty']).out.trim()).toBe('thứ tư');
    expect(run(['money', 'words', '2', '--ordinal', '--second', 'hai']).json().words).toBe(
      'thứ hai',
    );
    expect(run(['money', 'words', '2', '--ordinal', '--second', 'ba']).code).not.toBe(0);
    for (const extra of ['--chan', '--en']) {
      expect(run(['money', 'words', '4', '--ordinal', extra]).code).not.toBe(0);
    }
  });
  it('money words --pretty prints plain text', () => {
    expect(run(['money', 'words', '15', '--pretty']).out.trim()).toBe('mười lăm đồng');
  });

  it('money words -- -5 works with the separator', () => {
    const r = run(['--json', 'money', 'words', '--', '-5']);
    expect(r.code).toBe(0);
    expect(r.json().words).toBe('âm năm đồng');
  });
  it('money words -5 works or tells the user to use --', () => {
    const r = run(['--json', 'money', 'words', '-5']);
    if (r.code === 0) expect(r.json().words).toBe('âm năm đồng');
    else expect(r.out + r.err).toContain('money words -- -5');
  });
  it('money words -1200000 --thousand ngàn works or hints at --', () => {
    const r = run(['--json', 'money', 'words', '-1200000', '--thousand', 'ngàn']);
    if (r.code === 0) expect(r.json().words).toBe('âm một triệu hai trăm ngàn đồng');
    else expect(r.out + r.err).toContain('--');
    expect(r.out + r.err).not.toMatch(/unknown option '-1200000'$/m);
  });
  it('money words still rejects a real unknown option', () => {
    const r = run(['money', 'words', '5', '--foo']);
    expect(r.code).not.toBe(0);
    expect(r.out + r.err).toContain('--foo');
  });
  it('money words --help explains negative amounts', () => {
    expect(run(['money', 'words', '--help']).out).toContain('-- -');
  });

  it('lunar from-solar', () => {
    const r = run(['lunar', 'from-solar', '29/01/2025']);
    expect(r.json().text).toBe('Mùng 1 tháng Giêng năm Ất Tỵ');
  });
  it('lunar from-solar --hour', () => {
    const j = run(['lunar', 'from-solar', '10/02/2024', '--hour', '0']).json();
    expect(j).toMatchObject({ hourCanChi: 'Giáp Tý', hourBranch: 'Tý', hourRange: '23:00-01:00' });
    const b = (h: string) => run(['lunar', 'from-solar', '10/02/2024', '--hour', h]).json();
    expect(b('23').hourBranch).toBe('Tý');
    expect(b('1').hourBranch).toBe('Sửu');
    expect(b('1').hourRange).toBe('01:00-03:00');
    expect(b('22').hourBranch).toBe('Hợi');
    expect(b('22').hourRange).toBe('21:00-23:00');
    expect(run(['lunar', 'from-solar', '10/02/2024']).json().hourCanChi).toBeUndefined();
    for (const h of ['24', '-1', '1.5']) {
      const r = run(['lunar', 'from-solar', '10/02/2024', '--hour', h]);
      expect(r.code).toBe(1);
      expect(r.json()).toMatchObject({ ok: false, error: { code: 'INVALID_HOUR' } });
      expect((r.json() as { error: { hint?: string } }).error.hint).toBeTruthy();
    }
  });
  describe('lunar --tz', () => {
    function findTzDiff() {
      for (let y = 1950; y <= 1967; y++)
        for (let m = 1; m <= 12; m++)
          for (let d = 1; d <= 28; d++) {
            const a = solarToLunar(d, m, y, 7);
            const b = solarToLunar(d, m, y, 8);
            if (a.ok && b.ok && (a.day !== b.day || a.month !== b.month)) return { d, m, y, a, b };
          }
      throw new Error('no difference found');
    }
    it('from-solar --tz 8 returns the UTC+8 result; default unchanged', () => {
      const { d, m, y, a, b } = findTzDiff();
      const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const j = run(['lunar', 'from-solar', date, '--tz', '8']).json();
      expect(j).toMatchObject({ day: b.ok && b.day, month: b.ok && b.month, timeZone: 8 });
      const def = run(['lunar', 'from-solar', date]).json();
      expect(def).toMatchObject({ day: a.ok && a.day, month: a.ok && a.month });
      expect(def.timeZone).toBeUndefined();
    });
    it('rejects invalid --tz', () => {
      for (const cmd of ['from-solar', 'to-solar'])
        for (const tz of ['abc', '20']) {
          const r = run(['lunar', cmd, '15/01/1960', '--tz', tz]);
          expect(r.code).not.toBe(0);
          expect(r.json()).toMatchObject({ ok: false, error: { code: 'INVALID_TIMEZONE' } });
        }
    });
    it('to-solar --tz 8 matches core', () => {
      const c = lunarToSolar(1, 7, 1960, false, 8);
      const j = run(['lunar', 'to-solar', '01/07/1960', '--tz', '8']).json() as {
        solar: { day: number; month: number; year: number };
        timeZone: number;
      };
      expect(c.ok).toBe(true);
      if (c.ok) expect(j.solar).toMatchObject({ day: c.day, month: c.month, year: c.year });
      expect(j.timeZone).toBe(8);
    });
  });
  it('lunar month', () => {
    const j = run(['lunar', 'month', '02/2027']).json() as { days: Array<{ date: string }> };
    expect(j.days).toHaveLength(28);
    const iso = run(['lunar', 'month', '2027-02']).json() as typeof j & { month: number };
    expect(iso.month).toBe(2);
    expect(iso.days).toEqual(j.days);
    const bad = run(['lunar', 'month', '13/2026']);
    expect(bad.code).toBe(1);
    expect(bad.json()).toMatchObject({ ok: false, error: { code: 'INVALID_DATE' } });
  });
  it('lunar to-solar', () => {
    const r = run(['lunar', 'to-solar', '1/1/2026']);
    expect((r.json().solar as { date: string }).date).toBe('2026-02-17');
  });
  it('lunar to-solar accepts lunar day 30 of month 2 (Gregorian-invalid)', () => {
    const r = run(['lunar', 'to-solar', '30/2/2023']);
    expect(r.json().ok).toBe(true);
  });
  it('lunar to-solar rejects day 31 with lunar wording and hint', () => {
    const r = run(['--json', 'lunar', 'to-solar', '31/2/2024']);
    expect(r.json()).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_DATE',
        message: 'Day 31 is out of range for lunar month 02/2024 (lunar months have 29 or 30 days)',
        hint: 'Lunar dates use dd/mm/yyyy with day 1-30.',
      },
    });
  });
  it('lunar holidays --public', () => {
    const r = run(['lunar', 'holidays', '2025', '--public']);
    expect(
      (r.json().holidays as Array<{ name: string }>).some((h) => h.name.includes('Giỗ Tổ')),
    ).toBe(true);
  });

  it('address convert', () => {
    const r = run(['address', 'convert', '12 Nguyễn Huệ, P. Bến Nghé, Q.1, TP.HCM']);
    expect(r.code).toBe(0);
    expect((r.json().new as { ward: { fullName: string } }).ward.fullName).toBe('Phường Sài Gòn');
  });
  it('address convert --schema prints a PostalAddress', () => {
    const r = run(['address', 'convert', '--schema', '12 Nguyễn Huệ, P. Bến Nghé, Q.1, TP.HCM']);
    expect(r.code).toBe(0);
    expect(r.json()).toMatchObject({
      '@type': 'PostalAddress',
      addressLocality: 'Phường Sài Gòn',
      postalCode: '71016',
      addressCountry: 'VN',
    });
  });
  it('address convert --schema keeps a split ward visible on stderr', () => {
    const plain = run(['address', 'convert', '--json', 'Xã Tân Thạnh, huyện Thới Lai, Cần Thơ']);
    expect(plain.json().mappingType).toBe('divided');
    const candidates = plain.json().candidates as Array<{ fullName: string }>;
    const r = run(['address', 'convert', '--schema', 'Xã Tân Thạnh, huyện Thới Lai, Cần Thơ']);
    expect(r.code).toBe(0);
    expect(r.json()).toMatchObject({ '@type': 'PostalAddress' });
    expect(r.err).toMatch(/^candidates: .*\(default, used above\)/m);
    for (const c of candidates) expect(r.err).toContain(c.fullName);
    expect(r.err).toMatch(/^warning: .*split into/m);
  });
  it('address parse', () => {
    const r = run(['address', 'parse', 'Phường Hoàn Kiếm, Hà Nội']);
    expect((r.json().ward as { fullName: string }).fullName).toBe('Phường Hoàn Kiếm');
  });
  it('name split accepts unquoted multi-word text', () => {
    const quoted = run(['name', 'split', 'Tôn Thất Tùng']);
    const bare = run(['name', 'split', 'Tôn', 'Thất', 'Tùng']);
    expect(bare.code).toBe(0);
    expect(bare.json()).toEqual(quoted.json());
  });
  it('name capitalize accepts unquoted multi-word text', () => {
    const r = run(['name', 'capitalize', 'nguyễn', 'VĂN', 'a']);
    expect(r.code).toBe(0);
    expect(r.json()).toMatchObject({ ok: true, name: 'Nguyễn Văn A', changed: true });
  });
  it('address convert accepts unquoted multi-word text', () => {
    const quoted = run(['address', 'convert', 'P. Bến Nghé, Q.1, TP.HCM']);
    const bare = run(['address', 'convert', 'P.', 'Bến', 'Nghé,', 'Q.1,', 'TP.HCM']);
    expect(bare.code).toBe(0);
    expect(bare.json()).toEqual(quoted.json());
  });
  describe('address convert-file', () => {
    const OLD = 'P. Bến Nghé, Q.1, TP.HCM';
    const tmpFile = (name: string, content: string) => {
      const file = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), name);
      writeFileSync(file, content);
      return file;
    };
    const ndjson = (out: string) =>
      out
        .split('\n')
        .filter((l) => l.trim() !== '')
        .map((l) => JSON.parse(l) as Record<string, unknown>);
    // Minimal RFC 4180 reader for asserting on the CSV output.
    const parseCsv = (text: string) => {
      const rows: string[][] = [];
      let row: string[] = [];
      let cell = '';
      let quoted = false;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
          if (ch === '"' && text[i + 1] === '"') {
            cell += '"';
            i++;
          } else if (ch === '"') quoted = false;
          else cell += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === ',') {
          row.push(cell);
          cell = '';
        } else if (ch === '\n' || ch === '\r') {
          if (ch === '\r' && text[i + 1] === '\n') i++;
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
        } else cell += ch;
      }
      if (cell !== '' || row.length > 0) {
        row.push(cell);
        rows.push(row);
      }
      return rows;
    };

    it('is listed in address --help', () => {
      expect(run(['address', '--help']).out).toContain('convert-file');
    });

    it('exits 0 without an EPIPE trace when stdout is closed early', async () => {
      const file = tmpFile('big.txt', `${OLD}\n`.repeat(800));
      const child = spawn(process.execPath, [CLI, '--json', 'address', 'convert-file', file]);
      let err = '';
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (d: string) => (err += d));
      child.stdout.once('data', () => child.stdout.destroy());
      const code = await new Promise<number | null>((done) => child.on('close', done));
      expect(err).not.toContain('EPIPE');
      expect(err).not.toContain('Unhandled');
      expect(code).toBe(0);
    }, 30_000);

    it('converts lines, skips blanks, keeps 1-based line numbers, exits 2 on failures', () => {
      const file = tmpFile('addr.txt', `${OLD}\n\nasdf qwerty 123\n`);
      const r = run(['address', 'convert-file', file]);
      expect(r.code).toBe(2);
      expect(r.err).toContain('converted 1, failed 1');
      const rows = ndjson(r.out);
      expect(rows).toHaveLength(2);
      const first = rows[0]!;
      const second = rows[1]!;
      expect(first.ok).toBe(true);
      expect(first.line).toBe(1);
      expect(first.input).toBe(OLD);
      expect((first.new as { ward: { fullName: string } }).ward.fullName).toBe('Phường Sài Gòn');
      expect(second.ok).toBe(false);
      expect(second.line).toBe(3);
      expect(second.input).toBe('asdf qwerty 123');
      expect(second.error).toBeDefined();
    });

    it('exits 0 when every line converts', () => {
      const file = tmpFile('ok.txt', `${OLD}\n${OLD}\n`);
      const r = run(['address', 'convert-file', file]);
      expect(r.code).toBe(0);
      expect(ndjson(r.out).map((o) => o.line)).toEqual([1, 2]);
    });

    it('reads stdin with "-"', () => {
      const r = run(['address', 'convert-file', '-'], `${OLD}\n`);
      expect(r.code).toBe(0);
      const rows = ndjson(r.out);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.ok).toBe(true);
      expect(rows[0]!.line).toBe(1);
    });

    describe('encodings', () => {
      const tmpBytes = (name: string, bytes: Buffer) => {
        const file = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), name);
        writeFileSync(file, bytes);
        return file;
      };
      // 'P. Bến Nghé, Q.1, TP.HCM' in Windows-1258: ê = EA, combining acute = EC, é = E9.
      const cp1258 = Buffer.concat([
        Buffer.from('P. B', 'latin1'),
        Buffer.from([0xea, 0xec]),
        Buffer.from('n Ngh', 'latin1'),
        Buffer.from([0xe9]),
        Buffer.from(', Q.1, TP.HCM\n', 'latin1'),
      ]);
      const expected = () =>
        ndjson(run(['address', 'convert-file', tmpFile('u.txt', `${OLD}\n`)]).out);

      it('--encoding windows-1258 gives the same output as the UTF-8 file', () => {
        const r = run([
          'address',
          'convert-file',
          tmpBytes('w.txt', cp1258),
          '--encoding',
          'windows-1258',
        ]);
        expect(r.code).toBe(0);
        expect(ndjson(r.out)).toEqual(expected());
      });

      it('detects a UTF-16LE byte-order mark without --encoding', () => {
        const buf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`${OLD}\n`, 'utf16le')]);
        const r = run(['address', 'convert-file', tmpBytes('le.txt', buf)]);
        expect(r.code).toBe(0);
        expect(ndjson(r.out)).toEqual(expected());
      });

      it('detects a UTF-16BE byte-order mark without --encoding', () => {
        const le = Buffer.from(`${OLD}\n`, 'utf16le');
        const be = Buffer.from(le).swap16();
        const r = run([
          'address',
          'convert-file',
          tmpBytes('be.txt', Buffer.concat([Buffer.from([0xfe, 0xff]), be])),
        ]);
        expect(r.code).toBe(0);
        expect(ndjson(r.out)).toEqual(expected());
      });

      it('Windows-1258 bytes read as UTF-8 give an ENCODING error with a hint', () => {
        const r = run(['--json', 'address', 'convert-file', tmpBytes('bad.txt', cp1258)]);
        expect(r.code).toBe(1);
        const j = r.json() as {
          ok: boolean;
          error: { code: string; message: string; hint: string };
        };
        expect(j.ok).toBe(false);
        expect(j.error.code).toBe('ENCODING');
        expect(j.error.message).toContain('1');
        expect(j.error.hint).toContain('--encoding windows-1258');
      });

      it('unknown --encoding label gives an ENCODING error listing known labels', () => {
        const r = run([
          '--json',
          'address',
          'convert-file',
          tmpFile('x.txt', `${OLD}\n`),
          '--encoding',
          'nope-9',
        ]);
        expect(r.code).toBe(1);
        const j = r.json() as { error: { code: string; hint: string } };
        expect(j.error.code).toBe('ENCODING');
        expect(j.error.hint).toContain('windows-1258');
        expect(j.error.hint).toContain('utf-16be');
      });

      it('matches decomposed (NFD) Vietnamese text after NFC normalisation', () => {
        const r = run(['address', 'convert-file', tmpFile('nfd.txt', `${OLD.normalize('NFD')}\n`)]);
        expect(r.code).toBe(0);
        expect(ndjson(r.out)).toEqual(expected());
      });
    });

    it('--csv --column appends result columns in order and handles quoted commas', () => {
      const file = tmpFile(
        'in.csv',
        `id,name,address\n1,"Nguyễn, Văn A","${OLD}"\n2,B,asdf qwerty 123\n`,
      );
      const r = run(['address', 'convert-file', file, '--csv', '--column', 'address']);
      expect(r.code).toBe(2);
      expect(r.err).toContain('converted 1, failed 1');
      const rows = parseCsv(r.out);
      expect(rows[0]).toEqual([
        'id',
        'name',
        'address',
        'new_address',
        'new_ward_code',
        'new_province_code',
        'mapping_type',
        'confidence',
        'warnings',
      ]);
      expect(rows).toHaveLength(3);
      const ok = rows[1]!;
      expect(ok.slice(0, 3)).toEqual(['1', 'Nguyễn, Văn A', OLD]);
      expect(ok[3]).toBe('Phường Sài Gòn, Thành phố Hồ Chí Minh');
      expect(ok[4]).toBe('26740');
      expect(ok[5]).toBe('79');
    });

    it('--csv supports newlines inside quoted fields', () => {
      const file = tmpFile('nl.csv', `id,address\n1,"${OLD}\nghi chú"\n`);
      const r = run(['address', 'convert-file', file, '--csv', '--column', 'address']);
      const rows = parseCsv(r.out);
      expect(rows).toHaveLength(2);
      expect(rows[1]!.slice(0, 1)).toEqual(['1']);
    });

    it('--csv with an unknown column fails with a clear error', () => {
      const file = tmpFile('bad.csv', `id,address\n1,"${OLD}"\n`);
      const r = run(['address', 'convert-file', file, '--csv', '--column', 'nope']);
      expect(r.code).not.toBe(0);
      expect(r.code).not.toBe(2);
      expect(`${r.out}${r.err}`).toContain('nope');
    });

    it('--csv without --column fails', () => {
      const file = tmpFile('nocol.csv', `id,address\n1,"${OLD}"\n`);
      const r = run(['address', 'convert-file', file, '--csv']);
      expect(r.code).not.toBe(0);
      expect(`${r.out}${r.err}`).toContain('column');
    });

    it('--json: --csv without --column prints MISSING_COLUMN JSON and exits 1', () => {
      const file = tmpFile('nocol-json.csv', `id,address\n1,"${OLD}"\n`);
      const r = run(['--json', 'address', 'convert-file', file, '--csv']);
      expect(r.code).toBe(1);
      const j = r.json() as { ok: boolean; error: { code: string; message: string } };
      expect(j.ok).toBe(false);
      expect(j.error.code).toBe('MISSING_COLUMN');
      expect(j.error.message).toContain('column');
    });

    it('--json: unreadable file prints READ_ERROR JSON and exits 1', () => {
      const missing = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), 'nofile');
      const r = run(['--json', 'address', 'convert-file', missing]);
      expect(r.code).toBe(1);
      const j = r.json() as { ok: boolean; error: { code: string } };
      expect(j.ok).toBe(false);
      expect(j.error.code).toBe('READ_ERROR');
    });

    it('--json: unknown column prints COLUMN_NOT_FOUND JSON with a hint listing columns', () => {
      const file = tmpFile('bad-json.csv', `name,address\n1,"${OLD}"\n`);
      const r = run(['--json', 'address', 'convert-file', file, '--csv', '--column', 'nope']);
      expect(r.code).toBe(1);
      const j = r.json() as { ok: boolean; error: { code: string; hint: string } };
      expect(j.ok).toBe(false);
      expect(j.error.code).toBe('COLUMN_NOT_FOUND');
      expect(j.error.hint).toContain('name');
      expect(j.error.hint).toContain('address');
    });

    describe('structured columns', () => {
      const P = 'TP.HCM';
      const D = 'Q.1';
      const W = 'P. Bến Nghé';
      const S = '12 Lê Lợi';
      const RES = [
        'new_address',
        'new_ward_code',
        'new_province_code',
        'mapping_type',
        'confidence',
        'warnings',
      ];
      const expectedCells = (input: Parameters<typeof convertAddress>[0]) => {
        const r = convertAddress(input);
        if (!r.ok) throw new Error('core conversion failed');
        return [
          r.new.formatted,
          r.new.ward?.code ?? '',
          r.new.province.code,
          r.mappingType,
          String(r.confidence),
          r.warnings.join('; '),
        ];
      };
      const structured = [
        '--csv',
        '--province-column',
        'province',
        '--district-column',
        'district',
        '--ward-column',
        'ward',
      ];

      it('province/district/ward columns equal convertAddress on the structured input', () => {
        const file = tmpFile('s.csv', `id,province,district,ward\n1,${P},${D},"${W}"\n`);
        const r = run(['address', 'convert-file', file, ...structured]);
        expect(r.code).toBe(0);
        const rows = parseCsv(r.out);
        expect(rows[0]).toEqual(['id', 'province', 'district', 'ward', ...RES]);
        expect(rows[1]!.slice(0, 4)).toEqual(['1', P, D, W]);
        expect(rows[1]!.slice(4)).toEqual(expectedCells({ province: P, district: D, ward: W }));
      });

      it('province column only', () => {
        const file = tmpFile('p.csv', `id,province\n1,${P}\n`);
        const r = run(['address', 'convert-file', file, '--csv', '--province-column', 'province']);
        const rows = parseCsv(r.out);
        expect(rows[0]).toEqual(['id', 'province', ...RES]);
        expect(rows[1]!.slice(2)).toEqual(expectedCells({ province: P }));
      });

      it('province + ward + street columns, blank cells left out', () => {
        const file = tmpFile('pws.csv', `province,ward,street\n${P},"${W}",${S}\n${P},,\n`);
        const r = run([
          'address',
          'convert-file',
          file,
          '--csv',
          '--province-column',
          'province',
          '--ward-column',
          'ward',
          '--street-column',
          'street',
        ]);
        const rows = parseCsv(r.out);
        expect(rows[1]!.slice(3)).toEqual(expectedCells({ province: P, ward: W, street: S }));
        expect(rows[2]!.slice(3)).toEqual(expectedCells({ province: P }));
      });

      it('blank province cell fails the row and exits 2', () => {
        const file = tmpFile(
          'blank.csv',
          `province,district,ward\n${P},${D},"${W}"\n,${D},"${W}"\n`,
        );
        const r = run(['address', 'convert-file', file, ...structured]);
        expect(r.code).toBe(2);
        expect(r.err).toContain('converted 1, failed 1');
        const rows = parseCsv(r.out);
        expect(rows[2]!.slice(3, 8)).toEqual(['', '', '', '', '']);
        expect(rows[2]![8]).toMatch(/^error: /);
      });

      it('reads structured columns from stdin', () => {
        const input = `province,district,ward\n${P},${D},"${W}"\n`;
        const r = run(['address', 'convert-file', '-', ...structured], input);
        expect(r.code).toBe(0);
        expect(parseCsv(r.out)[1]!.slice(3)).toEqual(
          expectedCells({ province: P, district: D, ward: W }),
        );
      });

      it('--column with a structured option is CONFLICTING_OPTIONS', () => {
        const file = tmpFile('c.csv', `address,province\n"${OLD}",${P}\n`);
        const r = run([
          '--json',
          'address',
          'convert-file',
          file,
          '--csv',
          '--column',
          'address',
          '--province-column',
          'province',
        ]);
        expect(r.code).toBe(1);
        const j = r.json() as { ok: boolean; error: { code: string; hint: string } };
        expect(j.error.code).toBe('CONFLICTING_OPTIONS');
        expect(j.error.hint).toBeTruthy();
      });

      it('structured option without --province-column is MISSING_COLUMN', () => {
        const file = tmpFile('m.csv', `province,ward\n${P},"${W}"\n`);
        const r = run([
          '--json',
          'address',
          'convert-file',
          file,
          '--csv',
          '--ward-column',
          'ward',
        ]);
        expect(r.code).toBe(1);
        const j = r.json() as { error: { code: string } };
        expect(j.error.code).toBe('MISSING_COLUMN');
      });

      it('structured option without --csv is MISSING_COLUMN with a --csv hint', () => {
        const file = tmpFile('n.txt', `${OLD}\n`);
        const r = run(['--json', 'address', 'convert-file', file, '--province-column', 'province']);
        expect(r.code).toBe(1);
        const j = r.json() as { error: { code: string; hint: string } };
        expect(j.error.code).toBe('MISSING_COLUMN');
        expect(j.error.hint).toContain('--csv');
      });

      it('unknown structured column is COLUMN_NOT_FOUND listing available columns', () => {
        const file = tmpFile('u.csv', `province,ward\n${P},"${W}"\n`);
        const r = run([
          '--json',
          'address',
          'convert-file',
          file,
          '--csv',
          '--province-column',
          'province',
          '--district-column',
          'nope',
        ]);
        expect(r.code).toBe(1);
        const j = r.json() as { error: { code: string; hint: string } };
        expect(j.error.code).toBe('COLUMN_NOT_FOUND');
        expect(j.error.hint).toContain('province');
        expect(j.error.hint).toContain('ward');
      });
    });
  });
  it('address provinces lists 34', () => {
    expect(run(['address', 'provinces']).json().count).toBe(34);
  });

  it('einvoice example | validate | totals | create', () => {
    const ex = run(['einvoice', 'example']);
    expect(ex.code).toBe(0);
    const dir = mkdtempSync(join(tmpdir(), 'vn-skills-'));
    const file = join(dir, 'inv.json');
    writeFileSync(file, ex.out);
    expect(run(['einvoice', 'validate', file]).code).toBe(0);
    const t = run(['einvoice', 'totals', file]).json();
    expect(t.grandTotal).toBe(7_660_000);
    const c = run(['einvoice', 'create', file, '--provider', 'mock']).json();
    expect(c.status).toBe('issued');
    expect(c.number).toBe('00000001');
  });
  it('einvoice validate from stdin fails on bad data', () => {
    const r = run(['einvoice', 'validate', '-'], JSON.stringify({ series: 'x' }));
    expect(r.code).toBe(1);
    expect((r.json().errors as unknown[]).length).toBeGreaterThan(0);
  });
  it('einvoice create with misa reports missing config', () => {
    const ex = run(['einvoice', 'example']);
    const dir = mkdtempSync(join(tmpdir(), 'vn-skills-'));
    const file = join(dir, 'inv.json');
    writeFileSync(file, ex.out);
    const r = run(['einvoice', 'create', file, '--provider', 'misa']);
    expect(r.code).toBe(1);
    expect((r.json().error as { code: string }).code).toBe('CONFIG_ERROR');
  });
});

describe('vn-skills install', () => {
  function install(args: string[], cwd: string, home: string) {
    const r = spawnSync(process.execPath, [CLI, 'install', ...args], {
      encoding: 'utf8',
      cwd,
      env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    return { code: r.status, out: r.stdout, err: r.stderr };
  }
  const tmp = () => mkdtempSync(join(tmpdir(), 'vn-skills-'));

  it('--agent claude installs one skill into .claude/skills/<name> (project)', () => {
    const cwd = tmp();
    const r = install(['vietqr', '--agent', 'claude'], cwd, tmp());
    expect(r.code).toBe(0);
    expect(existsSync(join(cwd, '.claude', 'skills', 'vietqr', 'SKILL.md'))).toBe(true);
  });
  it('--global installs into ~/.claude/skills/<name>', () => {
    const cwd = tmp();
    const home = tmp();
    const r = install(['vn-lunar', '--agent', 'claude', '--global'], cwd, home);
    expect(r.code).toBe(0);
    expect(existsSync(join(home, '.claude', 'skills', 'vn-lunar', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(cwd, '.claude'))).toBe(false);
  });
  it('--agent cursor and codex use .cursor/skills and .codex/skills', () => {
    const cwd = tmp();
    expect(install(['vn-tax-id', '--agent', 'cursor'], cwd, tmp()).code).toBe(0);
    expect(install(['vn-tax-id', '--agent', 'codex'], cwd, tmp()).code).toBe(0);
    expect(existsSync(join(cwd, '.cursor', 'skills', 'vn-tax-id', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(cwd, '.codex', 'skills', 'vn-tax-id', 'SKILL.md'))).toBe(true);
  });
  it('"all" installs every bundled skill', () => {
    const cwd = tmp();
    const r = install(['all', '--agent', 'claude'], cwd, tmp());
    expect(r.code).toBe(0);
    const expected = readdirSync(join(__dirname, '..', 'skills')).sort();
    expect(readdirSync(join(cwd, '.claude', 'skills')).sort()).toEqual(expected);
  });
  it('refuses to overwrite without --force, overwrites with it', () => {
    const cwd = tmp();
    const home = tmp();
    install(['vietqr', '--agent', 'claude'], cwd, home);
    const file = join(cwd, '.claude', 'skills', 'vietqr', 'SKILL.md');
    writeFileSync(file, 'local edit');
    const r = install(['vietqr', '--agent', 'claude'], cwd, home);
    expect(r.code).not.toBe(0);
    expect(readFileSync(file, 'utf8')).toBe('local edit');
    const f = install(['vietqr', '--agent', 'claude', '--force'], cwd, home);
    expect(f.code).toBe(0);
    expect(readFileSync(file, 'utf8')).not.toBe('local edit');
  });
  it('--dry-run prints actions and writes nothing', () => {
    const cwd = tmp();
    const r = install(['vietqr', '--agent', 'claude', '--dry-run'], cwd, tmp());
    expect(r.code).toBe(0);
    expect(r.out).toContain('vietqr');
    expect(existsSync(join(cwd, '.claude'))).toBe(false);
  });
  it('--agent agents installs into .agents/skills/<name> (project)', () => {
    const cwd = tmp();
    const r = install(['vietqr', '--agent', 'agents'], cwd, tmp());
    expect(r.code).toBe(0);
    expect(existsSync(join(cwd, '.agents', 'skills', 'vietqr', 'SKILL.md'))).toBe(true);
  });
  it('--agent agents --global installs into ~/.agents/skills/<name>', () => {
    const cwd = tmp();
    const home = tmp();
    const r = install(['vn-lunar', '--agent', 'agents', '--global'], cwd, home);
    expect(r.code).toBe(0);
    expect(existsSync(join(home, '.agents', 'skills', 'vn-lunar', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(cwd, '.agents'))).toBe(false);
  });
  it('--agent agents --dry-run prints the .agents target and writes nothing', () => {
    const cwd = tmp();
    const r = install(['vietqr', '--agent', 'agents', '--dry-run'], cwd, tmp());
    expect(r.code).toBe(0);
    expect(r.out).toContain('[dry-run]');
    expect(r.out).toContain(join('.agents', 'skills', 'vietqr'));
    expect(existsSync(join(cwd, '.agents'))).toBe(false);
  });
  it('--agent agents refuses to overwrite without --force', () => {
    const cwd = tmp();
    const home = tmp();
    install(['vietqr', '--agent', 'agents'], cwd, home);
    const file = join(cwd, '.agents', 'skills', 'vietqr', 'SKILL.md');
    writeFileSync(file, 'local edit');
    expect(install(['vietqr', '--agent', 'agents'], cwd, home).code).not.toBe(0);
    expect(readFileSync(file, 'utf8')).toBe('local edit');
    expect(install(['vietqr', '--agent', 'agents', '--force'], cwd, home).code).toBe(0);
    expect(readFileSync(file, 'utf8')).not.toBe('local edit');
  });
  it('--agent copilot installs into .github/skills/<name> (project)', () => {
    const cwd = tmp();
    const r = install(['vietqr', '--agent', 'copilot'], cwd, tmp());
    expect(r.code).toBe(0);
    expect(existsSync(join(cwd, '.github', 'skills', 'vietqr', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(cwd, '.copilot'))).toBe(false);
  });
  it('--agent copilot --global installs into ~/.copilot/skills/<name>', () => {
    const cwd = tmp();
    const home = tmp();
    const r = install(['vn-lunar', '--agent', 'copilot', '--global'], cwd, home);
    expect(r.code).toBe(0);
    expect(existsSync(join(home, '.copilot', 'skills', 'vn-lunar', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(cwd, '.github'))).toBe(false);
  });
  it('--agent copilot --dry-run prints the .github target and writes nothing', () => {
    const cwd = tmp();
    const r = install(['vietqr', '--agent', 'copilot', '--dry-run'], cwd, tmp());
    expect(r.code).toBe(0);
    expect(r.out).toContain('[dry-run]');
    expect(r.out).toContain(join('.github', 'skills', 'vietqr'));
    expect(existsSync(join(cwd, '.github'))).toBe(false);
  });
  it('unknown-agent error lists agents', () => {
    const r = install(['vietqr', '--agent', 'nope'], tmp(), tmp());
    expect(r.code).not.toBe(0);
    expect(r.err).toContain('agents');
  });
  it.each(['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'])(
    'rejects Object.prototype key %s as an unknown agent',
    (name) => {
      const cwd = tmp();
      const r = install(['vietqr', '--agent', name, '--dry-run'], cwd, tmp());
      expect(r.code).not.toBe(0);
      expect(r.err).toContain(
        `Unknown agent "${name}". Use one of: claude, cursor, codex, agents, copilot`,
      );
      expect(readdirSync(cwd)).toEqual([]);
    },
  );
  it('rejects unknown skills', () => {
    const cwd = tmp();
    const r = install(['nope', '--agent', 'claude'], cwd, tmp());
    expect(r.code).not.toBe(0);
    expect(existsSync(join(cwd, '.claude'))).toBe(false);
  });
});

describe('bulk file commands (taxid validate-file, id parse-file, phone parse-file)', () => {
  const tmpFile = (name: string, content: string) => {
    const file = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), name);
    writeFileSync(file, content);
    return file;
  };
  const ndjson = (out: string) =>
    out
      .split('\n')
      .filter((l) => l.trim() !== '')
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  const csvLines = (out: string) =>
    out
      .split('\n')
      .filter((l) => l.trim() !== '')
      .map((l) => l.split(','));

  const cases = [
    {
      name: 'taxid validate-file',
      cmd: ['taxid', 'validate-file'],
      good: '0100233488-001',
      bad: 'abc',
      extra: ['normalized'],
    },
    {
      name: 'id parse-file',
      cmd: ['id', 'parse-file'],
      good: '001099012345',
      bad: 'abc',
      extra: ['province', 'birthYear'],
    },
    {
      name: 'phone parse-file',
      cmd: ['phone', 'parse-file'],
      good: '0912345678',
      bad: 'abc',
      extra: ['e164', 'carrier'],
    },
  ];

  for (const c of cases) {
    describe(c.name, () => {
      it('is listed in --help', () => {
        expect(run([...c.cmd, '--help']).code).toBe(0);
        expect(run([c.cmd[0]!, '--help']).out).toContain(c.cmd[1]!);
      });

      it('plain text: NDJSON with 1-based line numbers, blanks skipped, exit 0', () => {
        const file = tmpFile('ok.txt', `${c.good}\n\n${c.good}\n`);
        const r = run([...c.cmd, file]);
        expect(r.code).toBe(0);
        const rows = ndjson(r.out);
        expect(rows.map((o) => o.line)).toEqual([1, 3]);
        expect(rows[0]!.input).toBe(c.good);
      });

      it('plain text with an invalid row exits 2', () => {
        const file = tmpFile('bad.txt', `${c.good}\n${c.bad}\n`);
        const r = run([...c.cmd, file]);
        expect(r.code).toBe(2);
        const rows = ndjson(r.out);
        expect(rows).toHaveLength(2);
        expect(rows[1]!.line).toBe(2);
        expect(rows[1]!.input).toBe(c.bad);
      });

      it('reads stdin with "-"', () => {
        const r = run([...c.cmd, '-'], `${c.good}\n`);
        expect(r.code).toBe(0);
        const rows = ndjson(r.out);
        expect(rows).toHaveLength(1);
        expect(rows[0]!.input).toBe(c.good);
      });

      it('--csv --column appends valid and result columns, exit 2 on invalid row', () => {
        const file = tmpFile('in.csv', `id,value\n1,${c.good}\n2,${c.bad}\n`);
        const r = run([...c.cmd, file, '--csv', '--column', 'value']);
        expect(r.code).toBe(2);
        const rows = csvLines(r.out);
        expect(rows).toHaveLength(3);
        const header = rows[0]!;
        expect(header.slice(0, 2)).toEqual(['id', 'value']);
        for (const col of ['valid', ...c.extra]) expect(header).toContain(col);
        const v = header.indexOf('valid');
        expect(rows[1]![v]).toBe('true');
        expect(rows[2]![v]).toBe('false');
      });

      it('--json: summary { total, valid, invalid } on stderr', () => {
        const file = tmpFile('sum.txt', `${c.good}\n${c.bad}\n`);
        const r = run(['--json', ...c.cmd, file]);
        expect(r.code).toBe(2);
        expect(r.err).toContain('"total"');
        expect(JSON.parse(r.err.trim().split('\n').pop()!)).toMatchObject({
          total: 2,
          valid: 1,
          invalid: 1,
        });
      });

      it('--json: missing file prints READ_ERROR', () => {
        const missing = join(mkdtempSync(join(tmpdir(), 'vn-skills-')), 'nofile');
        const r = run(['--json', ...c.cmd, missing]);
        expect(r.code).toBe(1);
        expect(r.json()).toMatchObject({ ok: false, error: { code: 'READ_ERROR' } });
      });

      it('--json: unknown column prints COLUMN_NOT_FOUND', () => {
        const file = tmpFile('col.csv', `id,value\n1,${c.good}\n`);
        const r = run(['--json', ...c.cmd, file, '--csv', '--column', 'nope']);
        expect(r.code).toBe(1);
        expect(r.json()).toMatchObject({ ok: false, error: { code: 'COLUMN_NOT_FOUND' } });
      });
    });
  }

  it('phone <number> still works as a single-value command', () => {
    expect(run(['--json', 'phone', '0912345678']).json().e164).toBe('+84912345678');
  });
});

function words15() {
  const r = numberToWords(15);
  if (!r.ok) throw new Error(r.error.message);
  return r.words;
}

describe('vn-skills address export', () => {
  it('json (default) prints the Result with 34 provinces', () => {
    const r = run(['address', 'export', 'provinces']).json() as { ok: boolean; rows: unknown[] };
    expect(r.ok).toBe(true);
    expect(r.rows).toHaveLength(34);
  });
  it('csv wards parses back to the same number of rows as json', () => {
    const json = run(['address', 'export', 'wards']).json() as { rows: unknown[] };
    const csv = run(['address', 'export', 'wards', '--format', 'csv']);
    expect(csv.code).toBe(0);
    const lines = csv.out.split('\n');
    expect(lines[0]).toMatch(/^#.*SOURCES\.md/);
    const rows = parseCsv(lines.slice(1).join('\n'));
    expect(rows).toHaveLength(json.rows.length + 1);
  });
  it('sql provinces creates the table and inserts 34 rows', () => {
    const r = run(['address', 'export', 'provinces', '--format', 'sql']);
    expect(r.out).toContain('CREATE TABLE IF NOT EXISTS provinces');
    expect(r.out.match(/INSERT INTO provinces/g)).toHaveLength(34);
  });
  it('--out writes the file and prints { ok, file, rows }', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'vn-export-')), 'p.csv');
    const r = run(['address', 'export', 'provinces', '--format', 'csv', '--out', file]).json();
    expect(r).toMatchObject({ ok: true, file, rows: 34 });
    expect(existsSync(file)).toBe(true);
  });
  it('unknown table gives a JSON error with a hint under --json', () => {
    const r = run(['address', 'export', 'nope', '--json']);
    expect(r.code).not.toBe(0);
    const j = JSON.parse(r.out || r.err) as { ok: boolean; error: { code: string; hint?: string } };
    expect(j.ok).toBe(false);
    expect(j.error.code).toBe('INVALID_TABLE');
    expect(j.error.hint).toBeTruthy();
  });
  it('unknown format gives a JSON error with a hint under --json', () => {
    const r = run(['address', 'export', 'provinces', '--format', 'xml', '--json']);
    expect(r.code).not.toBe(0);
    const j = JSON.parse(r.out || r.err) as { ok: boolean; error: { hint?: string } };
    expect(j.ok).toBe(false);
    expect(j.error.hint).toBeTruthy();
  });
});

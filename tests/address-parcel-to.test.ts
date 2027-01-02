import { describe, expect, it } from 'vitest';
import * as core from '@vn-skills/core';

const ok = (s: string) => {
  const r = core.parseParcelRef(s);
  if (!r.ok) throw new Error(r.error.code);
  return r;
};

describe('parseParcelRef: tổ is not tờ', () => {
  it('ignores "Tổ 5" as a sheet and keeps it in rest', () => {
    const r = ok('thửa 91, Tổ 5, Khu phố 3');
    expect(r.sheet).toBeNull();
    expect(r.parcel).toBe('91');
    expect(r.rest).toContain('Tổ 5');
  });
  it('ignores unaccented-tone variants "tô 5" and "tố 5"', () => {
    expect(ok('thửa 91, tô 5').sheet).toBeNull();
    expect(ok('thửa 91, tố 5').sheet).toBeNull();
  });
  it('still reads tờ and TỜ, and skips a leading tổ', () => {
    expect(ok('Tổ 5, tờ 32 thửa 91').sheet).toBe('32');
    expect(ok('TỜ BẢN ĐỒ SỐ 7 THỬA 2').sheet).toBe('7');
    expect(ok('to 8 thua 3').sheet).toBe('8');
  });
  it('is NOT_FOUND when only "tổ 5" is present', () => {
    const r = core.parseParcelRef('Tổ 5, Khu phố 3');
    expect(r.ok).toBe(false);
  });
});

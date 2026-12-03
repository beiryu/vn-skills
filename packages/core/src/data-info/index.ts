import { DATASET, LEGACY_PROVINCES, MAPPING, PROVINCES } from '../address/data.js';
import { ANNOUNCED } from '../holidays/schedules.js';
import { FIRST_HOLIDAY_YEAR, LAST_HOLIDAY_YEAR } from '../holidays/index.js';
import { banksRegistered, listBanks } from '../vietqr/banks.js';
import { VERSION } from '../index.js';

export interface DataInfo {
  ok: true;
  package: string;
  address: {
    version: string;
    decree: string;
    generatedAt: string;
    provinces: number;
    wards: number;
  };
  legacy: { provinces: number; districts: number; wards: number };
  mapping: Record<string, number>;
  banks: { count: number; registered: boolean };
  holidays: {
    firstAnnouncedYear: number;
    lastAnnouncedYear: number;
    supportedYears: [number, number];
  };
  sourcesFile: string;
}

/** Versions and counts of the bundled datasets, read from the data at runtime. */
export function dataInfo(): DataInfo {
  const banks = listBanks();
  const years = Object.keys(ANNOUNCED).map(Number);
  return {
    ok: true,
    package: VERSION,
    address: {
      version: DATASET.version,
      decree: DATASET.decree,
      generatedAt: DATASET.generatedAt,
      provinces: PROVINCES.length,
      wards: PROVINCES.reduce((n, p) => n + p.wards.length, 0),
    },
    legacy: {
      provinces: LEGACY_PROVINCES.length,
      districts: LEGACY_PROVINCES.reduce((n, p) => n + p.districts.length, 0),
      wards: LEGACY_PROVINCES.reduce(
        (n, p) => n + p.districts.reduce((m, d) => m + d.wards.length, 0),
        0,
      ),
    },
    mapping: MAPPING.stats,
    banks: {
      count: banks.length,
      registered: banksRegistered(),
    },
    holidays: {
      firstAnnouncedYear: Math.min(...years),
      lastAnnouncedYear: Math.max(...years),
      supportedYears: [FIRST_HOLIDAY_YEAR, LAST_HOLIDAY_YEAR],
    },
    sourcesFile: 'packages/core/data/SOURCES.md',
  };
}

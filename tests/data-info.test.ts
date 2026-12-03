import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  DATASET,
  LEGACY_PROVINCES,
  MAPPING,
  PROVINCES,
  VERSION,
  dataInfo,
  listBanks,
  registerBanks,
  resetBanks,
  type Bank,
} from '@vn-skills/core';

const CLI = resolve(__dirname, '..', 'packages', 'cli', 'dist', 'index.js');
const SERVER = resolve(__dirname, '..', 'packages', 'mcp', 'dist', 'index.js');

const custom: Bank = {
  bin: '990001',
  code: 'TESTPAY',
  shortName: 'TestPay',
  name: 'Test Pay Wallet',
  keywords: [],
};

afterEach(() => resetBanks());

describe('dataInfo (core)', () => {
  it('reports address, legacy, mapping and package metadata from bundled data', () => {
    const info = dataInfo() as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(info.ok).toBe(true);
    expect(info.package).toBe(VERSION);
    expect(info.sourcesFile).toBe('packages/core/data/SOURCES.md');
    expect(info.address.version).toBe(DATASET.version);
    expect(info.address.decree).toBe(DATASET.decree);
    expect(info.address.generatedAt).toBe(DATASET.generatedAt);
    expect(info.address.provinces).toBe(PROVINCES.length);
    expect(info.address.wards).toBe(PROVINCES.reduce((n, p) => n + p.wards.length, 0));
    expect(info.legacy.provinces).toBe(LEGACY_PROVINCES.length);
    expect(info.legacy.districts).toBe(
      LEGACY_PROVINCES.reduce((n, p) => n + p.districts.length, 0),
    );
    expect(info.legacy.wards).toBe(
      LEGACY_PROVINCES.reduce((n, p) => n + p.districts.reduce((m, d) => m + d.wards.length, 0), 0),
    );
    expect(info.mapping).toEqual(MAPPING.stats);
    expect(info.holidays).toBeTypeOf('object');
  });

  it('reports registered runtime banks and forgets them after resetBanks', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const before = dataInfo() as any;
    expect(before.banks.count).toBe(listBanks().length);
    expect(before.banks.registered).toBe(false);
    registerBanks([custom]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((dataInfo() as any).banks.registered).toBe(true);
    resetBanks();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((dataInfo() as any).banks.registered).toBe(false);
  });
});

describe('vn-skills data info (CLI)', () => {
  it('--json prints the same object as dataInfo()', () => {
    const r = spawnSync(process.execPath, [CLI, 'data', 'info', '--json'], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual(JSON.parse(JSON.stringify(dataInfo())));
  });
});

describe('vn_data_info (MCP)', () => {
  const sets = ['all', 'vietqr', 'vn-address', 'vn-holidays'];
  for (const set of sets) {
    it(`is listed and returns dataInfo() with --toolsets ${set}`, async () => {
      const client = new Client({ name: 'test', version: '0.0.0' });
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: [SERVER, '--toolsets', set],
        }),
      );
      try {
        const tools = (await client.listTools()).tools;
        const tool = tools.find((t) => t.name === 'vn_data_info');
        expect(tool).toBeDefined();
        expect(tool!.annotations?.readOnlyHint).toBe(true);
        const r = await client.callTool({ name: 'vn_data_info', arguments: {} });
        const content = (r as { content: Array<{ text: string }> }).content;
        expect(JSON.parse(content[0]!.text)).toEqual(JSON.parse(JSON.stringify(dataInfo())));
      } finally {
        await client.close();
      }
    });
  }
});

import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const CLI = resolve(__dirname, '..', 'packages', 'cli', 'dist', 'index.js');

describe('vn-skills mcp config --write codex --force: sub-tables', () => {
  it('replaces [mcp_servers.vn-skills.*] sub-tables and keeps array continuation lines', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'vn-mcp-toml-')), 'config.toml');
    writeFileSync(
      f,
      [
        'a = 1',
        '[mcp_servers.vn-skills]',
        'command = "old"',
        'args = [',
        '  "x",',
        ']',
        '[mcp_servers.vn-skills.env]',
        'K = "orphan"',
        '[mcp_servers.other]',
        'command = "keep"',
        '',
      ].join('\n'),
    );
    const r = spawnSync(
      process.execPath,
      [CLI, 'mcp', 'config', '--client', 'codex', '--write', f, '--force'],
      { encoding: 'utf8' },
    );
    expect(r.status).toBe(0);
    const t = readFileSync(f, 'utf8');
    expect(t).not.toContain('orphan');
    expect(t).not.toContain('"old"');
    expect(t).not.toContain('vn-skills.env');
    expect(t).toContain('[mcp_servers.other]\ncommand = "keep"');
    expect(t.match(/\[mcp_servers\.vn-skills/g)).toHaveLength(1);
  });
});

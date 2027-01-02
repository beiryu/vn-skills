import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { VERSION } from '@vn-skills/core';

const CLI = resolve(__dirname, '..', 'packages', 'cli', 'dist', 'index.js');

function run(args: string[], cwd?: string) {
  const r = spawnSync(process.execPath, [CLI, 'mcp', 'config', ...args], { encoding: 'utf8', cwd });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

const tmp = () => mkdtempSync(join(tmpdir(), 'vn-mcp-config-'));
const PINNED = `@vn-skills/mcp@${VERSION}`;

describe('vn-skills mcp config: printing', () => {
  it('claude-code prints the claude mcp add command, pinned', () => {
    const r = run(['--client', 'claude-code']);
    expect(r.code).toBe(0);
    expect(r.out.trim()).toBe(`claude mcp add vn-skills -- npx -y ${PINNED}`);
  });

  it('claude-code --no-pin drops the version', () => {
    const r = run(['--client', 'claude-code', '--no-pin']);
    expect(r.out.trim()).toBe('claude mcp add vn-skills -- npx -y @vn-skills/mcp');
  });

  it.each(['claude-desktop', 'cursor', 'generic'])('%s prints mcpServers JSON', (client) => {
    const r = run(['--client', client]);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out)).toEqual({
      mcpServers: { 'vn-skills': { command: 'npx', args: ['-y', PINNED] } },
    });
  });

  it('--no-pin drops the version in JSON', () => {
    const r = run(['--client', 'cursor', '--no-pin']);
    expect(JSON.parse(r.out).mcpServers['vn-skills'].args).toEqual(['-y', '@vn-skills/mcp']);
  });

  it('vscode prints top-level servers with type stdio', () => {
    const r = run(['--client', 'vscode']);
    expect(JSON.parse(r.out)).toEqual({
      servers: { 'vn-skills': { type: 'stdio', command: 'npx', args: ['-y', PINNED] } },
    });
  });

  it('--toolsets and --tools are passed as server args', () => {
    const r = run(['--client', 'cursor', '--toolsets', 'vietqr,vn-address', '--tools', 'vn_phone']);
    expect(JSON.parse(r.out).mcpServers['vn-skills'].args).toEqual([
      '-y',
      PINNED,
      '--toolsets',
      'vietqr,vn-address',
      '--tools',
      'vn_phone',
    ]);
  });

  it('codex prints the TOML table', () => {
    const r = run(['--client', 'codex', '--toolsets', 'vietqr']);
    expect(r.out).toContain('[mcp_servers.vn-skills]');
    expect(r.out).toContain('command = "npx"');
    expect(r.out).toContain(`args = ["-y", "${PINNED}", "--toolsets", "vietqr"]`);
  });

  it('--list names every client', () => {
    const r = run(['--list']);
    expect(r.code).toBe(0);
    for (const c of ['claude-code', 'claude-desktop', 'cursor', 'vscode', 'codex', 'generic']) {
      expect(r.out).toContain(c);
    }
  });

  it.each(['constructor', 'nope', '__proto__'])('unknown client %s lists valid names', (c) => {
    const r = run(['--client', c]);
    expect(r.code).not.toBe(0);
    const text = r.out + r.err;
    expect(text).toContain('claude-desktop');
    expect(text).toContain('codex');
  });
});

describe('vn-skills mcp config --write', () => {
  it('claude-code does not support --write', () => {
    const dir = tmp();
    const r = run(['--client', 'claude-code', '--write', join(dir, 'x.json')]);
    expect(r.code).not.toBe(0);
    expect(existsSync(join(dir, 'x.json'))).toBe(false);
  });

  it('cursor --write defaults to .cursor/mcp.json', () => {
    const dir = tmp();
    const r = run(['--client', 'cursor', '--write'], dir);
    expect(r.code).toBe(0);
    const j = JSON.parse(readFileSync(join(dir, '.cursor', 'mcp.json'), 'utf8'));
    expect(j.mcpServers['vn-skills'].args).toEqual(['-y', PINNED]);
  });

  it('vscode --write defaults to .vscode/mcp.json', () => {
    const dir = tmp();
    const r = run(['--client', 'vscode', '--write'], dir);
    expect(r.code).toBe(0);
    const j = JSON.parse(readFileSync(join(dir, '.vscode', 'mcp.json'), 'utf8'));
    expect(j.servers['vn-skills'].type).toBe('stdio');
  });

  it.each(['claude-desktop', 'codex', 'generic'])('%s --write needs an explicit file', (c) => {
    const dir = tmp();
    const r = run(['--client', c, '--write'], dir);
    expect(r.code).not.toBe(0);
  });

  it('merges into an existing file, keeping other servers and keys', () => {
    const f = join(tmp(), 'mcp.json');
    writeFileSync(f, JSON.stringify({ other: 1, mcpServers: { foo: { command: 'foo' } } }));
    const r = run(['--client', 'claude-desktop', '--write', f]);
    expect(r.code).toBe(0);
    const j = JSON.parse(readFileSync(f, 'utf8'));
    expect(j.other).toBe(1);
    expect(j.mcpServers.foo).toEqual({ command: 'foo' });
    expect(j.mcpServers['vn-skills'].args).toEqual(['-y', PINNED]);
  });

  it('refuses to replace an existing entry without --force, replaces with it', () => {
    const f = join(tmp(), 'mcp.json');
    writeFileSync(f, JSON.stringify({ mcpServers: { 'vn-skills': { command: 'old' } } }));
    const refused = run(['--client', 'claude-desktop', '--write', f]);
    expect(refused.code).not.toBe(0);
    expect(JSON.parse(readFileSync(f, 'utf8')).mcpServers['vn-skills'].command).toBe('old');
    const forced = run(['--client', 'claude-desktop', '--write', f, '--force']);
    expect(forced.code).toBe(0);
    expect(JSON.parse(readFileSync(f, 'utf8')).mcpServers['vn-skills'].command).toBe('npx');
  });

  it('invalid JSON is an error and leaves the file untouched', () => {
    const dir = tmp();
    mkdirSync(dir, { recursive: true });
    const f = join(dir, 'mcp.json');
    writeFileSync(f, '{ not json');
    const r = run(['--client', 'cursor', '--write', f, '--json']);
    expect(r.code).not.toBe(0);
    expect(readFileSync(f, 'utf8')).toBe('{ not json');
    expect(r.out + r.err).toMatch(/json/i);
  });

  it('codex appends the TOML table, keeping existing content', () => {
    const f = join(tmp(), 'config.toml');
    writeFileSync(f, 'model = "x"\n');
    const r = run(['--client', 'codex', '--write', f]);
    expect(r.code).toBe(0);
    const t = readFileSync(f, 'utf8');
    expect(t).toContain('model = "x"');
    expect(t).toContain('[mcp_servers.vn-skills]');
    expect(t).toContain(PINNED);
  });

  it('codex refuses an existing table without --force; --force replaces only that table', () => {
    const f = join(tmp(), 'config.toml');
    writeFileSync(
      f,
      'a = 1\n\n[mcp_servers.vn-skills]\ncommand = "old"\n\n[mcp_servers.other]\ncommand = "keep"\n',
    );
    const refused = run(['--client', 'codex', '--write', f]);
    expect(refused.code).not.toBe(0);
    expect(readFileSync(f, 'utf8')).toContain('command = "old"');
    const forced = run(['--client', 'codex', '--write', f, '--force']);
    expect(forced.code).toBe(0);
    const t = readFileSync(f, 'utf8');
    expect(t).not.toContain('"old"');
    expect(t).toContain('a = 1');
    expect(t).toContain('[mcp_servers.other]\ncommand = "keep"');
    expect(t.match(/\[mcp_servers\.vn-skills\]/g)).toHaveLength(1);
    expect(t).toContain(PINNED);
  });
});

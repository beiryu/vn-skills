import { Command } from 'commander';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { VERSION } from '@vn-skills/core';
import { failExit } from '../output.js';

const SERVER = 'vn-skills';
const PKG = '@vn-skills/mcp';

interface ClientInfo {
  format: string;
  defaultFile?: string;
}

const CLIENTS = new Map<string, ClientInfo>([
  ['claude-code', { format: '`claude mcp add` command (no --write)' }],
  ['claude-desktop', { format: 'JSON, top-level mcpServers' }],
  ['cursor', { format: 'JSON, top-level mcpServers', defaultFile: '.cursor/mcp.json' }],
  [
    'vscode',
    { format: 'JSON, top-level servers with type stdio', defaultFile: '.vscode/mcp.json' },
  ],
  ['codex', { format: 'TOML, [mcp_servers.vn-skills]' }],
  ['generic', { format: 'JSON, top-level mcpServers' }],
]);

interface Opts {
  client?: string;
  write?: string | boolean;
  force?: boolean;
  toolsets?: string;
  tools?: string;
  pin: boolean;
  list?: boolean;
}

function serverArgs(o: Opts): string[] {
  const args = ['-y', o.pin ? `${PKG}@${VERSION}` : PKG];
  if (o.toolsets) args.push('--toolsets', o.toolsets);
  if (o.tools) args.push('--tools', o.tools);
  return args;
}

function jsonEntry(client: string, args: string[]): { key: string; entry: object } {
  if (client === 'vscode')
    return { key: 'servers', entry: { type: 'stdio', command: 'npx', args } };
  return { key: 'mcpServers', entry: { command: 'npx', args } };
}

function tomlTable(args: string[]): string {
  return `[mcp_servers.${SERVER}]\ncommand = "npx"\nargs = [${args.map((a) => JSON.stringify(a)).join(', ')}]\n`;
}

const TABLE_HEADER = /^\[mcp_servers\.vn-skills\][ \t]*(#.*)?$/;

// Real table headers only: `[a.b]` / `[[a.b]]`, not array continuation lines.
const ANY_HEADER = /^\[{1,2}\s*([\w.\-"' ]+?)\s*\]{1,2}\s*(#.*)?$/;

function isOwnTable(name: string): boolean {
  return name === `mcp_servers.${SERVER}` || name.startsWith(`mcp_servers.${SERVER}.`);
}

function mergeToml(existing: string, table: string, force: boolean): string {
  const lines = existing.split('\n');
  const start = lines.findIndex((l) => TABLE_HEADER.test(l.trim()));
  if (start < 0) {
    const base = existing === '' || existing.endsWith('\n') ? existing : `${existing}\n`;
    return `${base}${base === '' ? '' : '\n'}${table}`;
  }
  if (!force) throw new Error(`[mcp_servers.${SERVER}] already exists; use --force to replace it`);
  let end = lines.findIndex((l, i) => {
    if (i <= start) return false;
    const m = ANY_HEADER.exec(l.trim());
    return m !== null && !isOwnTable(m[1] ?? '');
  });
  if (end < 0) end = lines.length;
  const before = lines.slice(0, start).join('\n');
  const after = lines.slice(end).join('\n');
  return `${before}${before === '' ? '' : '\n'}${table}${after === '' ? '' : `\n${after}`}`;
}

function mergeJson(
  file: string,
  text: string | undefined,
  key: string,
  entry: object,
  force: boolean,
): string {
  let doc: Record<string, unknown> = {};
  if (text !== undefined && text.trim() !== '') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      throw new Error(`Invalid JSON in ${file}: ${e instanceof Error ? e.message : String(e)}`, {
        cause: e,
      });
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
      throw new Error(`Invalid JSON in ${file}: top level must be an object`);
    doc = parsed as Record<string, unknown>;
  }
  const cur = doc[key];
  if (cur !== undefined && (typeof cur !== 'object' || cur === null || Array.isArray(cur)))
    throw new Error(`Invalid JSON in ${file}: "${key}" must be an object`);
  const servers = (cur ?? {}) as Record<string, unknown>;
  if (Object.hasOwn(servers, SERVER) && !force)
    throw new Error(`"${SERVER}" already exists in ${file}; use --force to replace it`);
  servers[SERVER] = entry;
  doc[key] = servers;
  return `${JSON.stringify(doc, null, 2)}\n`;
}

export function registerMcp(program: Command): void {
  const mcp = program.command('mcp').description('MCP server helpers');
  mcp
    .command('config')
    .description('Print or write the MCP client config for @vn-skills/mcp')
    .option('--client <name>', [...CLIENTS.keys()].join(' | '))
    .option('--write [file]', 'write to a file (cursor and vscode default to their project file)')
    .option('--force', 'replace an existing vn-skills entry')
    .option('--toolsets <list>', 'pass --toolsets to the server')
    .option('--tools <list>', 'pass --tools to the server')
    .option('--no-pin', 'do not pin the package version')
    .option('--list', 'list supported clients and formats')
    .action((o: Opts, cmd: Command) => {
      const fail = (code: string, message: string, hint?: string): never =>
        failExit(cmd, { code, message, ...(hint ? { hint } : {}) });
      if (o.list) {
        for (const [name, c] of CLIENTS) process.stdout.write(`${name.padEnd(16)}${c.format}\n`);
        return;
      }
      const valid = [...CLIENTS.keys()].join(', ');
      if (o.client === undefined)
        return fail('MISSING_CLIENT', 'Missing --client', `Valid: ${valid}`);
      const info = CLIENTS.get(o.client);
      if (!info)
        return fail('UNKNOWN_CLIENT', `Unknown client "${o.client}"`, `Valid clients: ${valid}`);
      const args = serverArgs(o);
      const { key, entry } = jsonEntry(o.client, args);
      const snippet =
        o.client === 'claude-code'
          ? `claude mcp add ${SERVER} -- npx ${args.join(' ')}\n`
          : o.client === 'codex'
            ? tomlTable(args)
            : `${JSON.stringify({ [key]: { [SERVER]: entry } }, null, 2)}\n`;

      if (o.write === undefined || o.write === false) {
        process.stdout.write(snippet);
        return;
      }
      if (o.client === 'claude-code')
        return fail('WRITE_UNSUPPORTED', 'claude-code has no config file; run the printed command');
      const target = typeof o.write === 'string' ? o.write : info.defaultFile;
      if (!target)
        return fail(
          'FILE_REQUIRED',
          `--write needs an explicit file for ${o.client}`,
          'See the client docs linked in the README for its config location.',
        );
      const file = resolve(target);
      try {
        const text = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
        const out =
          o.client === 'codex'
            ? mergeToml(text ?? '', tomlTable(args), o.force === true)
            : mergeJson(target, text, key, entry, o.force === true);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, out);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return fail(message.startsWith('Invalid JSON') ? 'INVALID_JSON' : 'WRITE_FAILED', message);
      }
      process.stderr.write(`Wrote ${target}\n`);
    });
}

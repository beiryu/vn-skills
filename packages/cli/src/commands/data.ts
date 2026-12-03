import { Command } from 'commander';
import { dataInfo } from '@vn-skills/core';
import { kv, printJson, wantsJson } from '../output.js';

export function registerData(program: Command): void {
  const cmd = program.command('data').description('Information about the bundled datasets');

  cmd
    .command('info')
    .description('Versions and counts of the bundled address, bank and holiday data')
    .action((_o, c: Command) => {
      const r = dataInfo();
      if (wantsJson(c)) return printJson(r);
      const rows: Array<[string, unknown]> = [
        ['package', r.package],
        ['address version', r.address.version],
        ['address decree', r.address.decree],
        ['address generated', r.address.generatedAt],
        ['address provinces', r.address.provinces],
        ['address wards', r.address.wards],
        ['legacy provinces', r.legacy.provinces],
        ['legacy districts', r.legacy.districts],
        ['legacy wards', r.legacy.wards],
        ...Object.entries(r.mapping).map(([k, v]): [string, unknown] => [`mapping ${k}`, v]),
        ['banks', r.banks.count],
        ['banks registered', r.banks.registered],
        ['holidays announced', `${r.holidays.firstAnnouncedYear}-${r.holidays.lastAnnouncedYear}`],
        ['holidays supported', r.holidays.supportedYears.join('-')],
        ['sources', r.sourcesFile],
      ];
      process.stdout.write(kv(rows) + '\n');
    });
}

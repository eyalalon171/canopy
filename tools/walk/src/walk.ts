/**
 * `pnpm walk <command>` (sprint 4.5): the tools of a watched walk (`/canopy:sprint-close` step 5;
 * `docs/workflow.md` → *sprint-close*).
 *
 *   pnpm walk launch <data folder> [app] [--port <n>]   the check Canopy, shown, and a read server on 127.0.0.1
 *   pnpm walk watch <data folder> [--steps <file>] …     one line per event the walk leaves behind
 *   pnpm walk page <steps.json> <out folder>             the walk page's files, ready to publish
 *   pnpm walk notify <text>                              a Mac notification, for a walk's failure
 */
import { main as launch } from './launch.ts';
import { notifyMain, pageMain } from './page.ts';
import { watchMain } from './watch.ts';

const USAGE = 'usage: pnpm walk launch|watch|page|notify … (pnpm walk <command> --help)';

export async function main(argv: readonly string[]): Promise<number> {
  const [command, ...rest] = argv;
  switch (command) {
    case 'launch':
      return launch(rest);
    case 'watch':
      return watchMain(rest);
    case 'page':
      return pageMain(rest);
    case 'notify':
      return notifyMain(rest);
    default:
      console.error(USAGE);
      return command === undefined || command === '--help' || command === '-h' ? 0 : 2;
  }
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));

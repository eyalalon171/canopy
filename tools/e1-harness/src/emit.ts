/**
 * The command-hook transport: Claude Code runs this script with the hook payload on stdin; it forwards the payload,
 * as one JSON line, to the Unix socket named by CANOPY_HOOK_SOCKET.
 *
 * Optional arguments, used by `pnpm e1 checks` (sprint 2.7): `emit.ts <tag>` adds `e1_tag` to the payload, so events
 * from scenarios running at once can be told apart; `emit.ts <tag> status` forwards a status line's JSON instead,
 * wrapped as `{"e1_status": …}` so it can't be taken for a hook.
 *
 * It must never print to stdout (Claude Code reads a hook's stdout as a decision, and a status line's as its text)
 * and always exits 0, so a missing listener can't disturb the session.
 */
import { connect } from 'node:net';

const socketPath = process.env['CANOPY_HOOK_SOCKET'];
const tag = process.argv[2];
const mode = process.argv[3];

/** The line to forward, or undefined to forward nothing. */
function lineFor(body: string): string | undefined {
  if (tag === undefined) return body.replaceAll('\n', ' ');
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined;
  const wrapped =
    mode === 'status' ? { e1_tag: tag, e1_status: parsed } : { ...parsed, e1_tag: tag };
  return JSON.stringify(wrapped);
}

const chunks: Buffer[] = [];
process.stdin.on('data', (chunk: Buffer) => chunks.push(chunk));
process.stdin.on('end', () => {
  if (socketPath === undefined || socketPath === '') return;
  const body = Buffer.concat(chunks).toString('utf8').trim();
  if (body === '') return;
  const line = lineFor(body);
  if (line === undefined) return;
  const socket = connect(socketPath, () => {
    socket.end(`${line}\n`);
  });
  socket.on('error', () => {
    process.exitCode = 0;
  });
});

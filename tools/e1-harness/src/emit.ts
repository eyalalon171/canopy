/**
 * The command-hook transport: Claude Code runs this script with the hook payload on stdin; it forwards the payload,
 * as one JSON line, to the Unix socket named by CANOPY_HOOK_SOCKET.
 *
 * It must never print to stdout (Claude Code reads a hook's stdout as a decision) and always exits 0, so a missing
 * listener can't disturb the session.
 */
import { connect } from 'node:net';

const socketPath = process.env['CANOPY_HOOK_SOCKET'];

const chunks: Buffer[] = [];
process.stdin.on('data', (chunk: Buffer) => chunks.push(chunk));
process.stdin.on('end', () => {
  if (socketPath === undefined || socketPath === '') return;
  const body = Buffer.concat(chunks).toString('utf8').trim();
  if (body === '') return;
  const socket = connect(socketPath, () => {
    socket.end(`${body.replaceAll('\n', ' ')}\n`);
  });
  socket.on('error', () => {
    process.exitCode = 0;
  });
});

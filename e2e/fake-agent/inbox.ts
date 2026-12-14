/**
 * The fake `claude`'s inbox (sprint 5.6): listens on `CLAUDE_CODE_MESSAGING_SOCKET`, as Claude Code does, and turns
 * each line posted to it into the turn a message starts in an idle session.
 *
 * Measured on 2.1.340 (sprint 5.6 Log, P1, and `pnpm e1 checks`' `inbox-post`): a post is one line of JSON, the
 * socket closed after it and nothing replied; an idle session shows `› Message from @<from-name>: <start of the
 * text>`, then fires `UserPromptSubmit` with the post's content as its prompt 82 ms after the post, and `Stop` when
 * the reply ends (3.9 s later on Haiku; 0.3 s here). The registry goes `busy` before the prompt's hook, as for a typed
 * prompt (T5-11), and `idle` again before `Stop`, as `bgdone` replays. A busy session and a waiting prompt hold the
 * message in Claude Code itself; Canopy keeps no hold of its own, so this fake doesn't replay those.
 *
 * Its hooks carry the turn's fields as a typed prompt's do (sprint 5.19, `pnpm e1 checks`' `turn-fields`): each one
 * from the `UserPromptSubmit` on carries that prompt's `prompt_id`, and `Stop` the reply as `last_assistant_message`,
 * here `Done with the message: <its first line>`. A message whose text is `hold <path>` keeps its turn working until
 * that file exists (T7-13): a spec's way to act while a message's turn runs, as a real one's 3.9 s allow.
 *
 * Usage: node inbox.ts <socket> <session id> <claude's pid> <registry folder> <hook command>
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname } from 'node:path';

const [socketPath, session, pid, registry, hookCommand] = process.argv.slice(2) as [
  string,
  string,
  string,
  string,
  string,
];

function status(value: string): void {
  mkdirSync(registry, { recursive: true });
  const file = `${registry}/${pid}.json`;
  writeFileSync(
    `${file}.inbox.tmp`,
    JSON.stringify({ pid: Number(pid), sessionId: session, status: value }),
  );
  renameSync(`${file}.inbox.tmp`, file);
}

function hook(event: string, extra: Record<string, unknown> = {}): Promise<void> {
  return new Promise((resolve) => {
    const child = spawn('sh', ['-c', hookCommand], { stdio: ['pipe', 'ignore', 'ignore'] });
    child.on('close', () => {
      resolve();
    });
    child.stdin.end(JSON.stringify({ session_id: session, hook_event_name: event, ...extra }));
  });
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** The message's own text, inside Claude Code's wrapper, as the screen previews it. */
function preview(content: string): string {
  const inner = /^<cross-session-message[^>]*>\n?([\s\S]*?)<\/cross-session-message>/.exec(content);
  return (inner?.[1] ?? content).trim().split('\n')[0] ?? '';
}

let turns = Promise.resolve();
let prompts = 0;

/** `hold <path>`: the turn stays working until the spec writes that file (T7-13). */
async function held(text: string): Promise<void> {
  const path = /^hold (\/\S+)$/.exec(text)?.[1];
  if (path === undefined) return;
  while (!existsSync(path)) await sleep(50);
}

async function turn(line: string): Promise<void> {
  let post: { from?: string; message?: { content?: string } };
  try {
    post = JSON.parse(line) as typeof post;
  } catch {
    return;
  }
  const content = post.message?.content;
  if (typeof content !== 'string') return;
  const fromName = /from-name="([^"]*)"/.exec(content)?.[1] ?? post.from ?? 'unknown';
  process.stdout.write(`\r\n› Message from @${fromName}: ${preview(content)}\r\n`);
  // Not Claude Code's screen: the address the content's last line gives for an answer, which the real one reads in the
  // prompt and this one can't, shown so a test can answer by it (sprint 5.10).
  const replyTo = /To answer, use Canopy's message tool with to "([^"]*)"/.exec(content)?.[1];
  if (replyTo !== undefined) process.stdout.write(`  reply-to: ${replyTo}\r\n`);
  await sleep(80);
  status('busy');
  prompts += 1;
  const promptId = `fake-message-${pid}-${String(prompts)}`;
  await hook('UserPromptSubmit', { prompt: content, prompt_id: promptId });
  await sleep(300);
  await held(preview(content));
  status('idle');
  await hook('Stop', {
    prompt_id: promptId,
    last_assistant_message: `Done with the message: ${preview(content)}`,
  });
  process.stdout.write('> ');
}

mkdirSync(dirname(socketPath), { recursive: true });
rmSync(socketPath, { force: true });
const server = createServer((socket) => {
  let buffer = '';
  socket.setEncoding('utf8');
  socket.on('data', (chunk: string) => {
    buffer += chunk;
  });
  socket.on('end', () => {
    for (const line of buffer.split('\n')) {
      if (line.trim() !== '') turns = turns.then(() => turn(line));
    }
  });
});
server.listen(socketPath);

// Gone with the fake: its shell ends it, and this checks in case the shell was killed first.
const parent = Number(pid);
const watch = setInterval(() => {
  try {
    process.kill(parent, 0);
  } catch {
    clearInterval(watch);
    server.close();
    rmSync(socketPath, { force: true });
    process.exit(0);
  }
}, 500);
process.on('SIGTERM', () => {
  rmSync(socketPath, { force: true });
  process.exit(0);
});

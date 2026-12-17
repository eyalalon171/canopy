/**
 * The fake `claude`'s MCP client (sprint 5.4): starts the server the `--mcp-config` it was given names, as Claude
 * Code does, and calls one tool. Measured on 2.1.340 (sprint 5.4 Log, P1): Claude Code starts each stdio server at
 * launch with the session's environment and keeps it for the session; this starts it for each call instead, which
 * Canopy's server answers the same way (`initialize`, `notifications/initialized`, then `tools/call`).
 *
 * Prints what a test reads, one line each: `api: you repo=… branch=… light=… name=… item=… id=… label="…"` per session,
 * `api: plan repo=… sprints=…` for a plan, `api: repo …` per repo, `api: message to=… status=…` for a message (sprint
 * 5.6), `api: gate branch=… state=…` for a gate and `api: batch <branch>=<state> …` for a batch (sprint 5.7),
 * `api: waiting for …` for an action tool's ask (sprint 5.11), `api: merge cars=…` for a full-auto lead's merge (sprint
 * 7.4), `api: train state=… commit=… cars=…` for a train
 * (sprint 5.18), or `api error: …`. A session line ends with ` lead`, and a batch's with `lead=<name>`, for the
 * repo's lead (T5-100).
 *
 * Usage: node mcp-call.ts <config JSON> <tool> [arguments JSON]
 */
import { spawn } from 'node:child_process';

interface Server {
  readonly command: string;
  readonly args?: readonly string[];
}

interface Response {
  readonly id?: number;
  readonly error?: { readonly message: string };
  readonly result?: {
    readonly content: readonly { readonly text: string }[];
    readonly isError?: boolean;
  };
}

interface Session {
  readonly you?: true;
  readonly repo: string;
  readonly branch?: string;
  readonly light: string;
  readonly name?: string;
  readonly item?: { readonly id: string; readonly key?: string };
  /** Canopy's id for it, the receiver a message to a session with no name or label takes (sprint 5.6). */
  readonly id?: string;
  /** Its label as the sidebar shows it, *Session N* before its first prompt (sprint 5.10). */
  readonly label?: string;
  /** The repo's lead (T5-100). */
  readonly lead?: true;
}

const [config = '{}', tool = '', args = '{}'] = process.argv.slice(2);
const servers = (JSON.parse(config) as { mcpServers: Record<string, Server> }).mcpServers;
const server = servers['canopy'] ?? Object.values(servers)[0];
if (server === undefined) {
  console.log('api error: no server in --mcp-config');
  process.exit(1);
}
const child = spawn(server.command, [...(server.args ?? [])], {
  env: process.env,
  stdio: ['pipe', 'pipe', 'inherit'],
});
const send = (message: unknown): void => {
  child.stdin.write(`${JSON.stringify(message)}\n`);
};
const finish = (code: number): never => {
  child.kill();
  process.exit(code);
};
setTimeout(() => {
  console.log('api error: no answer');
  finish(1);
}, 5000);

/** An item as the sessions tool gives it: a keyed plan's by its keyed id (sprint 5.13). */
function itemOf(item: Session['item']): string {
  if (item === undefined) return '-';
  return item.key === undefined ? item.id : `${item.key}-${item.id}`;
}

function show(message: Response): void {
  if (message.error !== undefined) {
    console.log(`api error: ${message.error.message}`);
    return;
  }
  const text = message.result?.content[0]?.text ?? '';
  if (message.result?.isError === true) {
    console.log(`api error: ${text}`);
    return;
  }
  const value = JSON.parse(text) as {
    sessions?: Session[];
    repos?: { name: string; plan: { source: string }; morePlans?: { key: string }[] }[];
    kind?: string;
    repo?: string;
    // Sprint 5.13: a plan's file and key.
    path?: string;
    key?: string;
    sprints?: unknown[];
    base?: string;
    // Sprint 5.6: the `message` tool's answer.
    to?: string;
    status?: string;
    // Sprint 5.7: the `gate` and `batch` tools' answers.
    kept?: unknown;
    branch?: string;
    state?: string;
    branches?: { branch: string; state: string }[];
    // T5-100: the repo's lead, named with no branch too.
    lead?: { name?: string; id: string };
    // Sprint 5.11: an action tool's answer, its ask waiting in the window.
    waiting?: string;
    // Sprint 5.18: the `train` tool's answer.
    cars?: string[];
    commit?: string;
    // Sprint 7.4 (P7): the `merge` tool's answer.
    merging?: string[];
  };
  if (value.sessions !== undefined) {
    for (const s of value.sessions) {
      console.log(
        `api: ${s.you === true ? 'you' : 'other'} repo=${s.repo} branch=${s.branch ?? '-'} ` +
          `light=${s.light} name=${s.name ?? '-'} item=${itemOf(s.item)} id=${s.id ?? '-'} ` +
          `label=${JSON.stringify(s.label ?? '-')}${s.lead === true ? ' lead' : ''}`,
      );
    }
  } else if (value.waiting !== undefined) {
    console.log(`api: waiting for ${value.waiting}`);
  } else if (value.merging !== undefined) {
    console.log(`api: merge cars=${value.merging.join(',')}`); // sprint 7.4, P7
  } else if (value.kept !== undefined) {
    console.log(`api: gate branch=${value.branch ?? ''} state=${value.state ?? '-'}`);
  } else if (value.status !== undefined && value.to !== undefined) {
    console.log(`api: message to=${value.to} status=${value.status}`);
  } else if (value.repos !== undefined) {
    for (const r of value.repos) {
      const more =
        r.morePlans === undefined ? '' : ` more=${r.morePlans.map((p) => p.key).join(',')}`;
      console.log(`api: repo ${r.name} plan=${r.plan.source}${more}`);
    }
  } else if (value.kind === 'plan') {
    console.log(
      `api: plan repo=${value.repo ?? ''} sprints=${String(value.sprints?.length ?? 0)} base=${value.base ?? ''}` +
        (value.key === undefined ? '' : ` path=${value.path ?? ''} key=${value.key}`),
    );
  } else if (value.cars !== undefined) {
    console.log(
      `api: train state=${value.state ?? '-'} commit=${(value.commit ?? '-').slice(0, 7)} cars=${value.cars.join(',')}`,
    );
  } else if (value.branches !== undefined) {
    // After the plan's check: a plan has branches too.
    const lead = value.lead === undefined ? [] : [`lead=${value.lead.name ?? value.lead.id}`];
    console.log(
      `api: batch ${[...value.branches.map((b) => `${b.branch}=${b.state}`), ...lead].join(' ')}`,
    );
  } else {
    console.log(`api: ${text}`);
  }
}

let buffer = '';
child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk: string) => {
  buffer += chunk;
  let newline: number;
  while ((newline = buffer.indexOf('\n')) >= 0) {
    const message = JSON.parse(buffer.slice(0, newline)) as Response;
    buffer = buffer.slice(newline + 1);
    if (message.id === 1) {
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: tool, arguments: JSON.parse(args) as unknown },
      });
    } else if (message.id === 2) {
      show(message);
      finish(0);
    }
  }
});

send({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'fake-claude', version: '0' },
  },
});

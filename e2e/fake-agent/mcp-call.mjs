/**
 * The fake `claude`'s MCP client (sprint 5.4): starts the server the `--mcp-config` it was given names, as Claude
 * Code does, and calls one tool. Measured on 2.1.340 (sprint 5.4 Log, P1): Claude Code starts each stdio server at
 * launch with the session's environment and keeps it for the session; this starts it for each call instead, which
 * Canopy's server answers the same way (`initialize`, `notifications/initialized`, then `tools/call`).
 *
 * Prints what a test reads, one line each: `api: you repo=… branch=… light=… name=… item=…` per session,
 * `api: plan repo=… sprints=…` for a plan, `api: repo …` per repo, or `api error: …`.
 *
 * Usage: node mcp-call.mjs <config JSON> <tool> [arguments JSON]
 */
import { spawn } from 'node:child_process';

const [config, tool, args = '{}'] = process.argv.slice(2);
const servers = JSON.parse(config).mcpServers;
const server = servers.canopy ?? Object.values(servers)[0];
const child = spawn(server.command, server.args ?? [], {
  env: process.env,
  stdio: ['pipe', 'pipe', 'inherit'],
});
const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);

let buffer = '';
const finish = (code) => {
  child.kill();
  process.exit(code);
};
setTimeout(() => {
  console.log('api error: no answer');
  finish(1);
}, 5000);

child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk) => {
  buffer += chunk;
  let newline;
  while ((newline = buffer.indexOf('\n')) >= 0) {
    const message = JSON.parse(buffer.slice(0, newline));
    buffer = buffer.slice(newline + 1);
    if (message.id === 1) {
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: tool, arguments: JSON.parse(args) },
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

function show(message) {
  if (message.error !== undefined) return console.log(`api error: ${message.error.message}`);
  const text = message.result.content[0].text;
  if (message.result.isError === true) return console.log(`api error: ${text}`);
  const value = JSON.parse(text);
  if (value.sessions !== undefined) {
    for (const s of value.sessions) {
      console.log(
        `api: ${s.you ? 'you' : 'other'} repo=${s.repo} branch=${s.branch ?? '-'} light=${s.light} ` +
          `name=${s.name ?? '-'} item=${s.item?.id ?? '-'}`,
      );
    }
  } else if (value.repos !== undefined) {
    for (const r of value.repos) console.log(`api: repo ${r.name} plan=${r.plan.source}`);
  } else if (value.kind === 'plan') {
    console.log(`api: plan repo=${value.repo} sprints=${value.sprints.length} base=${value.base}`);
  } else {
    console.log(`api: ${JSON.stringify(value)}`);
  }
}

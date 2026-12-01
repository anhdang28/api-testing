// Executes this collection against MiniShop's in-memory handler without HTTP.
// It is a focused contract check, not a replacement for Postman or Newman.
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';
import { handleRequest } from '../02-playwright/example-repo/demo-server.mjs';

const collection = JSON.parse(readFileSync(new URL('./MiniShop.postman_collection.json', import.meta.url)));
const environment = JSON.parse(readFileSync(new URL('./example.postman_environment.json', import.meta.url)));
const values = new Map(environment.values.map(({ key, value }) => [key, String(value)]));
let assertions = 0;
let checks = 0;
const requiredCaseIds = new Set([
  'AUTH-01', 'CAT-01', 'INV-01', 'CART-01', 'CART-02', 'CART-03',
  'ORD-01', 'ORD-02', 'ORD-03', 'INV-01B', 'AUTH-02', 'ORD-AUDIT-01',
  'ORD-04', 'INV-02', 'CAT-PAGE-01', 'CAT-AUTH-01', 'CAT-AUTH-02'
]);
const seenCaseIds = new Set();

function interpolate(value) {
  return value.replace(/{{([^{}]+)}}/g, (_, key) => {
    if (!values.has(key)) throw new Error(`Missing environment variable ${key}`);
    return values.get(key);
  });
}

function expect(actual) {
  let negated = false;
  const chain = {
    get to() { return this; },
    get be() { return this; },
    get and() { return this; },
    get at() { return this; },
    get not() { negated = !negated; return this; },
    get empty() {
      checks++;
      const empty = actual == null || actual.length === 0 || Object.keys(actual).length === 0;
      if (negated ? empty : !empty) throw new Error(`Expected ${JSON.stringify(actual)} ${negated ? 'not ' : ''}to be empty`);
      negated = false;
      return this;
    },
    eql(expected) {
      checks++;
      if (!Object.is(actual, expected)) throw new Error(`Expected ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}`);
      return this;
    },
    a(type) {
      checks++;
      const actualType = Array.isArray(actual) ? 'array' : typeof actual;
      if (actualType !== type) throw new Error(`Expected ${actualType} to be ${type}`);
      return this;
    },
    an(type) { return this.a(type); },
    least(n) { checks++; if (!(actual >= n)) throw new Error(`Expected ${actual} >= ${n}`); return this; },
    most(n) { checks++; if (!(actual <= n)) throw new Error(`Expected ${actual} <= ${n}`); return this; }
  };
  return chain;
}

async function call(request) {
  const raw = request.body ? interpolate(request.body.raw) : '';
  const req = Readable.from(raw ? [raw] : []);
  req.method = request.method;
  req.url = new URL(interpolate(request.url)).pathname + new URL(interpolate(request.url)).search;
  req.headers = Object.fromEntries(request.header.map(({ key, value }) => [key.toLowerCase(), interpolate(value)]));
  const res = {
    code: 0,
    writeHead(status) { this.code = status; },
    end(body) { this.body = JSON.parse(body); }
  };
  await handleRequest(req, res);
  return res;
}

function runScript(event, response, name) {
  const pm = {
    environment: {
      get: key => values.get(key),
      set: (key, value) => values.set(key, String(value)),
      unset: key => values.delete(key)
    },
    variables: { replaceIn: input => input === '{{$guid}}' ? randomUUID() : interpolate(input) },
    response: response && { code: response.code, json: () => response.body },
    expect,
    test(label, fn) {
      try { fn(); assertions++; }
      catch (e) { throw new Error(`${name} / ${label}: ${e.message}`); }
    }
  };
  vm.runInNewContext(event.script.exec.join('\n'), { pm, Number }, { filename: name, timeout: 1000 });
}

let requests = 0;
for (const folder of collection.item) {
  for (const item of folder.item) {
    const caseId = item.name.split(' ')[0];
    if (!requiredCaseIds.has(caseId) || seenCaseIds.has(caseId)) throw new Error(`Unexpected or duplicate case ID: ${caseId}`);
    seenCaseIds.add(caseId);
    for (const event of item.event.filter(e => e.listen === 'prerequest')) runScript(event, null, item.name);
    const response = await call(item.request);
    const before = assertions;
    const beforeChecks = checks;
    for (const event of item.event.filter(e => e.listen === 'test')) runScript(event, response, item.name);
    if (assertions === before) throw new Error(`No assertion executed: ${item.name}`);
    if (checks === beforeChecks) throw new Error(`No matcher executed: ${item.name}`);
    requests++;
    process.stdout.write(`PASS ${item.name} (${response.code})\n`);
  }
}
if (seenCaseIds.size !== requiredCaseIds.size) {
  throw new Error(`Missing required case IDs: ${[...requiredCaseIds].filter(id => !seenCaseIds.has(id)).join(', ')}`);
}
process.stdout.write(`Collection fixture: ${requests} requests, ${assertions} test blocks, ${checks} matcher checks passed (no HTTP/Newman).\n`);

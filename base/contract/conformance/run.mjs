#!/usr/bin/env node
// Conformance runner: replays the cases in cases/*.json (next to this file) against a real engine started with
// --test-mode (its own temporary folder, no windows) and writes one line per step with pass/FAIL and the reason.
//
//   node run.mjs --engine <path/villapps-engine> [--allow-missing a,b,...] [--cases <folder>] [--only <id-prefix>] [--verbose]
//   node run.mjs --dry-run [--capabilities a,b,...] [--cases <folder>] [--only <id-prefix>]
//
// A case with `requires` is skipped (and reported as skipped, never as passed) when the engine's GET /v1 does not
// announce all of those capabilities; the summary names every skipped case and what it lacks. A skip is accepted only
// when it was declared: --allow-missing names the capabilities the caller knows this engine does not have (repeat it
// or separate them with commas). A case skipped for a capability that was not declared makes the run fail, so an
// engine that stops announcing something never passes by running fewer cases. Against a delivered desktop engine:
// --allow-missing test-license,server-mode (the README names the cases that skips). A name given to --allow-missing
// that no case requires is taken for a typo: the runner stops (exit 2) and names it.
// --dry-run starts no engine: it reads and checks every case and says which would run and which would be skipped
// with the given capabilities (by default, only those of v1.0); there a skip is not a failure.
//
// Each engine gets a temporary folder under VILLAPPS_CONFORMANCE_TMP (default: the system's). Keep it short: the
// path of the control socket cannot pass 103 bytes on macOS.
//
// Exits 0 if at least one case ran, everything that ran passes and every skipped case was declared; 1 if something
// fails or a case was skipped without being declared; 2 if it could not run (usage or engine) or no case ran.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEngine, sleep, cleanupAll, requestNetwork } from './lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The capabilities of v1.0 (openapi.yaml, `capabilities`): what a case without `requires` assumes. */
export const V1_0_CAPABILITIES = [
  'records', 'batch', 'queries', 'read', 'changes', 'audit', 'panels', 'full-record', 'grants', 'pending', 'mcp-stdio',
  'test-sessions', 'background-windows',
];

function parseArgs(argv) {
  const a = {
    cases: path.join(here, 'cases'), engine: process.env.VILLAPPS_ENGINE_BIN, only: null,
    verbose: false, dryRun: false, capabilities: null, allowMissing: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--engine') a.engine = argv[++i];
    else if (k === '--cases') a.cases = path.resolve(argv[++i]);
    else if (k === '--only') a.only = argv[++i];
    else if (k === '--verbose') a.verbose = true;
    else if (k === '--dry-run') a.dryRun = true;
    else if (k === '--allow-missing') a.allowMissing.push(...(argv[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean));
    else if (k === '--capabilities') a.capabilities = (argv[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    else { console.error(`unknown option: ${k}`); process.exit(2); }
  }
  if (a.dryRun) return a;
  if (!a.engine) { console.error('missing --engine <path to the villapps-engine binary>'); process.exit(2); }
  a.engine = path.resolve(a.engine);
  return a;
}

// ---- capabilities and saved values ---------------------------------------------------------------------------

/** The capabilities of `requires` that are not in `announced` (empty: the case can run). */
export function missingCapabilities(kase, announced) {
  const have = new Set(announced ?? []);
  return (kase.requires ?? []).filter((c) => !have.has(c));
}

/**
 * The names given to --allow-missing that no case requires: a typo, since declaring them could never excuse a skip.
 * A name some case requires is fine even when the engine does announce it.
 */
export function unknownCapabilities(allowed, cases) {
  const known = new Set(cases.flatMap((kase) => kase?.requires ?? []));
  return [...new Set(allowed ?? [])].filter((c) => !known.has(c));
}

const PLACEHOLDER = /\{\{([a-z][a-z0-9_]{0,30})\}\}/g;
const WHOLE_PLACEHOLDER = /^\{\{([a-z][a-z0-9_]{0,30})\}\}$/;

/** The {{name}} names a value uses (a string, or any string inside a JSON value). */
export function placeholdersIn(value, out = new Set()) {
  if (typeof value === 'string') for (const m of value.matchAll(PLACEHOLDER)) out.add(m[1]);
  else if (Array.isArray(value)) value.forEach((v) => placeholdersIn(v, out));
  else if (value !== null && typeof value === 'object') Object.values(value).forEach((v) => placeholdersIn(v, out));
  return out;
}

function lookup(saved, name) {
  if (!saved.has(name)) throw new Error(`{{${name}}} was not saved by an earlier step (then.save)`);
  return saved.get(name);
}

/** Replaces {{name}} inside a string (the saved value as text: without quotes if it already is a string). */
export function substituteText(text, saved) {
  return text.replace(PLACEHOLDER, (_, name) => {
    const v = lookup(saved, name);
    return typeof v === 'string' ? v : JSON.stringify(v);
  });
}

/** Replaces in a JSON body: a string that is only {{name}} takes the value with its JSON type. */
export function substituteBody(value, saved) {
  if (typeof value === 'string') {
    const whole = value.match(WHOLE_PLACEHOLDER);
    return whole ? lookup(saved, whole[1]) : substituteText(value, saved);
  }
  if (Array.isArray(value)) return value.map((v) => substituteBody(v, saved));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, substituteBody(v, saved)]));
  }
  return value;
}

/** Saves the `then.save` values of an answer; a pointer that does not resolve fails the step. */
export function saveValues(save, res, saved) {
  const fails = [];
  for (const [name, pointer] of Object.entries(save ?? {})) {
    const r = resolvePointer(res.json, pointer);
    if (!r.found) fails.push(`could not save ${name}: ${pointer || '(body)'} does not exist`);
    else saved.set(name, r.value);
  }
  return fails;
}

/**
 * Checks a case without an engine: what the runner needs in order to run it. Returns the list of problems (empty
 * if the case can run). It does not replace validating the case against case.schema.json.
 */
export function lintCase(kase, file) {
  const p = [];
  if (!kase || typeof kase !== 'object') return ['not an object'];
  if (typeof kase.id !== 'string' || `${kase.id}.json` !== file) p.push(`the id ${JSON.stringify(kase.id)} does not match the file name`);
  if (!Array.isArray(kase.given?.apps) || kase.given.apps.length === 0) p.push('given.apps is empty');
  const appIds = new Set();
  const instances = new Map();
  const requires = kase.requires ?? [];
  for (const [i, app] of (kase.given?.apps ?? []).entries()) {
    const system = app.files?.find((f) => f.path === 'app/app.json')?.json?.id;
    if (!system) p.push(`given.apps[${i}] has no app/app.json`);
    else appIds.add(app.instance?.id ?? system);
    if (app.instance) {
      instances.set(app.instance.id, app);
      if (!requires.includes('systems')) p.push(`given.apps[${i}].instance needs requires systems`);
      for (const k of ['dev_origin', 'approved', 'records']) if (k in app) p.push(`given.apps[${i}]: ${k} does not go with instance`);
      if (app.own_files && !requires.includes('own-layer')) p.push(`given.apps[${i}].own_files needs requires own-layer`);
    } else if (app.own_files) p.push(`given.apps[${i}].own_files only with instance`);
    if (app.people?.length && !kase.given.account) p.push(`given.apps[${i}].people needs given.account`);
    const groups = new Set((app.groups ?? []).map((g) => g.id));
    for (const g of app.groups ?? []) {
      for (const gr of g.grants ?? []) if (gr.group !== g.id) p.push(`given.apps[${i}].groups ${g.id}: a grant is of the group ${gr.group}`);
    }
    for (const person of app.people ?? []) {
      if (person.group !== 'admins' && !groups.has(person.group)) p.push(`given.apps[${i}].people ${person.account}: the group ${person.group} is not in given`);
    }
  }
  if (!Array.isArray(kase.steps) || kase.steps.length === 0) p.push('no steps');
  const saved = new Set();
  for (const [i, step] of (kase.steps ?? []).entries()) {
    if (step.change) {
      if (!appIds.has(step.change.app)) p.push(`step ${i + 1}: changes the app ${step.change.app}, which is not in given`);
      const own = step.change.path?.startsWith('own/');
      if (own !== instances.has(step.change.app) && appIds.has(step.change.app)) p.push(`step ${i + 1}: in an instance it only changes own/, and only there`);
      else if (own && !instances.get(step.change.app).own_files) p.push(`step ${i + 1}: the instance has no own_files`);
      continue;
    }
    if (step.license || step.clock) {
      if (!requires.includes('test-license')) p.push(`step ${i + 1}: license and clock need requires test-license`);
      if (step.license && !instances.has(step.license.app)) p.push(`step ${i + 1}: license is of ${step.license.app}, which is not an instance of given`);
      if (step.license?.sign?.some((k) => !TEST_LICENSE_KEYS[k])) p.push(`step ${i + 1}: unknown test key`);
      for (const name of Object.keys(step.then?.save ?? {})) saved.add(name);
      continue;
    }
    const w = step.when, t = step.then;
    if (!w || !t) { p.push(`step ${i + 1}: no when or then`); continue; }
    if (!['person-trusted', 'person', 'ai', 'test', 'network'].includes(w.audience)) p.push(`step ${i + 1}: audience ${w.audience}`);
    if (w.as && !['person', 'person-trusted'].includes(w.audience)) p.push(`step ${i + 1}: when.as only with person or person-trusted`);
    if (w.as && !kase.given.account) p.push(`step ${i + 1}: when.as needs given.account`);
    if (w.as_admin && !['person-trusted', 'ai'].includes(w.audience)) p.push(`step ${i + 1}: when.as_admin only with person-trusted or ai`);
    if (w.as_admin && w.as) p.push(`step ${i + 1}: when.as_admin and when.as do not go together`);
    if (w.as_admin && !(kase.requires ?? []).includes('test-admin')) p.push(`step ${i + 1}: when.as_admin needs requires test-admin`);
    if (w.session_app && !appIds.has(w.session_app)) p.push(`step ${i + 1}: session_app ${w.session_app} is not in given`);
    for (const name of placeholdersIn([w.path, Object.values(w.headers ?? {}), w.body])) {
      if (!saved.has(name)) p.push(`step ${i + 1}: {{${name}}} was not saved before`);
    }
    for (const name of Object.keys(t.save ?? {})) saved.add(name);
  }
  return p;
}

// ---- test licenses (the license and clock steps) --------------------------------------------------------------

const LICENSE_VECTOR = JSON.parse(readFileSync(path.join(here, '..', 'fixtures', 'license', 'vector.json'), 'utf8'));
/** The contract's test keys: id → Ed25519 private key. Their seeds are public: they only sign in tests. */
export const TEST_LICENSE_KEYS = Object.fromEntries(['tl1', 'tl2'].map((id) => [id, crypto.createPrivateKey({
  // PKCS#8 of an Ed25519 key: a fixed header and the 32-byte seed.
  key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(LICENSE_VECTOR[id].seed, 'hex')]),
  format: 'der', type: 'pkcs8',
})]));

/** The envelope of some descriptor bytes, signed with those keys. */
export function signEnvelope(bytes, keys = ['tl1']) {
  return {
    license: bytes.toString('base64url'),
    signatures: keys.map((key) => ({ key, sig: crypto.sign(null, bytes, TEST_LICENSE_KEYS[key]).toString('base64') })),
  };
}

/** The whole descriptor of a step: what the case says, over what the runner knows of the instance and the engine. */
export function fillDescriptor(partial, { system, version, manifest, host, app, account }) {
  return {
    v: 1, system, version, manifest, business: 41, business_name: 'Test business', host, app, plan: 'full',
    included: 'all', allowed_when_expired: [], seats: 5, holders: account === undefined ? [] : [Number(account)],
    grace_days: 7, reason: 'paid', pay_url: 'https://example.com/pay',
    ...partial,
  };
}

/** The envelope a license step sends; with `tamper`, the bytes change after signing. */
export function envelopeOf(step, facts) {
  const descriptor = fillDescriptor(step.descriptor, facts);
  const envelope = signEnvelope(Buffer.from(JSON.stringify(descriptor)), step.sign);
  if (step.tamper) envelope.license = Buffer.from(JSON.stringify({ ...descriptor, seats: descriptor.seats + 1 })).toString('base64url');
  return envelope;
}

// ---- assertions ----------------------------------------------------------------------------------------------

/** JSON Pointer (RFC 6901): { found, value }. */
export function resolvePointer(doc, pointer) {
  if (pointer === '') return { found: doc !== undefined, value: doc };
  let cur = doc;
  for (const raw of pointer.slice(1).split('/')) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    if (Array.isArray(cur)) {
      if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= cur.length) return { found: false };
      cur = cur[Number(key)];
    } else if (cur !== null && typeof cur === 'object') {
      if (!Object.prototype.hasOwnProperty.call(cur, key)) return { found: false };
      cur = cur[key];
    } else return { found: false };
  }
  return { found: true, value: cur };
}

/** JSON equality (key order does not count). */
export function jsonEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => jsonEqual(x, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && jsonEqual(a[k], b[k]));
}

/** Returns the list of failures (empty if the answer meets `then`). */
export function checkThen(then, res) {
  const fails = [];
  const statuses = Array.isArray(then.status) ? then.status : [then.status];
  if (!statuses.includes(res.status)) fails.push(`status ${res.status}, expected ${statuses.join(' or ')}`);
  if (then.error_code !== undefined) {
    const code = res.json?.error?.code;
    if (code !== then.error_code) fails.push(`error.code ${JSON.stringify(code)}, expected ${then.error_code}`);
  }
  if (then.rule !== undefined) {
    const details = res.json?.error?.details;
    if (!Array.isArray(details) || !details.some((d) => d && d.rule === then.rule)) {
      fails.push(`no error.details carries the rule ${then.rule}`);
    }
  }
  for (const p of then.present ?? []) {
    if (p.text !== undefined) {
      if (!res.text.includes(p.text)) fails.push(`the body does not contain ${JSON.stringify(p.text)}`);
      continue;
    }
    const r = resolvePointer(res.json, p.pointer);
    if (!r.found) { fails.push(`${p.pointer || '(body)'} does not exist`); continue; }
    if ('equals' in p && !jsonEqual(r.value, p.equals)) fails.push(`${p.pointer} is ${short(r.value)}, expected ${short(p.equals)}`);
    if ('contains' in p) {
      if (!Array.isArray(r.value) || !r.value.some((x) => jsonEqual(x, p.contains))) fails.push(`${p.pointer} does not have the element ${short(p.contains)}`);
    }
  }
  for (const a of then.absent ?? []) {
    if (a.text !== undefined) {
      if (res.text.includes(a.text)) fails.push(`the body contains ${JSON.stringify(a.text)}`);
      continue;
    }
    const r = resolvePointer(res.json, a.pointer);
    if ('contains' in a) {
      if (r.found && Array.isArray(r.value) && r.value.some((x) => jsonEqual(x, a.contains))) fails.push(`${a.pointer} has the element ${short(a.contains)}`);
    } else if (r.found) fails.push(`${a.pointer} exists`);
  }
  return fails;
}
/**
 * Makes the call and judges it. With `within_seconds` (what the engine does by itself after answering), it repeats
 * the call every `everyMs` until the answer matches or the time passes; the last answer is the one judged.
 */
export async function judge(then, call, everyMs = 200) {
  let res = await call();
  let fails = checkThen(then, res);
  if (then.within_seconds !== undefined) {
    const end = Date.now() + then.within_seconds * 1000;
    while (fails.length && Date.now() < end) {
      await sleep(everyMs);
      res = await call();
      fails = checkThen(then, res);
    }
  }
  return { res, fails };
}
const short = (v) => { const s = JSON.stringify(v); return s.length > 80 ? s.slice(0, 77) + '...' : s; };

// ---- setup and steps -----------------------------------------------------------------------------------------

function writeAppFiles(dir, files) {
  for (const f of files) {
    const full = path.join(dir, f.path);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, f.json !== undefined ? JSON.stringify(f.json, null, 2) + '\n' : f.text);
  }
}

/** Initial load folder: one .jsonl per screen and manifest.json (the shape `POST /v1/apps/{app}/import` reads). */
function writeImportFolder(dir, records) {
  mkdirSync(dir, { recursive: true });
  const byScreen = new Map();
  for (const r of records) {
    const name = r.screen.includes('.') ? r.screen.slice(r.screen.indexOf('.') + 1) : r.screen;
    if (!byScreen.has(name)) byScreen.set(name, []);
    byScreen.get(name).push(r);
  }
  const screens = {};
  for (const [name, rs] of byScreen) {
    const body = rs.map((r) => JSON.stringify({ id: r.id, ...r.values })).join('\n') + '\n';
    writeFileSync(path.join(dir, `${name}.jsonl`), body);
    screens[name] = { registros: rs.length, sha256: crypto.createHash('sha256').update(body).digest('hex') };
  }
  writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ pantallas: screens }, null, 2) + '\n');
}

let nextPort = 5300 + Math.floor(Math.random() * 400);

const appIdOf = (app) => app.instance?.id ?? app.files.find((f) => f.path === 'app/app.json').json.id;

/** Replaces the grants of a group (PUT .../grants?group=) with the current revision. */
async function putGrants(engine, id, trusted, group, put) {
  const q = `/v1/apps/${id}/grants?group=${encodeURIComponent(group)}`;
  const cur = await engine.door(trusted, 'GET', q);
  if (cur.status !== 200) throw new Error(`reading the grants of ${group} in ${id}: ${cur.status} ${cur.text.slice(0, 300)}`);
  const revision = cur.headers.etag ?? cur.json?.revision;
  const pr = await engine.door(trusted, 'PUT', q, put, { 'if-match': String(revision) });
  if (pr.status !== 200) throw new Error(`granting to the group ${group} of ${id}: ${pr.status} ${pr.text.slice(0, 300)}`);
}

/** Writes in `dir` the photo of a system (its files, `dist/` and `manifest.json`) and returns what names it. */
export function writePhoto(dir, app) {
  const card = app.files.find((f) => f.path === 'app/app.json').json;
  writeAppFiles(dir, app.files);
  const photo = [...app.files.map((f) => f.path)];
  for (const [rel, text] of [['dist/index.html', '<!doctype html><title>test</title>\n'], ['base/manifest.json', '{"version":"0.1.0"}\n']]) {
    if (photo.includes(rel)) continue;
    writeAppFiles(dir, [{ path: rel, text }]);
    photo.push(rel);
  }
  const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
  const files = Object.fromEntries(photo.sort().map((rel) => [rel, sha(readFileSync(path.join(dir, rel)))]));
  const body = JSON.stringify({
    system: card.id, version: app.instance.version, template_version: '0.1.0', api_version: card.api_version, algorithm: 'sha256', files,
  }, null, 2) + '\n';
  writeFileSync(path.join(dir, 'manifest.json'), body);
  return { system: card.id, version: app.instance.version, manifest: sha(body) };
}

/** Installs the photo, creates the instance and gives it the AI's grants and its own folder, as the owner. */
async function setupInstance(engine, app, work, ctx) {
  const id = app.instance.id;
  const dir = path.join(work, `${id}__photo`);
  const photo = writePhoto(dir, app);
  const inst = await engine.control('POST', '/v1/admin/systems', { folder: dir });
  if (inst.status !== 201 && inst.status !== 200) throw new Error(`installing the photo of ${photo.system}: ${inst.status} ${inst.text.slice(0, 300)}`);
  const made = await engine.control('POST', `/v1/admin/systems/${photo.system}/instances`, { instance: id, version: photo.version });
  if (made.status !== 201) throw new Error(`creating the instance ${id}: ${made.status} ${made.text.slice(0, 300)}`);
  ctx.photos.set(id, photo);
  const trusted = await engine.session(id, 'person-trusted');
  if (app.grants?.length) await putGrants(engine, id, trusted, 'ai', { grants: app.grants });
  if (app.own_files) {
    const own = path.join(work, `${id}__own`);
    writeAppFiles(own, app.own_files);
    const r = await engine.door(trusted, 'PUT', `/v1/apps/${id}/own-layer`, { folder: own });
    if (r.status !== 200) throw new Error(`setting the own folder of ${id}: ${r.status} ${r.text.slice(0, 300)}`);
    ctx.folders.set(id, own);
  }
  return trusted;
}

/** The groups of an app (POST .../groups) with their grants and row rules (PUT .../grants?group=). */
async function setupGroups(engine, id, trusted, groups) {
  for (const g of groups) {
    const body = { id: g.id };
    if (g.label !== undefined) body.label = g.label;
    const cr = await engine.door(trusted, 'POST', `/v1/apps/${id}/groups`, body);
    if (cr.status !== 201) throw new Error(`creating the group ${g.id} of ${id}: ${cr.status} ${cr.text.slice(0, 300)}`);
    if (!g.grants?.length && !g.row_rules?.length) continue;
    const put = { grants: g.grants ?? [] };
    if (g.row_rules !== undefined) put.row_rules = g.row_rules;
    await putGrants(engine, id, trusted, g.id, put);
  }
}

/** The people of an app by account number (POST .../people with account and email, test mode). */
async function setupPeople(engine, id, trusted, people) {
  for (const p of people) {
    const body = { account: p.account, email: p.email, group: p.group };
    if (p.name !== undefined) body.name = p.name;
    const r = await engine.door(trusted, 'POST', `/v1/apps/${id}/people`, body);
    if (r.status !== 201) throw new Error(`adding ${p.account} to ${id}: ${r.status} ${r.text.slice(0, 300)}`);
  }
}

async function setup(engine, kase, work) {
  const ctx = { folders: new Map(), origins: new Map(), photos: new Map(), sessions: new Map(), saved: new Map(), network: null };
  const { folders, origins } = ctx;
  if (kase.given.account) {
    const a = kase.given.account;
    const body = { account: a.account, email: a.email };
    if (a.name !== undefined) body.name = a.name;
    const r = await engine.control('PUT', '/v1/test/account', body);
    if (r.status !== 200) throw new Error(`linking the test account: ${r.status} ${r.text.slice(0, 300)}`);
  }
  for (const app of kase.given.apps) {
    const appJson = app.files.find((f) => f.path === 'app/app.json')?.json;
    if (!appJson) throw new Error('a given.apps[] without app/app.json');
    if (app.instance) {
      const trusted = await setupInstance(engine, app, work, ctx);
      if (app.groups?.length) await setupGroups(engine, app.instance.id, trusted, app.groups);
      if (app.people?.length) await setupPeople(engine, app.instance.id, trusted, app.people);
      continue;
    }
    const id = appJson.id;
    const folder = path.join(work, id);
    writeAppFiles(folder, app.files);
    const origin = app.dev_origin ?? `http://127.0.0.1:${nextPort++}`;
    folders.set(id, folder);
    origins.set(id, origin);
    const reg = await engine.control('POST', '/v1/apps', { folder, dev_origin: origin });
    if (reg.status !== 201 && reg.status !== 200) throw new Error(`registering ${id}: ${reg.status} ${reg.text.slice(0, 300)}`);
    if (app.approved === false) continue;
    const trusted = await engine.session(id, 'person-trusted');
    const grants = app.grants ?? [];
    const ap = await engine.door(trusted, 'POST', `/v1/apps/${id}/approve`, { dev_origin: origin, grants });
    if (ap.status !== 200) throw new Error(`approving ${id}: ${ap.status} ${ap.text.slice(0, 300)}`);
    if (app.records?.length) {
      const dir = path.join(work, `${id}__import`);
      writeImportFolder(dir, app.records);
      const rq = await engine.control('POST', `/v1/apps/${id}/import`, { folder: dir });
      if (rq.status !== 202) throw new Error(`asking for the load of ${id}: ${rq.status} ${rq.text.slice(0, 300)}`);
      const cf = await engine.door(trusted, 'POST', `/v1/apps/${id}/import/confirm`, { fingerprint: rq.json?.import?.fingerprint });
      if (cf.status !== 200) throw new Error(`confirming the load of ${id}: ${cf.status} ${cf.text.slice(0, 300)}`);
    }
    if (app.groups?.length) await setupGroups(engine, id, trusted, app.groups);
    if (app.people?.length) await setupPeople(engine, id, trusted, app.people);
  }
  return ctx;
}

async function signature(engine, appId) {
  const a = await engine.control('GET', `/v1/apps/${appId}/atoms`);
  const s = await engine.control('GET', `/v1/apps/${appId}/status`);
  return JSON.stringify([a.status, a.json?.atoms?.map((x) => [x.ref, x.state, x.fingerprint]), s.status, s.json?.diagnostics, s.json?.pending_changes?.map((c) => [c.id, c.status])]);
}

async function doChange(engine, ctx, ch) {
  const folder = ctx.folders.get(ch.app);
  if (!folder) throw new Error(`the step changes the app ${ch.app}, which is not in given`);
  const full = path.join(folder, ch.path);
  const before = await signature(engine, ch.app);
  if (ch.remove) rmSync(full, { force: true });
  else { mkdirSync(path.dirname(full), { recursive: true }); writeFileSync(full, ch.json !== undefined ? JSON.stringify(ch.json, null, 2) + '\n' : ch.text); }
  // Waits for the engine to reload: the signature of atoms and diagnostics changes and then stays still; if it does
  // not change in 2.5 s, the change left no trace (e.g. the same result) and the run goes on.
  const t0 = Date.now();
  let changedAt = null, last = before;
  while (Date.now() - t0 < 6000) {
    await sleep(150);
    const now = await signature(engine, ch.app);
    if (now !== last) { last = now; changedAt = Date.now(); }
    else if (changedAt && Date.now() - changedAt >= 400) return;
    else if (!changedAt && Date.now() - t0 >= 2500) return;
  }
}

/** The license step: completes and signs the descriptor, and sets it through the test route. */
async function doLicense(engine, ctx, kase, step) {
  const { app } = step.license;
  const key = `person-trusted/${app}/`;
  if (!ctx.sessions.has(key)) ctx.sessions.set(key, await engine.session(app, 'person-trusted'));
  const now = await engine.door(ctx.sessions.get(key), 'GET', `/v1/apps/${app}/license`);
  const host = now.json?.license?.host;
  if (now.status !== 200 || !host) throw new Error(`the license of ${app} does not say the engine (host): ${now.status} ${now.text.slice(0, 300)}`);
  const envelope = envelopeOf(step.license, { ...ctx.photos.get(app), host, app, account: kase.given.account?.account });
  return judge(step.then ?? { status: 200 }, () => engine.control('PUT', `/v1/test/apps/${app}/license`, envelope));
}

/** The clock step: the machine clock licenses read. */
async function doClock(engine, step) {
  const r = await engine.control('PUT', '/v1/test/license-clock', step.clock);
  if (r.status !== 200) throw new Error(`moving the clock: ${r.status} ${r.text.slice(0, 300)}`);
}

/**
 * The network door of this engine (test mode: it admits 127.0.0.1): the port and fingerprint of GET /v1/network,
 * read with an engine-screen session of the owner. Asked only the first time a step uses the network audience.
 */
async function networkDoor(engine, ctx, kase) {
  if (ctx.network) return ctx.network;
  const appId = appIdOf(kase.given.apps[0]);
  const key = `person-trusted/${appId}/`;
  if (!ctx.sessions.has(key)) ctx.sessions.set(key, await engine.session(appId, 'person-trusted'));
  const r = await engine.door(ctx.sessions.get(key), 'GET', '/v1/network');
  if (r.status !== 200) throw new Error(`reading the network door: ${r.status} ${r.text.slice(0, 300)}`);
  if (!r.json?.listening || !r.json?.port || !r.json?.fingerprint) {
    throw new Error(`the network door is not listening (listening ${r.json?.listening}, port ${r.json?.port}): a case with the network audience turns sharing on first`);
  }
  ctx.network = { baseUrl: `https://127.0.0.1:${r.json.port}`, fingerprint: r.json.fingerprint };
  return ctx.network;
}

async function doCall(engine, ctx, kase, rawWhen) {
  const when = {
    ...rawWhen,
    path: substituteText(rawWhen.path, ctx.saved),
    headers: Object.fromEntries(Object.entries(rawWhen.headers ?? {}).map(([k, v]) => [k, substituteText(v, ctx.saved)])),
    body: rawWhen.body === undefined ? undefined : substituteBody(rawWhen.body, ctx.saved),
  };
  const level = when.audience;
  const headers = when.headers;
  if (when.as_admin) {
    // A test admin session (POST /v1/test/admin-sessions): through the window door, as if it came through the
    // network door; person-trusted is engine_screen and ai is control_channel. Kept by audience, account and whether
    // it is of an admin device.
    const removed = when.as_admin.removed === true;
    const key = `admin/${level}/${when.as_admin.account}/${when.as_admin.admin_device}/${removed}`;
    if (when.fresh_session || !ctx.sessions.has(key)) {
      const via = level === 'ai' ? 'control_channel' : 'engine_screen';
      ctx.sessions.set(key, await engine.adminSession(when.as_admin.account, when.as_admin.admin_device, via, removed));
    }
    return engine.door(ctx.sessions.get(key), when.method, when.path, when.body, headers);
  }
  if (level === 'ai' || level === 'test') return engine.control(when.method, when.path, when.body, headers);
  if (level === 'network') {
    // No session and no Origin: only the entry routes answer (the others, as the contract says).
    const door = await networkDoor(engine, ctx, kase);
    return requestNetwork({ ...door, method: when.method, path: when.path, body: when.body, headers });
  }
  const appId = when.session_app ?? appIdOf(kase.given.apps[0]);
  // Sessions kept by audience, app and account (the owner's, with no account).
  const key = `${level}/${appId}/${when.as?.account ?? ''}`;
  if (when.fresh_session || !ctx.sessions.has(key)) {
    ctx.sessions.set(key, await engine.session(appId, level, when.as ? { account: when.as.account, group: when.as.group } : undefined));
  }
  return engine.door(ctx.sessions.get(key), when.method, when.path, when.body, headers);
}

async function runCase(args, kase) {
  const lines = [];
  let ok = true;
  const engine = await startEngine({ binary: args.engine });
  const work = path.join(engine.root, 'apps');
  try {
    if (kase.requires?.length) {
      // The capabilities are announced by the very engine that runs the case (GET /v1 on the control channel).
      const v1 = await engine.control('GET', '/v1');
      const missing = missingCapabilities(kase, v1.json?.capabilities);
      if (missing.length) return { ok: true, skipped: missing, lines };
    }
    const ctx = await setup(engine, kase, work);
    for (let i = 0; i < kase.steps.length; i++) {
      const step = kase.steps[i];
      const name = step.name ?? (step.change ? `change ${step.change.path}` : step.license ? `license ${step.license.app}` : step.clock ? `clock ${step.clock.now}` : `${step.when.method} ${step.when.path}`);
      let fails;
      try {
        if (step.change) { await doChange(engine, ctx, step.change); fails = []; }
        else if (step.clock) { await doClock(engine, step); fails = []; }
        else {
          let res;
          ({ res, fails } = step.license
            ? await doLicense(engine, ctx, kase, step)
            : await judge(step.then, () => doCall(engine, ctx, kase, step.when)));
          if (!fails.length) fails = saveValues(step.then?.save, res, ctx.saved);
          if (fails.length && args.verbose) fails.push(`answer: ${res.text.slice(0, 400)}`);
        }
      } catch (e) { fails = [`runner error: ${e.message}`]; }
      if (fails.length) ok = false;
      lines.push(`  ${fails.length ? 'FAIL' : 'pass'} [${i + 1}/${kase.steps.length}] ${name}${fails.length ? ' :: ' + fails.join('; ') : ''}`);
    }
  } finally {
    await engine.stop();
  }
  return { ok, lines };
}

/**
 * The case files of a folder, in order. The `._*` files are not cases: they are the metadata macOS `tar` leaves next
 * to each file when the folder is copied to another system (AppleDouble), and they are not JSON.
 */
export function caseFiles(dir) {
  return readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('._')).sort();
}

/**
 * Splits the skipped cases in two: `declared`, those whose every missing capability the caller named with
 * --allow-missing, and `undeclared`, the rest. Only the first are an accepted outcome.
 */
export function splitSkipped(skipped, allowed) {
  const ok = new Set(allowed ?? []);
  const declared = [], undeclared = [];
  for (const s of skipped) (s.missing.every((c) => ok.has(c)) ? declared : undeclared).push(s);
  return { declared, undeclared };
}

const named = (skipped) => skipped.map((s) => `  ${s.id} (${s.missing.join(', ')})`);

/**
 * The lines that name every skipped case and the capabilities it needs that the engine does not announce (none when
 * nothing was skipped). A skipped case did not run: it is not a pass, and it is said by name so that it is never taken
 * for one. With `allowed` (a run against an engine) the declared skips and the ones nobody declared go apart, and the
 * second group says that the run fails; without it (--dry-run) they are one list.
 */
export function skippedLines(skipped, allowed) {
  if (!skipped.length) return [];
  if (allowed === undefined) return ['Skipped (did not run; the engine does not announce what the case requires):', ...named(skipped)];
  const { declared, undeclared } = splitSkipped(skipped, allowed);
  const lines = [];
  if (declared.length) lines.push('Skipped as declared with --allow-missing (did not run):', ...named(declared));
  if (undeclared.length) {
    lines.push(
      'SKIPPED WITHOUT BEING DECLARED (did not run; the engine does not announce what the case requires):', ...named(undeclared),
      `The run fails: ${undeclared.length} skipped ${undeclared.length === 1 ? 'case was' : 'cases were'} not declared. Name the capability with --allow-missing only if this engine is not meant to have it.`,
    );
  }
  return lines;
}

/**
 * The exit code of a run against an engine: 2 when no case ran (nothing was proved), 1 when a case failed or was
 * skipped without being declared, 0 otherwise.
 */
export function exitCode({ ran, failed, skipped, allowed }) {
  if (ran === 0) return 2;
  return failed > 0 || splitSkipped(skipped, allowed).undeclared.length > 0 ? 1 : 0;
}

/** --dry-run: reads and checks every case without an engine; says which would run and which would be skipped. */
function dryRun(args) {
  const caps = args.capabilities ?? V1_0_CAPABILITIES;
  const files = caseFiles(args.cases);
  let bad = 0, ready = 0, seen = 0;
  const skipped = [];
  for (const f of files) {
    let kase;
    try { kase = JSON.parse(readFileSync(path.join(args.cases, f), 'utf8')); }
    catch (e) { bad++; seen++; console.log(`case ${f}: FAIL :: not JSON: ${e.message}`); continue; }
    if (args.only && !String(kase.id).startsWith(args.only)) continue;
    seen++;
    const problems = lintCase(kase, f);
    if (problems.length) { bad++; console.log(`case ${kase.id}: FAIL :: ${problems.join('; ')}`); continue; }
    const missing = missingCapabilities(kase, caps);
    if (missing.length) { skipped.push({ id: kase.id, missing }); console.log(`case ${kase.id}: would be skipped (the engine does not announce: ${missing.join(', ')})`); }
    else { ready++; console.log(`case ${kase.id}: would run (${kase.steps.length} steps)`); }
  }
  console.log(`\n${seen} cases read: ${ready} would run, ${skipped.length} would be skipped, ${bad} with problems`);
  for (const l of skippedLines(skipped)) console.log(l);
  process.exit(seen === 0 ? 2 : bad ? 1 : 0);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.dryRun) return dryRun(args);
  if (!existsSync(args.engine)) { console.error(`the engine binary does not exist: ${args.engine}`); process.exit(2); }
  const files = caseFiles(args.cases);
  const unknown = unknownCapabilities(args.allowMissing, files.map((f) => JSON.parse(readFileSync(path.join(args.cases, f), 'utf8'))));
  if (unknown.length) {
    console.error(`--allow-missing names ${unknown.length === 1 ? 'a capability' : 'capabilities'} no case requires: ${unknown.join(', ')}`);
    process.exit(2);
  }
  let failed = 0, ran = 0;
  const skippedCases = [];
  for (const f of files) {
    const kase = JSON.parse(readFileSync(path.join(args.cases, f), 'utf8'));
    if (args.only && !kase.id.startsWith(args.only)) continue;
    console.log(`case ${kase.id}: ${kase.title}`);
    try {
      const { ok, lines, skipped } = await runCase(args, kase);
      if (skipped) {
        skippedCases.push({ id: kase.id, missing: skipped });
        const declared = splitSkipped([{ id: kase.id, missing: skipped }], args.allowMissing).undeclared.length === 0;
        console.log(`  => skipped${declared ? ' as declared' : ', NOT DECLARED'}: the engine does not announce ${skipped.join(', ')}`);
        continue;
      }
      ran++;
      for (const l of lines) console.log(l);
      console.log(ok ? `  => pass` : `  => FAIL`);
      if (!ok) failed++;
    } catch (e) {
      ran++;
      failed++;
      console.log(`  FAIL setting up the case :: ${e.message}`);
      console.log(`  => FAIL`);
    }
  }
  console.log(`\n${ran - failed}/${ran} cases pass${skippedCases.length ? `, ${skippedCases.length} skipped` : ''}`);
  for (const l of skippedLines(skippedCases, args.allowMissing)) console.log(l);
  if (ran === 0) console.log('No case ran.');
  cleanupAll();
  process.exit(exitCode({ ran, failed, skipped: skippedCases, allowed: args.allowMissing }));
}

import { pathToFileURL } from 'node:url';
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(`the runner could not run: ${e.stack || e.message}`); cleanupAll(); process.exit(2); });
}

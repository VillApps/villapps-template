// Fast tests of the conformance runner: `node --test run.test.mjs`.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TEST_LICENSE_KEYS, caseFiles, envelopeOf, fillDescriptor, judge, lintCase, exitCode, missingCapabilities, signEnvelope, skippedLines, splitSkipped, unknownCapabilities, writePhoto } from './run.mjs';
import { stopLeftPostgres } from './lib.mjs';

const answer = (state) => ({ status: 200, json: { runs: [{ state }] }, text: '' });
const then = (extra = {}) => ({ status: 200, present: [{ pointer: '/runs/0/state', equals: 'done' }], ...extra });

test('without within_seconds the first answer is judged', async () => {
  let calls = 0;
  const { fails } = await judge(then(), async () => (++calls, answer('running')), 1);
  assert.equal(calls, 1);
  assert.equal(fails.length, 1);
});

test('with within_seconds it repeats the call until it matches', async () => {
  let calls = 0;
  const { fails, res } = await judge(then({ within_seconds: 5 }), async () => answer(++calls < 3 ? 'running' : 'done'), 1);
  assert.equal(calls, 3);
  assert.deepEqual(fails, []);
  assert.equal(res.json.runs[0].state, 'done');
});

test('with within_seconds, once the time passes the last answer is judged', async () => {
  let calls = 0;
  const t0 = Date.now();
  const { fails } = await judge(then({ within_seconds: 1 }), async () => (++calls, answer('running')), 50);
  assert.ok(Date.now() - t0 >= 1000);
  assert.ok(calls > 1);
  assert.match(fails[0], /running/);
});

const vector = JSON.parse(readFileSync(new URL('../fixtures/license/vector.json', import.meta.url), 'utf8'));
const facts = { system: 's', version: '1.0.0', manifest: 'a'.repeat(64), host: 'b'.repeat(64), app: 'i', account: '900001' };
const dates = { issued: '2040-01-01T00:00:00Z', paid_until: '2040-01-31T00:00:00Z', refresh_by: '2040-02-05T00:00:00Z' };
const verifies = (envelope) => crypto.verify(
  null, Buffer.from(envelope.license, 'base64url'), crypto.createPublicKey(TEST_LICENSE_KEYS[envelope.signatures[0].key]),
  Buffer.from(envelope.signatures[0].sig, 'base64'),
);

test('the runner signs byte for byte what the contract vector does', () => {
  const bytes = Buffer.from(JSON.stringify(vector.descriptor));
  assert.deepEqual(signEnvelope(bytes, ['tl1', 'tl2']), vector.envelope);
});

test('what the case says wins over what the runner fills in', () => {
  const d = fillDescriptor({ ...dates, host: 'c'.repeat(64), seats: 2 }, facts);
  assert.deepEqual([d.host, d.seats, d.system, d.holders, d.included], ['c'.repeat(64), 2, 's', [900001], 'all']);
  assert.deepEqual(fillDescriptor(dates, { ...facts, account: undefined }).holders, []);
});

test('a tampered envelope no longer carries the signature of its bytes', () => {
  assert.ok(verifies(envelopeOf({ descriptor: dates }, facts)));
  const bad = envelopeOf({ descriptor: dates, tamper: true }, facts);
  assert.equal(JSON.parse(Buffer.from(bad.license, 'base64url')).seats, 6);
  assert.ok(!verifies(bad));
});

const instanceCase = () => ({
  id: 'license.x', title: 'x', requires: ['systems', 'test-license', 'own-layer'],
  given: { apps: [{ files: [{ path: 'app/app.json', json: { kind: 'app', id: 'sys', api_version: '1.0' } }], instance: { id: 'inst', version: '1.0.0' }, own_files: [{ path: 'own/a.json', json: {} }] }] },
  steps: [
    { clock: { now: null } }, { license: { app: 'inst', descriptor: dates } },
    { change: { app: 'inst', path: 'own/a.json', remove: true } },
  ],
});

test('a case with an instance, a license and an own folder can run', () => {
  assert.deepEqual(lintCase(instanceCase(), 'license.x.json'), []);
});

test('checking a case says what a license or an instance lacks', () => {
  const c = instanceCase();
  c.requires = [];
  c.given.apps[0].records = [];
  c.steps = [{ license: { app: 'sys', descriptor: dates } }, { change: { app: 'inst', path: 'app/app.json', remove: true } }];
  const problems = lintCase(c, 'license.x.json').join('; ');
  for (const part of ['requires systems', 'requires own-layer', 'records does not go', 'requires test-license', 'is not an instance', 'only changes own/']) {
    assert.ok(problems.includes(part), `${part}: ${problems}`);
  }
});

test('the photo lists each file with its hash and the version is named by that of its manifest.json', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vl-photo-'));
  try {
    const photo = writePhoto(dir, instanceCase().given.apps[0]);
    const body = readFileSync(path.join(dir, 'manifest.json'));
    const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
    assert.equal(photo.manifest, sha(body));
    const m = JSON.parse(body);
    assert.deepEqual([m.system, m.version, Object.keys(m.files)], ['sys', '1.0.0', ['app/app.json', 'base/manifest.json', 'dist/index.html']]);
    for (const [rel, h] of Object.entries(m.files)) assert.equal(h, sha(readFileSync(path.join(dir, rel))));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A fake engine (a shell script) writes down the environment it was called with: it does not run this way on Windows.
test('the PostgreSQL an engine left is stopped with the same environment it started with', { skip: process.platform === 'win32' }, () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'vl-stop-'));
  try {
    const home = path.join(root, 'h');
    mkdirSync(path.join(home, 'data', 'pg'), { recursive: true });
    const pid = path.join(home, 'data', 'pg', 'postmaster.pid');
    writeFileSync(pid, '1\n');
    const said = path.join(root, 'said');
    const binary = path.join(root, 'villapps-engine');
    writeFileSync(binary, `#!/bin/sh\nprintf '%s|%s|%s' "$*" "$VL_OF_THE_CASE" "$VILLAPPS_ENGINE_HOME" > '${said}'\nrm -f '${pid}'\n`);
    chmodSync(binary, 0o700);
    stopLeftPostgres({ binary, home, env: { VL_OF_THE_CASE: 'yes', VILLAPPS_ENGINE_HOME: 'other' } });
    assert.equal(readFileSync(said, 'utf8'), `stop --home ${home}|yes|${home}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the ._* files macOS tar leaves next to each case are not cases', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vl-cases-'));
  try {
    for (const f of ['b.json', '._b.json', 'a.json', '._a.json', 'notes.txt']) writeFileSync(path.join(dir, f), '\u0000\u0005\u0016\u0007');
    assert.deepEqual(caseFiles(dir), ['a.json', 'b.json']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A case whose capabilities the engine does not announce is skipped and said by name. With no list of what may be
// missing (--dry-run) it is one list.
test('a skipped case is named with the capabilities the engine does not announce', () => {
  const announced = ['records', 'systems', 'own-layer', 'license'];
  const cases = [{ id: 'license.x', requires: ['systems', 'test-license'] }, { id: 'records.y', requires: ['records'] }, { id: 'plain.z' }];
  const skipped = cases.map((c) => ({ id: c.id, missing: missingCapabilities(c, announced) })).filter((s) => s.missing.length);
  assert.deepEqual(skipped, [{ id: 'license.x', missing: ['test-license'] }]);
  assert.deepEqual(skippedLines(skipped), [
    'Skipped (did not run; the engine does not announce what the case requires):',
    '  license.x (test-license)',
  ]);
  assert.deepEqual(skippedLines([]), []);
  assert.deepEqual(skippedLines([], ['test-license']), []);
});

test('a declared skip is accepted: the run passes and says which cases did not run', () => {
  const skipped = [{ id: 'license.x', missing: ['test-license'] }, { id: 'server.y', missing: ['server-mode'] }];
  const allowed = ['test-license', 'server-mode', 'never-missing'];
  assert.deepEqual(splitSkipped(skipped, allowed), { declared: skipped, undeclared: [] });
  assert.equal(exitCode({ ran: 92, failed: 0, skipped, allowed }), 0);
  assert.deepEqual(skippedLines(skipped, allowed), [
    'Skipped as declared with --allow-missing (did not run):',
    '  license.x (test-license)',
    '  server.y (server-mode)',
  ]);
  // A failure still fails, declared skips or not.
  assert.equal(exitCode({ ran: 92, failed: 1, skipped, allowed }), 1);
});

test('a skip nobody declared fails the run, also when every case that ran passes', () => {
  const skipped = [
    { id: 'license.x', missing: ['test-license'] },
    { id: 'people.y', missing: ['people', 'groups'] },
    { id: 'both.z', missing: ['test-license', 'people'] },
  ];
  const allowed = ['test-license'];
  // Declared only when every missing capability was named: one declared capability does not cover the other.
  assert.deepEqual(splitSkipped(skipped, allowed), { declared: [skipped[0]], undeclared: [skipped[1], skipped[2]] });
  assert.equal(exitCode({ ran: 10, failed: 0, skipped, allowed }), 1);
  assert.deepEqual(skippedLines(skipped, allowed), [
    'Skipped as declared with --allow-missing (did not run):',
    '  license.x (test-license)',
    'SKIPPED WITHOUT BEING DECLARED (did not run; the engine does not announce what the case requires):',
    '  people.y (people, groups)',
    '  both.z (test-license, people)',
    'The run fails: 2 skipped cases were not declared. Name the capability with --allow-missing only if this engine is not meant to have it.',
  ]);
  // Without --allow-missing nothing is declared: any skip fails.
  assert.equal(exitCode({ ran: 10, failed: 0, skipped: [skipped[0]], allowed: [] }), 1);
  assert.match(skippedLines([skipped[0]], []).at(-1), /^The run fails: 1 skipped case was not declared\./);
});

test('an engine that announces no capability does not pass by running only the cases that need none', () => {
  const dir = new URL('./cases/', import.meta.url);
  const cases = caseFiles(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')));
  const skipped = cases.map((c) => ({ id: c.id, missing: missingCapabilities(c, []) })).filter((s) => s.missing.length);
  const ran = cases.length - skipped.length;
  assert.ok(ran > 0 && skipped.length > ran, `${ran} would run and ${skipped.length} would be skipped`);
  // Nothing declared, and also with what a delivered desktop engine is allowed to lack.
  assert.equal(exitCode({ ran, failed: 0, skipped, allowed: [] }), 1);
  assert.equal(exitCode({ ran, failed: 0, skipped, allowed: ['test-license', 'server-mode'] }), 1);
});

test('a name given to --allow-missing that no case requires is a typo, and one the engine announces is harmless', () => {
  const cases = [{ id: 'a', requires: ['test-license', 'systems'] }, { id: 'b', requires: ['server-mode'] }, { id: 'c' }];
  assert.deepEqual(unknownCapabilities(['test-license', 'server-mode'], cases), []);
  assert.deepEqual(unknownCapabilities(['test-licence', 'server-mode', 'servermode', 'test-licence'], cases), ['test-licence', 'servermode']);
  assert.deepEqual(unknownCapabilities([], cases), []);
  // Declared, required by a case and announced by the engine: nothing is skipped for it, and the run passes.
  assert.equal(unknownCapabilities(['systems'], cases).length, 0);
  assert.equal(exitCode({ ran: 3, failed: 0, skipped: [], allowed: ['systems'] }), 0);
  // The real thing: the runner stops with 2 and names it, before starting any engine.
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./run.mjs', import.meta.url)), '--engine', process.execPath, '--allow-missing', 'test-license,server-mod'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--allow-missing names a capability no case requires: server-mod\n/);
  assert.equal(r.stdout, '');
});

test('a run in which no case ran proves nothing', () => {
  assert.equal(exitCode({ ran: 0, failed: 0, skipped: [], allowed: [] }), 2);
  assert.equal(exitCode({ ran: 0, failed: 0, skipped: [{ id: 'license.x', missing: ['test-license'] }], allowed: ['test-license'] }), 2);
});

// The cases shipped with the contract: every one is well formed, and the ones that need `test-license` (only an engine
// compiled for tests announces it) or `server-mode` (only an engine running as a service) are exactly the ones the
// README names as skipped by a delivered desktop engine. What such an engine really announces is seen by running it.
test('the shipped cases that need test-license or server-mode are the nine the README names', () => {
  const dir = new URL('./cases/', import.meta.url);
  const need = { 'test-license': [], 'server-mode': [] };
  for (const f of caseFiles(dir)) {
    const kase = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    assert.deepEqual(lintCase(kase, f), [], f);
    for (const capability of Object.keys(need)) if ((kase.requires ?? []).includes(capability)) need[capability].push(kase.id);
  }
  assert.deepEqual(need['test-license'], [
    'license.born_not_activated_and_read_only',
    'license.entries_are_listed_when_expired',
    'license.expired_is_read_only_but_for_what_is_allowed',
    'license.grace_warns_and_a_paid_license_brings_it_back',
    'license.mismatch_lifts_and_replaces_nothing',
    'license.outside_the_plan_is_neither_offered_nor_written',
    'license.the_own_layer_adds_and_redefines_nothing',
    'license.without_a_seat_one_only_reads',
  ]);
  assert.deepEqual(need['server-mode'], ['server.engine_reports_its_mode']);
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  for (const id of [...need['test-license'], ...need['server-mode']]) assert.ok(readme.includes(`\`${id}\``), `the README names ${id}`);
});

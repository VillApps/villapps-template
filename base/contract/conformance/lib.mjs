// Shared helpers of the conformance runner: starting and stopping an engine in test mode with its own temporary
// folder, and talking to it through the control channel (a Unix socket or a Windows named pipe) or through the
// window door (HTTP with a session).
// No dependencies: Node only. It never opens windows nor touches the engine's default folder.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, realpathSync, readdirSync, chmodSync } from 'node:fs';
import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

const running = new Set();

/** The longest it waits for an engine to stop through its control channel (PostgreSQL stops in three steps of up
 * to 30 s; the same deadline as `villapps-engine stop`). */
const STOP_DEADLINE_MS = 120000;
/** How long it waits for an engine that was already killed to finish exiting. */
const KILLED_DEADLINE_MS = 10000;

/**
 * Kills every engine still alive, stops the PostgreSQL it may have left and deletes their folders; hooked to the
 * exit of the process. It is the emergency exit (it cannot wait): the normal way is each engine's `stop()`.
 */
export function cleanupAll() {
  for (const e of [...running]) {
    try { e.child.kill('SIGKILL'); } catch {}
    stopLeftPostgres(e);
    removeRoot(e);
    running.delete(e);
  }
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { cleanupAll(); process.exit(130); });
process.on('exit', cleanupAll);

export function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/** An HTTP request; with `socketPath` it goes through the control channel, otherwise to `baseUrl`. */
export function request({ socketPath, baseUrl, method, path: p, headers = {}, body, timeoutMs = 30000 }) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const opts = { method, path: p, headers: { ...headers } };
    if (payload) { opts.headers['content-type'] ||= 'application/json'; opts.headers['content-length'] = payload.length; }
    if (socketPath) { opts.socketPath = socketPath; opts.headers.host ||= 'engine'; }
    else { const u = new URL(baseUrl); opts.hostname = u.hostname; opts.port = u.port; }
    const req = http.request(opts, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json;
        try { json = text ? JSON.parse(text) : undefined; } catch {}
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`timed out: ${method} ${p}`)));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/**
 * A request to the network door (HTTPS, TLS 1.3) of an engine in test mode, with no session nor `Origin` unless
 * they come in `headers`. The certificate is the engine's own: it is accepted only if its SHA-256 fingerprint (DER,
 * lower-case hex) is `fingerprint`, as a guest's engine does; otherwise the connection is cut before anything is sent.
 */
export function requestNetwork({ baseUrl, fingerprint, method, path: p, headers = {}, body, timeoutMs = 30000 }) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const u = new URL(baseUrl);
    const opts = {
      method, path: p, hostname: u.hostname, port: u.port, headers: { ...headers },
      minVersion: 'TLSv1.3', rejectUnauthorized: false, agent: false, servername: '',
    };
    if (payload) { opts.headers['content-type'] ||= 'application/json'; opts.headers['content-length'] = payload.length; }
    const req = https.request(opts, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json;
        try { json = text ? JSON.parse(text) : undefined; } catch {}
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('socket', (socket) => {
      socket.once('secureConnect', () => {
        const der = socket.getPeerCertificate()?.raw;
        const got = der ? crypto.createHash('sha256').update(der).digest('hex') : '';
        if (got !== String(fingerprint).toLowerCase()) req.destroy(new Error(`the fingerprint of the network door's certificate does not match (${got || 'no certificate'})`));
        else if (payload) { req.write(payload); req.end(); }
        else req.end();
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`timed out: ${method} ${p}`)));
    req.on('error', reject);
  });
}

/**
 * Windows: the named pipe of the control channel, which the engine derives from its folder: the first 16 hex digits
 * of the SHA-256 of the canonical path, the one that carries `\\?\`. The folder must exist already.
 */
export function windowsPipe(home) {
  const real = realpathSync.native(home);
  const canonical = real.startsWith('\\\\?\\') ? real
    : real.startsWith('\\\\') ? `\\\\?\\UNC\\${real.slice(2)}` : `\\\\?\\${real}`;
  return `\\\\.\\pipe\\villapps-engine-${crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 16)}`;
}

/**
 * Starts `<binary> serve --test-mode` (or with other `args`) with a temporary folder of its own and waits for the
 * control channel to answer. Returns { home, root, sock, child, log(), control(method, path, body, headers),
 * session(app, level, actsAs?), door(session, ...), stop() }.
 */
export async function startEngine({ binary, args = ['serve', '--test-mode'], readyTimeoutMs = 60000, env = {} }) {
  if (!binary || !existsSync(binary)) throw new Error(`the engine binary does not exist: ${binary}`);
  const root = mkdtempSync(path.join(process.env.VILLAPPS_CONFORMANCE_TMP || os.tmpdir(), 've-'));
  const home = path.join(root, 'h');
  const windows = process.platform === 'win32';
  // Windows: the pipe is known once the engine has created its folder, and it is asked directly, without `existsSync`.
  let sock = windows ? null : path.join(home, 'run', 'engine.sock');
  const child = spawn(binary, args, {
    env: { ...process.env, ...env, VILLAPPS_ENGINE_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // `env`: the same it started with, so that `villapps-engine stop` reads it the same way (`stopLeftPostgres`).
  const entry = { child, root, home, binary, env, sock: null };
  running.add(entry);
  let logText = '';
  child.stdout.on('data', (d) => { logText += d; });
  child.stderr.on('data', (d) => { logText += d; });
  let exited = null;
  child.on('exit', (code, sig) => { exited = { code, sig }; });

  const control = (method, p, body, headers) => request({ socketPath: sock, method, path: p, body, headers });
  const t0 = Date.now();
  for (;;) {
    if (exited) { await discard(entry); throw new Error(`the engine exited while starting (${JSON.stringify(exited)}):\n${logText.slice(-2000)}`); }
    if (Date.now() - t0 > readyTimeoutMs) { await discard(entry); throw new Error(`the engine did not answer in ${readyTimeoutMs} ms:\n${logText.slice(-2000)}`); }
    if (windows && !sock && existsSync(home)) sock = windowsPipe(home);
    if (sock && (windows || existsSync(sock))) {
      try { const r = await control('GET', '/v1'); if (r.status === 200) break; } catch {}
    }
    await sleep(150);
  }
  entry.sock = sock;
  const engine = {
    home, root, sock, child,
    log: () => logText,
    control,
    /** A test window session: { token, door, origin, level, expires_at }, or throws if the engine refuses it. */
    async session(app, level, actsAs) {
      const body = { app, level };
      // With an account: the session acts as that person of the app, as through the network door (without one, the owner).
      if (actsAs?.account !== undefined) body.account = actsAs.account;
      if (actsAs?.account !== undefined && actsAs.group !== undefined) body.group = actsAs.group;
      const r = await control('POST', '/v1/test/sessions', body);
      const who = actsAs?.account !== undefined ? ` as ${actsAs.account}` : '';
      if (r.status !== 201) throw new Error(`test session ${level}/${app}${who}: ${r.status} ${r.text.slice(0, 300)}`);
      return r.json;
    },
    /** A test admin session (capability test-admin): { token, door, origin, expires_at }, or throws. */
    async adminSession(account, adminDevice, via, removed = false) {
      const body = { account, admin_device: adminDevice, via };
      if (removed) body.removed = true;
      const r = await control('POST', '/v1/test/admin-sessions', body);
      if (r.status !== 201) throw new Error(`test admin session ${account}/${adminDevice}/${via}: ${r.status} ${r.text.slice(0, 300)}`);
      return r.json;
    },
    /** A request through the window door with a session (the Authorization and Origin headers). */
    door(session, method, p, body, headers = {}) {
      return request({
        baseUrl: session.door, method, path: p, body,
        headers: { authorization: `Bearer ${session.token}`, origin: session.origin, ...headers },
      });
    },
    async stop() { await stopOne(entry); },
  };
  return engine;
}

function alive(child) { return child.exitCode === null && child.signalCode === null; }

/** Waits for `child` to exit, up to `ms`; says whether it did. */
function exitedWithin(child, ms) {
  if (!alive(child)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const onExit = () => { clearTimeout(timer); resolve(true); };
    const timer = setTimeout(() => { child.off('exit', onExit); resolve(false); }, ms);
    child.once('exit', onExit);
  });
}

/**
 * If the engine of `entry` left its PostgreSQL running (its `postmaster.pid` is still there), stops it with
 * `villapps-engine stop --home`, which stops the one a dead engine left. What could not be stopped is said.
 */
export function stopLeftPostgres(entry) {
  const pid = path.join(entry.home, 'data', 'pg', 'postmaster.pid');
  if (!existsSync(pid)) return;
  const r = spawnSync(entry.binary, ['stop', '--home', entry.home], {
    encoding: 'utf8', timeout: STOP_DEADLINE_MS + KILLED_DEADLINE_MS,
    env: { ...process.env, ...entry.env, VILLAPPS_ENGINE_HOME: entry.home },
  });
  if (r.status !== 0 || existsSync(pid)) {
    const said = `${r.error?.message ?? ''} ${r.stdout ?? ''} ${r.stderr ?? ''}`.trim().slice(-500);
    console.log(`  warning: the PostgreSQL of the engine at ${entry.home} was left running and \`villapps-engine stop --home\` did not stop it (exit ${r.status}): ${said}`);
  }
}

/** Gives write permission back to whoever runs this, on everything under `dir`: the photos of systems are left
 * read-only (`data/systems/<id>/<version>`) and without this they cannot be deleted. */
function writableTree(dir) {
  for (const d of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    try { chmodSync(path.join(d.parentPath, d.name), d.isDirectory() ? 0o700 : 0o600); } catch {}
  }
  chmodSync(dir, 0o700);
}

/** Deletes the engine's temporary folder; if it cannot, it says so instead of leaving a `ve-*` folder silently. */
function removeRoot(entry) {
  const rm = () => rmSync(entry.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  try { rm(); }
  catch {
    try { writableTree(entry.root); rm(); }
    catch (e) { console.log(`  warning: could not delete the temporary folder ${entry.root}: ${e.message}`); }
  }
}

/** Kills the engine if it is still alive, waits for it to exit, stops the PostgreSQL it may have left and deletes its folder. */
async function discard(entry) {
  if (alive(entry.child)) {
    try { entry.child.kill('SIGKILL'); } catch {}
    if (!(await exitedWithin(entry.child, KILLED_DEADLINE_MS))) {
      console.log(`  warning: the engine at ${entry.home} did not exit ${KILLED_DEADLINE_MS / 1000} s after being killed`);
    }
  }
  stopLeftPostgres(entry);
  removeRoot(entry);
  running.delete(entry);
}

/**
 * Stops the engine through its control channel (`POST /v1/stop`, the same on the three systems), which stops its
 * PostgreSQL before exiting; it is killed only if it does not exit in time. On Windows `kill('SIGTERM')` is
 * `TerminateProcess`: the engine would not get to stop its PostgreSQL and each case would leave a postmaster and its
 * `ve-*` folder.
 */
async function stopOne(entry) {
  const { child } = entry;
  if (alive(child)) {
    let why = null;
    try {
      const r = await request({ socketPath: entry.sock, method: 'POST', path: '/v1/stop', body: {}, timeoutMs: 10000 });
      if (r.status !== 202) why = `it answered ${r.status} ${r.text.slice(0, 200)}`;
      else if (!(await exitedWithin(child, STOP_DEADLINE_MS))) why = `it did not exit in ${STOP_DEADLINE_MS / 1000} s`;
    } catch (e) {
      // The connection may have been cut because the engine is already stopping: it gets a moment before being killed.
      if (!(await exitedWithin(child, KILLED_DEADLINE_MS))) why = e.message;
    }
    if (why !== null) console.log(`  warning: the engine at ${entry.home} did not stop through its control channel (${why}); killing it`);
  }
  await discard(entry);
}

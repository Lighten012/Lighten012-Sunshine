// SPDX-License-Identifier: GPL-3.0-only
// Run with Node 22+ and OpenSSL on an isolated desktop. Linux needs an X11 session.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { get } from 'node:https'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createCipheriv, createDecipheriv, createHash, pbkdf2Sync, randomBytes, randomInt, sign, verify, X509Certificate } from 'node:crypto'

assert(process.argv[2], 'Pass a portable Windows host directory or the installed Linux host directory')
const win = process.platform === 'win32'
const source = resolve(process.argv[2])
const sandbox = mkdtempSync(join(tmpdir(), 'lighten-'))
const exe = win ? join(sandbox, 'sunshine.exe') : join(source, 'sunshine')
const opts = { cwd: sandbox, windowsHide: true, timeout: 20000,
  env: { ...process.env, XDG_CONFIG_HOME: sandbox } }
const keyPath = join(sandbox, 'client.key')
const certPath = join(sandbox, 'client.crt')
const port = randomInt(53000, 60000)
const uniqueid = randomBytes(8).toString('hex')
const pass = '  密码🌙 ' + randomBytes(16).toString('hex') + ' '
let proc, cert, key, server
function desktop(password) {
  const raw = execFileSync(exe, [password ? '--lighten-password' : '--lighten-status'],
    { ...opts, input: password && password + '\n', encoding: 'utf8' })
  return JSON.parse(raw.split('LIGHTEN012 ')[1])
}
async function http(path, query = {}) {
  const params = new URLSearchParams({ uniqueid, ...query })
  const res = await fetch('http://127.0.0.1:' + port + path + '?' + params,
    { redirect: 'error', signal: AbortSignal.timeout(3500) })
  return res.text()
}
const field = (xml, name) => xml.match(new RegExp('<' + name + '>([^<]*)</' + name + '>'))?.[1]
const bytes = (xml, name) => Buffer.from(field(xml, name), 'hex')
const hash = (...data) => createHash('sha256').update(Buffer.concat(data)).digest()
async function start() {
  proc = spawn(exe, [], { ...opts, timeout: 0, stdio: 'ignore' })
  await once(proc, 'spawn')
  for (let i = 0; i < 100; ++i) {
    assert.equal(proc.exitCode, null, 'isolated server quit')
    await sleep(400)
    const info = await http('/serverinfo').catch(() => '')
    if (field(info, 'lightenversion') === '1') return field(info, 'uniqueid')
  }
  throw Error('timeout waiting for isolated server')
}
async function stop() {
  if (proc && proc.exitCode === null && proc.signalCode === null) {
    const stopped = once(proc, 'exit')
    proc.kill()
    await stopped
  }
}
// The chain is self-signed. Authorize only the exact certificate proven by the signed challenge.
function authorized() {
  return new Promise((resolve, reject) => {
    const req = get({ host: '127.0.0.1', port: port - 5, agent: false, cert, key, rejectUnauthorized: false,
      timeout: 5000, path: '/serverinfo?uniqueid=' + uniqueid }, res => {
      if (!server.raw.equals(res.socket.getPeerCertificate().raw)) return reject(new Error('certificate mismatch'))
      let xml = ''
      res.on('data', d => { xml += d })
      res.on('end', () => resolve(field(xml, 'PairStatus') === '1'))
    })
    req.on('timeout', () => req.destroy(new Error('TLS timeout')))
    req.on('error', reject)
  })
}
async function connect(password) {
  const salt = randomBytes(16)
  const pair = query => http('/pair', query)
  const hello = await pair({ phrase: 'getservercert', lighten: '1', clientcert: cert.toString('hex'), salt: salt.toString('hex') })
  if (!password) {
    assert.match(hello, /status_code="403"/)
    return
  }
  assert.equal(field(hello, 'lightenversion'), '1')
  const derived = pbkdf2Sync(password, bytes(hello, 'lightensalt'), 600000, 32, 'sha256')
  const aes = hash(salt, Buffer.from(derived.toString('hex'))).subarray(0, 16)
  function crypt(data, factory) {
    const ctx = factory('aes-128-ecb', aes, null).setAutoPadding(false)
    return Buffer.concat([ctx.update(data), ctx.final()])
  }
  const encrypt = x => crypt(x, createCipheriv).toString('hex')
  const host = new X509Certificate(bytes(hello, 'plaincert'))
  const client = new X509Certificate(cert)
  // Both RSA-2048 test certificates end with a 256-byte signature.
  for (const x of [host, client]) assert.equal(x.publicKey.asymmetricKeyDetails.modulusLength, 2048)
  const nonce = randomBytes(16)
  const reply = await pair({ clientchallenge: encrypt(nonce) })
  const block = crypt(bytes(reply, 'challengeresponse'), createDecipheriv)
  const secret = randomBytes(16)
  const proof = hash(block.subarray(32), client.raw.subarray(-256), secret)
  const confirmation = await pair({ serverchallengeresp: encrypt(proof) })
  const token = bytes(confirmation, 'pairingsecret')
  assert(verify('sha256', token.subarray(0, 16), host.publicKey, token.subarray(16)))
  if (!hash(nonce, host.raw.subarray(-256), token.subarray(0, 16)).equals(block.subarray(0, 32))) return false
  const signed = Buffer.concat([secret, sign('sha256', secret, key)])
  const result = await pair({ clientpairingsecret: signed.toString('hex') })
  assert.equal(field(result, 'paired'), '1')
  server = host
  return authorized()
}
try {
  if (win) {
    for (const file of ['sunshine.exe', 'zlib1.dll', 'assets']) cpSync(join(source, file), join(sandbox, file), { recursive: true })
  }
  const config = join(sandbox, win ? 'config' : 'lighten012-sunshine')
  mkdirSync(config)
  writeFileSync(join(config, 'sunshine.conf'), 'port = ' + port +
    '\nbind_address = 127.0.0.1\ncontroller = disabled\ndd_configuration_option = disabled\nencoder = software\n')
  execFileSync(process.env.OPENSSL_BIN || 'openssl', ['req', '-newkey', 'rsa:2048', '-nodes', '-x509', '-sha256',
    '-subj', '/CN=LightenLoopback', '-days', '1', '-keyout', keyPath, '-out', certPath], { ...opts, stdio: 'ignore' })
  cert = readFileSync(certPath)
  key = readFileSync(keyPath)
  await start()
  if (!win) {
    const log = readFileSync(join(config, 'sunshine.log'), 'utf8')
    assert(log.includes('Detected display:') && log.includes('Found H.264 encoder:'), 'X11 or H.264 probe failed')
  }
  assert(!desktop().configured)
  await connect(null)
  assert.match(await http('/pair', { phrase: 'getservercert' }), /status_code="400"/)
  assert.match(await http('/pair', { phrase: 'pairchallenge' }), /status_code="403"/)
  assert(desktop(pass).ok)
  await sleep(1100)
  assert.equal(await connect('wrong password'), false)
  assert.equal(desktop().clients, 0)
  assert.equal(await connect(pass), true)
  assert.equal(desktop().clients, 1)
  const original = field(await http('/serverinfo'), 'uniqueid')
  await stop()
  assert.equal(await start(), original)
  assert.equal(await authorized(), true)
  assert(desktop(randomBytes(24).toString('hex')).ok)
  await sleep(1100)
  assert.equal(desktop().clients, 0)
  assert.equal(await authorized(), false)
  console.log('PASS: locked by default, no PIN, wrong password, retry, mTLS, restart, revocation')
} catch (error) {
  if (!win) {
    try {
      const log = readFileSync(join(sandbox, 'lighten012-sunshine', 'sunshine.log'), 'utf8')
      console.error(log.split('\n').filter(line => /Error:|Fatal:|Detected display:|encoder:/.test(line)).slice(-20).join('\n'))
    } catch { /* the process may have stopped before logging */ }
  }
  throw error
} finally {
  await stop()
  rmSync(sandbox, { recursive: true, force: true, maxRetries: 5 })
}

'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { createHost, locateServer, validPassword, readResponse, privateAddresses, callServer } = require('../electron/host.cjs')

test('exact password limits count UTF-8 bytes and forbid extra input lines', () => {
  for (const value of ['', undefined, null, 42, '1234567', 'A'.repeat(129), '密'.repeat(43),
    'abcdefg\nh', '\rabcdefgh', 'abcdefgh\0', 'abcdefgh\ud800']) {
    assert.equal(validPassword(value), false)
  }
  for (const value of ['  1234  ', 'A'.repeat(128), '🔐测试', '密'.repeat(42) + 'ab']) {
    assert.equal(validPassword(value), true)
  }
})

test('registered host selection is not redirected by a packaged environment variable', () => {
  const override = path.resolve('untrusted.exe')
  assert.equal(locateServer({ packaged: false, override }), override)
  assert.notEqual(locateServer({ packaged: true, exe: process.execPath, override }), override)
})

test('parser accepts a single versioned protocol line only', () => {
  assert.deepEqual(readResponse('log\r\nLIGHTEN012 {"configured":false,"clients":0}\r\n'),
    { configured: false, clients: 0 })
  for (const invalid of ['', '{"ok":true}', 'error LIGHTEN012 {}', 'LIGHTEN012 bad', 'LIGHTEN012 {}\nLIGHTEN012 {}']) {
    assert.throws(() => readResponse(invalid))
  }
})

test('only RFC 1918 IPv4 addresses are offered once', () => {
  const ips = ['10.2.3.4', '192.168.0.1', '172.16.0.1', '172.31.0.2', '172.32.0.2',
    '172.15.255.1', '127.0.0.1', '169.254.1.1', '8.8.8.8', '192.168.0.1']
  const interfaces = {
    lan: ips.map(address => ({ address, family: 'IPv4', internal: false })),
    loop: [{ address: '10.0.0.3', internal: true, family: 'IPv4' }]
  }
  assert.deepEqual(privateAddresses(interfaces), ips.slice(0, 4))
})

test('preview cannot invoke a host or local service', async () => {
  let calls = 0
  const unsupported = () => { calls++; throw new Error('should not run') }
  const host = createHost({ preview: true, executable: 'test', invoke: unsupported, probe: unsupported })
  assert.equal((await host.status()).preview, true)
  assert.equal((await host.status()).configured, false)
  assert.deepEqual(await host.save('DEMO-ONLY'), { ok: true })
  assert.equal((await host.status()).configured, true)
  assert.equal((await host.save('DEMO-ONLY')).reason, 'confirmation')
  assert.deepEqual(await host.save('DEMO-ONLY', true), { ok: true })
  assert.equal(calls, 0)
})

test('no password is sent to a missing or incompatible backend', async () => {
  const absent = createHost({})
  assert.equal((await absent.status()).available, false)
  assert.equal((await absent.save('DEMO-ONLY')).ok, false)
  const calls = []
  const wrong = createHost({
    executable: 'wrong', invoke: async (_, input) => { calls.push(input); return { clients: 0 } }
  })
  assert.equal((await wrong.save('DEMO-ONLY')).ok, false)
  assert.deepEqual(calls, [undefined])
})

test('rotation is explicit, preserves password whitespace and rejects concurrent writes', async () => {
  const calls = []
  const host = createHost({
    executable: 'fake', probe: async () => true,
    invoke: async (_, input) => {
      if (input === undefined) return { configured: true, clients: 2, secret: 'never leave main' }
      calls.push(input)
      return { ok: true }
    }
  })
  const state = await host.status()
  assert.equal(state.secret, undefined)
  assert.equal(state.running, true)
  assert.equal(state.clients, 2)
  assert.equal((await host.save('DEMO-ONLY')).reason, 'confirmation')
  assert.equal((await host.save('DEMO-ONLY', 'true')).reason, 'confirmation')
  const pending = host.save('  示 范 test  ', true)
  assert.equal((await host.save('DEMO-ONLY', true)).reason, 'busy')
  assert.deepEqual(await pending, { ok: true })
  assert.deepEqual(calls, ['  示 范 test  '])
})

test('unavailable executable never leaks raw subprocess errors', async () => {
  const missing = path.join(__dirname, 'missing', 'sunshine')
  await assert.rejects(callServer(missing), { message: 'host unavailable' })
  const host = createHost({ executable: missing })
  assert.equal((await host.status()).available, false)
})

test('on Unix, the spawned process receives exact bytes and one LF on stdin only', {
  skip: process.platform === 'win32'
}, async () => {
  const fs = require('node:fs')
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sunshine-desktop-'))
  const stub = path.join(dir, 'test host')
  try {
    fs.writeFileSync(stub, fs.readFileSync(path.join(__dirname, 'example-host.sh'), 'utf8').replaceAll('\r\n', '\n'), { mode: 0o700 })
    const result = await callServer(stub, ' 演示 $!* ')
    assert.deepEqual(result, { ok: true })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

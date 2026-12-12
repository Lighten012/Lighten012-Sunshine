'use strict'
const { spawn } = require('node:child_process')
const { existsSync } = require('node:fs')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')

function locateServer({ packaged, exe, platform = process.platform, override }) {
  if (!packaged && override && path.isAbsolute(override)) return override
  const candidates = platform === 'win32'
    ? [path.join(path.dirname(exe), 'sunshine.exe'), path.resolve(path.dirname(exe), '..', 'sunshine.exe')]
    : ['/usr/lib/lighten012-sunshine/sunshine', '/usr/local/bin/sunshine', '/usr/bin/sunshine']
  return candidates.find(file => existsSync(file))
}

function validPassword(value) {
  if (typeof value !== 'string' || /[\r\n\0]/u.test(value) || !value.isWellFormed()) return false
  const size = Buffer.byteLength(value, 'utf8')
  return size >= 8 && size <= 128
}

function readResponse(output) {
  const lines = output.split(/\r?\n/).filter(line => line.startsWith('LIGHTEN012 '))
  if (lines.length !== 1) throw new Error('invalid response')
  return JSON.parse(lines[0].slice('LIGHTEN012 '.length))
}

// A fixed command with one optional stdin line. No shell, password argument,
// output forwarded to the renderer or logging of host diagnostics.
function callServer(executable, password) {
  const writing = password !== undefined
  if (writing && !validPassword(password)) throw new Error('invalid password')
  return new Promise((resolve, reject) => {
    const proc = spawn(executable, [writing ? '--lighten-password' : '--lighten-status'], {
      shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
      timeout: 10000, cwd: path.dirname(executable)
    })
    let output = ''
    let failed = false
    const fail = () => {
      failed = true
      reject(new Error('host unavailable'))
    }
    proc.once('error', fail)
    proc.stdin.once('error', fail)
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', chunk => {
      if (failed) return
      if (output.length + chunk.length > 65536) {
        fail()
        proc.kill()
        return
      }
      output += chunk
    })
    proc.once('close', code => {
      if (code !== 0 || failed) return fail()
      try { resolve(readResponse(output)) } catch { fail() }
    })
    proc.stdin.end(writing ? password + '\n' : '', 'utf8')
  })
}

function probeService() {
  return new Promise(resolve => {
    const socket = net.createConnection({ host: '127.0.0.1', port: 47989 })
    function finish(online) {
      socket.destroy()
      resolve(online)
    }
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
    socket.setTimeout(850, () => finish(false))
  })
}

function privateAddresses(interfaces = os.networkInterfaces()) {
  return [...new Set(Object.values(interfaces).flat().filter(item =>
    item && !item.internal && item.family === 'IPv4' &&
    /^(?:10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address)
  ).map(item => item.address))]
}

function createHost({ executable, preview = false, invoke = callServer, probe = probeService }) {
  let busy = false
  let demoConfigured = false
  async function getState() {
    if (preview) return { configured: demoConfigured, clients: 0, running: true }
    if (!executable) throw new Error('missing host')
    const state = await invoke(executable)
    if (typeof state?.configured !== 'boolean' || !Number.isSafeInteger(state.clients) || state.clients < 0) {
      throw new Error('invalid response')
    }
    const running = typeof state.running === 'boolean' ? state.running : await probe()
    return { configured: state.configured, clients: state.clients, running }
  }
  return {
    async status() {
      const base = preview
        ? { preview: true, hostname: 'Sunshine-PC', addresses: ['192.0.2.12'] }
        : { preview: false, hostname: os.hostname(), addresses: privateAddresses() }
      try { return { ...base, ...await getState(), available: true } }
      catch { return { ...base, available: false, reason: executable ? 'unavailable' : 'missing' } }
    },
    async save(password, confirmRotation = false) {
      if (!validPassword(password)) return { ok: false, reason: 'invalid' }
      if (busy) return { ok: false, reason: 'busy' }
      busy = true
      try {
        // Check the fork-specific response before sending a secret on stdin.
        const current = await getState()
        if ((current.configured || current.clients > 0) && confirmRotation !== true) {
          return { ok: false, reason: 'confirmation' }
        }
        if (preview) demoConfigured = true
        else if ((await invoke(executable, password))?.ok !== true) throw new Error('write failed')
        return { ok: true }
      } catch { return { ok: false, reason: 'write' } }
      finally { busy = false }
    }
  }
}

module.exports = { createHost, locateServer, validPassword, readResponse, privateAddresses, callServer }

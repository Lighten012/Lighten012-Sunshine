'use strict'
const { app, BrowserWindow, clipboard, ipcMain, Menu, protocol, session, screen } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const { createHost, locateServer } = require('./host.cjs')

if (process.platform === 'linux') app.commandLine.appendSwitch('ozone-platform', 'x11')

const origin = 'sunshine://desktop/'
const preview = !app.isPackaged && process.argv.includes('--preview')
const host = createHost({
  preview,
  executable: preview ? undefined : locateServer({
    packaged: app.isPackaged, exe: process.execPath, override: process.env.LIGHTEN_SUNSHINE_BIN
  })
})
protocol.registerSchemesAsPrivileged([
  { scheme: 'sunshine', privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

let window
async function loadAsset(request) {
  const { host, pathname } = new URL(request.url)
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
  const name = pathname === '/' ? 'index.html' : pathname.slice(1)
  if (host !== 'desktop' || (name !== 'index.html' && !/^assets\/[\w.-]+\.(?:css|js|svg)$/.test(name))) {
    return new Response(null, { status: 404 })
  }
  try {
    const data = await fs.readFile(path.join(__dirname, '..', 'dist', name))
    return new Response(data, { headers: {
      'Content-Type': types[path.extname(name)] + '; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff'
    } })
  } catch { return new Response(null, { status: 404 }) }
}

function handle(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    if (window.isDestroyed() || event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== origin) {
      throw new Error('Untrusted sender')
    }
    return handler(...args)
  })
}

async function open() {
  const local = session.fromPartition('sunshine-control', { cache: false })
  local.setPermissionRequestHandler((_contents, _permission, respond) => respond(false))
  local.setPermissionCheckHandler(() => false)
  local.protocol.handle('sunshine', loadAsset)
  local.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (_details, callback) => callback({ cancel: true }))
  Menu.setApplicationMenu(null)
  const area = screen.getPrimaryDisplay().workAreaSize
  window = new BrowserWindow({
    title: 'Lighten012-Sunshine',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    width: Math.min(528, area.width), height: Math.min(618, area.height),
    minWidth: Math.min(410, area.width), minHeight: Math.min(460, area.height),
    frame: false, maximizable: false, fullscreenable: false, show: false, backgroundColor: '#fffaf3',
    webPreferences: {
      session: local, preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false,
      contextIsolation: true, sandbox: true, webSecurity: true, devTools: false, spellcheck: false
    }
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.webContents.on('will-attach-webview', event => event.preventDefault())
  handle('host:status', () => host.status())
  handle('host:save', (password, confirmRotation) => host.save(password, confirmRotation))
  handle('host:copy-address', async address => {
    if (typeof address !== 'string' || !(await host.status()).addresses.includes(address)) return false
    clipboard.writeText(address)
    return true
  })
  handle('window:minimize', () => window.minimize())
  handle('window:close', () => window.close())
  window.once('ready-to-show', () => window.show())
  await window.loadURL(origin)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (!window || window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  })
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(open).catch(() => app.exit(1))
}

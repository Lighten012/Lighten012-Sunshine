'use strict'
// Run the compiled Vue UI in the application's real sandbox and IPC bridge.
// The main process must be operating in preview mode before any input is sent.
const { app } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')

if (app.isPackaged || !process.argv.includes('--preview')) throw new Error('Preview only')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lighten-ui-test-'))
app.setPath('userData', profile)
app.once('quit', () => {
  try { fs.rmSync(profile, { recursive: true, force: true }) } catch { /* Windows may retain a lock until exit */ }
})
const timeout = setTimeout(() => {
  console.error('UI test timed out')
  app.exit(1)
}, 20000)

async function test(window) {
  const web = window.webContents
  const evaluate = source => web.executeJavaScript(source)
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const waitFor = async expression => {
    for (let i = 0; i < 80; ++i) {
      if (await evaluate(expression)) return
      await delay(50)
    }
    assert.fail('UI state not reached: ' + expression)
  }
  const set = (selector, value) => evaluate(`(() => {
    const field = document.querySelector(${JSON.stringify(selector)})
    field.value = ${JSON.stringify(value)}
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  async function screenshot(name) {
    if (!process.env.LIGHTEN_TEST_SCREENSHOTS) return
    await delay(180)
    const image = await web.capturePage()
    fs.writeFileSync(path.join(process.env.LIGHTEN_TEST_SCREENSHOTS, name + '.png'), image.toPNG())
  }

  await waitFor("document.querySelector('.tag')?.textContent === '本地演示'")
  assert.equal(await evaluate('window.sunshine.status().then(s => s.preview)'), true)
  assert.equal(await evaluate("typeof process === 'undefined' && typeof require === 'undefined'"), true)
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
  await screenshot('setup')
  await click('.primary')
  await waitFor("document.activeElement.id === 'password' && document.querySelector('#error').textContent.includes('UTF-8')")
  await set('#password', ' 演示 🔑 ')
  await click('.field button')
  assert.equal(await evaluate("document.querySelector('#password').type"), 'text')
  await click('.field button')
  await set('#confirm', 'mismatch')
  await click('.primary')
  await waitFor("document.activeElement.id === 'confirm' && document.querySelector('#error').textContent.includes('不一致')")
  await screenshot('invalid')
  await set('#confirm', ' 演示 🔑 ')
  await click('.primary')
  await waitFor("document.querySelector('.summary h2')?.textContent === '已设置连接密码'")
  await screenshot('saved')
  await click('.summary .secondary')
  await waitFor("document.querySelector('.warning') && document.activeElement.id === 'password'")
  assert.equal(await evaluate("document.querySelector('#password').value"), '')
  await screenshot('rotate')
  await click('.actions .secondary')
  await waitFor("!!document.querySelector('.summary')")
  await click('.summary .secondary')
  await set('#password', 'demo-only-update')
  await set('#confirm', 'demo-only-update')
  await click('.primary')
  await waitFor("!!document.querySelector('.summary')")
  console.log('Preview passed: initial form, validation, visibility, save, cancel, rotation')
}

app.once('browser-window-created', (_event, window) => {
  window.webContents.once('did-finish-load', async () => {
    let result = 0
    try { await test(window) } catch (err) { console.error(err); result = 1 }
    clearTimeout(timeout)
    app.exit(result)
  })
})
require('../electron/main.cjs')

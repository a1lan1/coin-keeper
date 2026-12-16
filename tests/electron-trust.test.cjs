const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { createRendererTrust } = require('../electron/trust.cjs')

function trustedEvent(indexUrl, overrides = {}) {
  const { frameId = 7, mainFrameId = 7, senderUrl = indexUrl, frameUrl = indexUrl } = overrides
  return {
    senderFrame: { frameTreeNodeId: frameId, url: frameUrl },
    sender: {
      mainFrame: { frameTreeNodeId: mainFrameId },
      getURL: () => senderUrl,
    },
  }
}

test('trusts only the local Vite dev origin and the packaged index file', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'coin-keeper-trust-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  const distDir = path.join(root, 'dist')
  fs.mkdirSync(distDir)
  const indexPath = path.join(distDir, 'index.html')
  fs.writeFileSync(indexPath, '<html></html>')
  const indexUrl = pathToFileURL(indexPath).href
  const trust = createRendererTrust({ indexPath })

  assert.equal(trust.isTrustedRendererUrl('http://127.0.0.1:5173/'), true)
  assert.equal(trust.isTrustedRendererUrl('http://127.0.0.1:5173/#/transactions'), true)
  assert.equal(trust.isTrustedRendererUrl('http://localhost:5173/'), false)
  assert.equal(trust.isTrustedRendererUrl(`${indexUrl}#/settings`), true)
  assert.equal(trust.isTrustedRendererUrl(pathToFileURL(path.join(root, 'other.html')).href), false)
  assert.equal(trust.isTrustedRendererUrl('data:text/html,<h1>unsafe</h1>'), false)
  assert.equal(trust.isTrustedRendererUrl('not a url'), false)
})

test('resolves symlinked packaged paths to the same trusted index', (t) => {
  const realRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'coin-keeper-real-'))
  const aliasRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'coin-keeper-alias-'))
  t.after(() => {
    fs.rmSync(realRoot, { recursive: true, force: true })
    fs.rmSync(aliasRoot, { recursive: true, force: true })
  })

  fs.mkdirSync(path.join(realRoot, 'dist'))
  const realIndex = path.join(realRoot, 'dist/index.html')
  fs.writeFileSync(realIndex, '<html></html>')
  const aliasIndex = path.join(aliasRoot, 'dist/index.html')
  fs.symlinkSync(realRoot, path.join(aliasRoot, 'app'), 'dir')

  const trust = createRendererTrust({ indexPath: path.join(aliasRoot, 'app/dist/index.html') })
  assert.equal(trust.isTrustedRendererUrl(pathToFileURL(realIndex).href), true)
  assert.equal(trust.isTrustedRendererUrl(pathToFileURL(aliasIndex).href), false)
})

test('accepts IPC only from the trusted main frame', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'coin-keeper-ipc-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  const indexPath = path.join(root, 'index.html')
  fs.writeFileSync(indexPath, '<html></html>')
  const indexUrl = pathToFileURL(indexPath).href
  const trust = createRendererTrust({ indexPath })

  assert.equal(trust.isTrustedIpcSender(trustedEvent(indexUrl)), true)
  assert.equal(trust.isTrustedIpcSender(trustedEvent(indexUrl, { frameId: 8 })), false)
  assert.equal(trust.isTrustedIpcSender(trustedEvent(indexUrl, { frameUrl: 'file:///tmp/evil.html' })), false)
  assert.equal(trust.isTrustedIpcSender(trustedEvent(indexUrl, { senderUrl: 'file:///tmp/evil.html' })), false)
  assert.equal(trust.isTrustedIpcSender({ senderFrame: null, sender: { mainFrame: { frameTreeNodeId: 7 } } }), false)
  assert.equal(trust.isTrustedIpcSender(null), false)
})

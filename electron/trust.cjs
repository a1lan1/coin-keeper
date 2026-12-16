'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { fileURLToPath } = require('node:url')

const DEFAULT_DEV_ORIGIN = 'http://127.0.0.1:5173'
const DEFAULT_INDEX_PATH = path.resolve(__dirname, '../dist/index.html')

function createRendererTrust(options = {}) {
  const {
    indexPath = DEFAULT_INDEX_PATH,
    devOrigin = DEFAULT_DEV_ORIGIN,
    realpath = (filePath) => fs.realpathSync(filePath),
  } = options
  const expectedPath = path.resolve(indexPath)

  const canonicalPath = (filePath) => {
    try {
      return realpath(filePath)
    } catch {
      return path.resolve(filePath)
    }
  }

  function isTrustedRendererUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || !rawUrl) return false

    try {
      const url = new URL(rawUrl)
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        return url.origin === devOrigin && url.pathname === '/'
      }
      if (url.protocol !== 'file:') return false

      let actualPath
      try {
        actualPath = path.resolve(fileURLToPath(url))
      } catch {
        return false
      }

      return actualPath === expectedPath || canonicalPath(actualPath) === canonicalPath(expectedPath)
    } catch {
      return false
    }
  }

  function isTrustedIpcSender(event) {
    if (!event || !event.sender) return false

    let frame
    let mainFrame
    try {
      frame = event.senderFrame
      mainFrame = event.sender.mainFrame
    } catch {
      return false
    }
    if (!frame || !mainFrame) return false
    if (!Number.isInteger(frame.frameTreeNodeId)) return false
    if (frame.frameTreeNodeId !== mainFrame.frameTreeNodeId) return false
    if (!isTrustedRendererUrl(frame.url)) return false

    const senderUrl = typeof event.sender.getURL === 'function' ? event.sender.getURL() : undefined
    return !senderUrl || isTrustedRendererUrl(senderUrl)
  }

  return { isTrustedRendererUrl, isTrustedIpcSender }
}

module.exports = { createRendererTrust, DEFAULT_DEV_ORIGIN, DEFAULT_INDEX_PATH }

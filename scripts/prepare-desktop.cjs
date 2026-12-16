const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const appDir = path.join(root, 'release-app')
const rootPackage = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))

fs.rmSync(appDir, { recursive: true, force: true })
fs.mkdirSync(path.join(appDir, 'electron'), { recursive: true })
fs.mkdirSync(path.join(appDir, 'packages', 'domain'), { recursive: true })
fs.mkdirSync(path.join(appDir, 'assets'), { recursive: true })

fs.cpSync(path.join(root, 'dist'), path.join(appDir, 'dist'), { recursive: true })
fs.copyFileSync(path.join(root, 'electron', 'main.cjs'), path.join(appDir, 'electron', 'main.cjs'))
fs.copyFileSync(path.join(root, 'electron', 'preload.cjs'), path.join(appDir, 'electron', 'preload.cjs'))
fs.copyFileSync(path.join(root, 'electron', 'trust.cjs'), path.join(appDir, 'electron', 'trust.cjs'))
fs.copyFileSync(path.join(root, 'electron', 'validation.cjs'), path.join(appDir, 'electron', 'validation.cjs'))
fs.copyFileSync(path.join(root, 'assets', 'coin-keeper.icns'), path.join(appDir, 'assets', 'coin-keeper.icns'))
fs.copyFileSync(path.join(root, 'packages', 'domain', 'default-categories.json'), path.join(appDir, 'packages', 'domain', 'default-categories.json'))
fs.copyFileSync(path.join(root, '.yarnrc.yml'), path.join(appDir, '.yarnrc.yml'))
fs.writeFileSync(path.join(appDir, 'yarn.lock'), '')

const packageJson = {
  name: 'coin-keeper-desktop',
  version: rootPackage.version,
  private: true,
  description: 'Coin Keeper offline-first desktop application',
  packageManager: rootPackage.packageManager,
  engines: rootPackage.engines,
  main: 'electron/main.cjs',
  dependencies: {
    'better-sqlite3': rootPackage.devDependencies['better-sqlite3'],
  },
  devDependencies: {
    electron: rootPackage.devDependencies.electron,
    '@electron/rebuild': rootPackage.devDependencies['@electron/rebuild'],
  },
  build: {
    appId: 'com.coinkeeper.app',
    productName: 'Coin Keeper',
    directories: { output: '../release' },
    npmRebuild: true,
    nodeGypRebuild: false,
    files: ['dist/**/*', 'electron/**/*', 'packages/domain/default-categories.json', 'package.json', 'node_modules/**/*'],
    mac: {
      target: ['dmg', 'zip'],
      icon: 'assets/coin-keeper.icns',
      category: 'public.app-category.finance',
      minimumSystemVersion: '13.0',
      // The unsigned preview build intentionally skips Developer ID signing.
      // Release distribution should remove this and configure signing + notarization.
      identity: null,
      hardenedRuntime: false,
    },
    asarUnpack: ['**/*.node', '**/node_modules/better-sqlite3/**/*'],
  },
}

fs.writeFileSync(path.join(appDir, 'package.json'), `${JSON.stringify(packageJson, null, 2)}\n`)
console.log(`Prepared isolated Electron app at ${appDir}`)

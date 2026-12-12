// One command for a fast local run: builds the web app once (if needed), then starts the API and the web app
// in production mode. Production mode serves pre-built pages, so nothing is compiled while you click around.
import { spawn, spawnSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const frontend = path.join(root, 'frontend')
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

if (!fs.existsSync(path.join(frontend, 'node_modules'))) {
  console.log('Installing web app packages (first run only)...')
  if (spawnSync(npm, ['install'], { cwd: frontend, stdio: 'inherit', shell: true }).status !== 0) process.exit(1)
}
if (!fs.existsSync(path.join(frontend, '.next', 'BUILD_ID')) || process.argv.includes('--rebuild')) {
  console.log('Building the web app (about a minute, first run only)...')
  if (spawnSync(npm, ['run', 'build'], { cwd: frontend, stdio: 'inherit', shell: true }).status !== 0) process.exit(1)
}

const children = [
  spawn(process.execPath, [path.join(root, 'backend', 'scripts', 'local-server.js')], { cwd: root, stdio: 'inherit' }),
  spawn(npm, ['run', 'start'], { cwd: frontend, stdio: 'inherit', shell: true }),
]
const stop = () => children.forEach((c) => c.kill())
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
children.forEach((c) => c.on('exit', (code) => { stop(); process.exit(code ?? 0) }))
console.log('\nPocketwise is starting. Open http://localhost:3000 when the API says "server_started".')

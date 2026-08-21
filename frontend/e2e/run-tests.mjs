import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const HOST = '127.0.0.1'
const PORT = '4317'
const ORIGIN = `http://${HOST}:${PORT}`
const frontendRoot = resolve('.')
const backendRoot = resolve('../backend')
const databasePath = resolve('test-results/e2e.sqlite')
const backendEntry = resolve(backendRoot, 'dist/server.js')
const playwrightCli = resolve('node_modules/@playwright/test/cli.js')

const server = spawn(process.execPath, [backendEntry], {
  cwd: backendRoot,
  env: {
    ...process.env,
    NODE_ENV: 'development',
    HOST,
    PORT,
    APP_ORIGIN: ORIGIN,
    DATABASE_PATH: databasePath,
    INITIAL_ACCESS_CODE: 'family test access code',
    LOG_LEVEL: 'silent',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})

let serverError = ''
server.stderr.setEncoding('utf8')
server.stderr.on('data', (chunk) => {
  serverError += chunk
})

function serverHasExited() {
  return server.exitCode !== null || server.signalCode !== null
}

async function waitForServer() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (serverHasExited()) {
      throw new Error(serverError.trim() || 'The E2E server stopped during startup.')
    }

    try {
      const response = await fetch(`${ORIGIN}/api/health`)
      if (response.ok) return
    } catch {
      // The server is still migrating or initializing the disposable database.
    }
    await delay(250)
  }

  throw new Error('The E2E server did not become ready within 30 seconds.')
}

async function stopServer() {
  if (serverHasExited()) return

  server.kill('SIGTERM')
  await Promise.race([once(server, 'exit'), delay(5_000)])
  if (!serverHasExited()) {
    server.kill('SIGKILL')
    await once(server, 'exit')
  }
}

try {
  await waitForServer()
  const playwright = spawn(
    process.execPath,
    [playwrightCli, 'test', ...process.argv.slice(2)],
    {
      cwd: frontendRoot,
      env: process.env,
      stdio: 'inherit',
    },
  )
  const [exitCode] = await once(playwright, 'exit')
  process.exitCode = typeof exitCode === 'number' ? exitCode : 1
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
} finally {
  await stopServer()
}

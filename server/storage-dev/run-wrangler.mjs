import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const configDirectory = resolve('.wrangler/config')
const wranglerEntry = resolve('node_modules/wrangler/bin/wrangler.js')

const child = spawn(
  process.execPath,
  [wranglerEntry, 'dev', '--config', 'wrangler.storage.jsonc', '--ip', '127.0.0.1'],
  {
    env: {
      ...process.env,
      XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME ?? configDirectory,
      WRANGLER_SEND_METRICS: process.env.WRANGLER_SEND_METRICS ?? 'false',
    },
    stdio: 'inherit',
  },
)

child.on('error', (error) => {
  console.error('Could not start Wrangler:', error.message)
  process.exitCode = 1
})

child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0)
})

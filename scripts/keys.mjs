// Makes .dev.vars with fresh keys for this computer, and adds only what is missing. Live keys are made separately and kept in Cloudflare.
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const old = existsSync('.dev.vars') ? readFileSync('.dev.vars', 'utf8') : '', make = { DATA_KEY: [32, 'base64'], PEPPER: [32, 'base64'], SETUP_KEY: [9, 'base64url'], OMR_KEY: [24, 'base64url'] }
const missing = Object.entries(make).filter(([k]) => !new RegExp(`^${k}=.+`, 'm').test(old))
if (missing.length) {
  writeFileSync('.dev.vars', (old && !old.endsWith('\n') ? old + '\n' : old) + missing.map(([k, [n, how]]) => `${k}=${randomBytes(n).toString(how)}\n`).join(''))
  console.log(`Added to .dev.vars: ${missing.map(m => m[0]).join(', ')}. Do not share this file or put it on GitHub.`)
}

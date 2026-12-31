// Makes .dev.vars with fresh keys for this computer. Live keys are made separately and kept in Cloudflare.
import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
if (existsSync('.dev.vars')) { console.log('.dev.vars is already there. Nothing changed.'); process.exit() }
const k = () => randomBytes(32).toString('base64')
writeFileSync('.dev.vars', `DATA_KEY=${k()}\nPEPPER=${k()}\nSETUP_KEY=${randomBytes(9).toString('base64url')}\n`)
console.log('Made .dev.vars. Do not share it or put it on GitHub.')

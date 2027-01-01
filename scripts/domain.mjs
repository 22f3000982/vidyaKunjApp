// npm run domain app.example.in : remembers the address. The next "npm run live" puts the app on it.
import { rmSync, writeFileSync } from 'node:fs'
const d = (process.argv[2] ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
if (d === 'hatao') { rmSync('.live-domain', { force: true }); console.log('Domain hata diya. Ab "npm run live" chalao, purana workers.dev link phir chalega.') }
else if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(d) || d.endsWith('.workers.dev')) { console.error('Aise likho: npm run domain app.vidyakunj.in'); process.exit(1) }
else { writeFileSync('.live-domain', d + '\n'); console.log(`Yaad rakh liya: ${d}\nDomain isi Cloudflare account mein juda hona chahiye jisme app hai. Ab "npm run live" chalao.`) }

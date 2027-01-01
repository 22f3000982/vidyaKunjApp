import { useState } from 'react'
import { today } from '../../shared/rules.ts'
import { api, useData } from '../api.ts'
import { useT } from '../lang.tsx'
import { Bones, Button, Confirm, Dialog, Failed, Field, Form, Head, Section, Tag, useSave, useToast } from '../ui/kit.tsx'

type State = { last: { at: string; parts: number; rows: number; where: string[]; error?: string } | null; drive: boolean; r2: boolean }
const SCRIPT = (key: string) => `// Vidya Kunj backup. Saves the nightly copy in your own Drive.
const KEY = '${key}', FOLDER = 'Vidya Kunj Backup';
function doPost(e) {
  const out = t => ContentService.createTextOutput(t), all = e.postData.contents, a = all.indexOf('\\n'), b = all.indexOf('\\n', a + 1);
  if (all.slice(0, a) !== KEY) return out('no');
  const name = all.slice(a + 1, b), found = DriveApp.getFoldersByName(FOLDER), box = found.hasNext() ? found.next() : DriveApp.createFolder(FOLDER);
  if (name === 'test') return out('ok');
  const same = box.getFilesByName(name); while (same.hasNext()) same.next().setTrashed(true);
  box.createFile(name, all.slice(b + 1), 'text/plain');
  // Sixty days are kept, and the first day of every month for ever.
  const old = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10), files = box.getFiles();
  while (files.hasNext()) { const f = files.next(), n = f.getName(); if (/^\\d{4}-\\d\\d-\\d\\d part/.test(n) && n.slice(0, 10) < old && n.slice(8, 10) !== '01') f.setTrashed(true); }
  return out('ok');
}
`
export function Backup() {
  const t = useT(), toast = useToast(), d = useData<State>('/backup'), s = useSave(), [n, setN] = useState(0), [open, setOpen] = useState<'' | 'drive' | 'off'>(''), x = d.data, hi = document.documentElement.lang === 'hi', when = (v: string) => new Date(v).toLocaleString(hi ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }), on = !!x && (x.drive || x.r2)
  const copy = () => s.run(async () => {
    const parts: string[] = []; let at = ''
    do { const r = await fetch('/api/backup/part' + (at ? '?at=' + at : '')); if (!r.ok) throw new Error(); parts.push(await r.text()); at = r.headers.get('x-next') ?? ''; setN(parts.length) } while (at)
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type: 'text/plain' })); a.download = `vidya-kunj-backup-${today()}.vkb`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30_000); setN(0); toast(t('Copy saved on this device', 'कॉपी इस डिवाइस में सेव हुई'))
  })
  if (d.error) return <Failed error={d.error} retry={d.reload} />
  if (!x) return <Bones rows={6} />
  return <><Head title="Backup" sub={t('Only you see this page.', 'यह पेज सिर्फ़ आपको दिखता है।')} />
    <Section title={t('Every night, by itself', 'हर रात, अपने आप')}><div className="grid max-w-xl gap-3"><div>{on ? <Tag tone={x.last?.error ? 'bad' : 'ok'}>{x.last?.error ? t('Did not work last time', 'पिछली बार नहीं हुआ') : t('On', 'चालू')}</Tag> : <Tag tone="warn">{t('Off', 'बंद')}</Tag>}</div>
      {x.last?.at && <p>{t('Last copy', 'आखिरी कॉपी')}: <b>{when(x.last.at)}</b><span className="block text-sm text-mut">{t(`${x.last.rows} lines in ${x.last.parts} files`, `${x.last.parts} फ़ाइलों में ${x.last.rows} लाइनें`)}</span></p>}
      {x.last?.error && <p className="rounded-xl bg-badb px-4 py-3 text-bad">{t('Google Drive did not save the copy. Connect it again.', 'Google Drive में कॉपी सेव नहीं हुई। फिर से जोड़ें।')} <span className="text-sm">({x.last.error})</span></p>}
      <p>{x.drive ? t('At about 3 in the morning a full copy goes into the folder "Vidya Kunj Backup" in your Google Drive. 60 days are kept.', 'रात लगभग 3 बजे पूरी कॉपी आपकी Google Drive के "Vidya Kunj Backup" folder में जाती है। 60 दिन की कॉपी रहती है।') : t('Connect your Google Drive once. Then a full copy of the app goes there every night.', 'अपनी Google Drive एक बार जोड़ें। फिर हर रात ऐप की पूरी कॉपी वहाँ जाएगी।')}</p>
      <div className="flex flex-wrap gap-2"><Button kind={x.drive && !x.last?.error ? 'plain' : 'main'} onClick={() => setOpen('drive')}>{x.drive ? t('Connect again', 'फिर से जोड़ें') : t('Connect Google Drive', 'Google Drive जोड़ें')}</Button>{x.drive && <Button kind="bad" onClick={() => setOpen('off')}>{t('Turn off', 'बंद करें')}</Button>}</div></div></Section>
    <Section title={t('A copy right now', 'अभी एक कॉपी')}><div className="grid max-w-xl gap-3"><p>{t('Saves everything in one file on this phone or computer. Photos and papers are not in it.', 'सारा डेटा एक फ़ाइल में इस फ़ोन या कंप्यूटर में सेव होगा। फोटो और कागज़ इसमें नहीं होते।')}</p><div><Button busy={s.busy} onClick={copy}>{s.busy && n ? t(`Part ${n}…`, `हिस्सा ${n}…`) : t('Save a copy', 'कॉपी सेव करें')}</Button></div><p className="text-sm text-mut">{t('The file has names, mobiles and fees. Do not send it to anyone.', 'फ़ाइल में नाम, मोबाइल और फीस हैं। किसी को न भेजें।')}</p></div></Section>
    <Section title={t('To put a copy back', 'कॉपी वापस डालनी हो तो')}><p className="max-w-xl">{t('It is done on the computer that has the app folder, and it needs the file .live-keys.json. Without that file, old passwords and Aadhaar numbers cannot be read. Keep it in two safe places.', 'यह उस कंप्यूटर से होता है जिसमें ऐप का folder है, और .live-keys.json फ़ाइल चाहिए। उसके बिना पुराने पासवर्ड और आधार नंबर नहीं पढ़े जा सकते। उसे दो सुरक्षित जगह रखें।')}</p></Section>
    {open === 'drive' && <Connect onClose={() => setOpen('')} onDone={d.reload} />}{open === 'off' && <Confirm bad title={t('Stop the nightly copy?', 'रात की कॉपी बंद करें?')} text={t('Copies already in Drive stay there.', 'Drive में पहले से रखी कॉपी रहेंगी।')} yes={t('Turn off', 'बंद करें')} onClose={() => setOpen('')} onYes={async () => { await api('/backup/drive', 'DELETE'); d.reload() }} />}</>
}
function Connect({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const t = useT(), toast = useToast(), s = useSave(), k = useSave(), [url, setUrl] = useState(''), [text, setText] = useState(''), copied = !!text, b = (v: string) => <b className="font-semibold">{v}</b>
  const copy = () => k.run(async () => { const { key } = await api<{ key: string }>('/backup/drive/key', 'POST'); const s = SCRIPT(key); setText(s); try { await navigator.clipboard.writeText(s); toast(t('Script copied', 'Script कॉपी हुई')) } catch { toast(t('Open the script below and copy it', 'नीचे script खोलकर कॉपी करें'), 'bad') } })
  return <Dialog wide title={t('Connect Google Drive', 'Google Drive जोड़ें')} dirty={copied} onClose={onClose}><Form save={s} submit={t('Check and turn on', 'जाँचें और चालू करें')} onSubmit={async () => { if (await s.run(() => api('/backup/drive', 'POST', { url }))) { toast(t('Connected. The first copy is being saved', 'जुड़ गया। पहली कॉपी सेव हो रही है')); onDone(); onClose() } }}>
    <p>{t('Do this on a computer. It takes about 5 minutes, only once.', 'यह कंप्यूटर पर करें। लगभग 5 मिनट लगेंगे, सिर्फ़ एक बार।')}</p>
    <ol className="grid list-decimal gap-3 pl-5">
      <li>{t('Copy the script:', 'Script कॉपी करें:')} <span className="mt-1 block"><Button busy={k.busy} onClick={copy}>{copied ? t('Copied ✓ Copy again', 'कॉपी हुई ✓ फिर कॉपी करें') : t('Copy the script', 'Script कॉपी करें')}</Button></span>{text && <details><summary className="min-h-11 cursor-pointer content-center font-semibold text-blue">{t('See the script', 'Script देखें')}</summary><pre className="max-h-48 overflow-auto rounded-lg bg-soft p-3 text-xs select-all">{text}</pre></details>}</li>
      <li>{t('Open', 'खोलें:')} <a className="font-semibold text-blue" href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">script.google.com</a> {t('with your own Gmail. Remove what is written there and paste the script. Press Save.', 'अपने Gmail से। वहाँ जो लिखा है उसे हटाकर script paste करें और Save दबाएँ।')}</li>
      <li>{t('Press', 'दबाएँ:')} {b('Deploy → New deployment')}. {t('Press the gear and choose', 'गियर दबाकर चुनें:')} {b('Web app')}.</li>
      <li>{b('Execute as: Me')}, {b('Who has access: Anyone')}. {t('Then press', 'फिर दबाएँ')} {b('Deploy')}. {t('Nobody can use it without the secret key inside the script.', 'Script के अंदर की गुप्त key के बिना कोई इसे इस्तेमाल नहीं कर सकता।')}</li>
      <li>{t('Google asks for permission: press Authorize access and choose your Gmail. If it says the app is not verified, press Advanced and go on. It is your own script.', 'Google अनुमति माँगेगा: Authorize access दबाकर अपना Gmail चुनें। "not verified" लिखा आए तो Advanced दबाकर आगे बढ़ें। यह आपकी अपनी script है।')}</li>
      <li>{t('Copy the Web app link that ends with /exec and paste it here.', '/exec पर खत्म होने वाला Web app लिंक कॉपी करके यहाँ डालें।')}</li></ol>
    <Field must label={t('Web app link', 'Web app लिंक')} type="url" autoComplete="off" placeholder="https://script.google.com/macros/s/…/exec" value={url} error={s.errors.url} onChange={v => { s.clear('url'); setUrl(v) }} /></Form></Dialog>
}

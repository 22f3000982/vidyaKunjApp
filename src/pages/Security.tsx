import { useState } from 'react'
import { api } from '../api.ts'
import { useT } from '../lang.tsx'
import type { Me } from '../types.ts'
import { Button, Confirm, Section, useToast } from '../ui/kit.tsx'
import { NewPassword } from './Login.tsx'

/** Password and other devices, for everyone who works here. */
export function Security({ me, onPassword }: { me: Me; onPassword: () => Promise<unknown> }) {
  const t = useT(), toast = useToast(), [ask, setAsk] = useState(false)
  return <div className="grid gap-8">
    <NewPassword me={me} onDone={onPassword} />
    <Section title={t('Other phones and computers', 'दूसरे फ़ोन और कंप्यूटर')}><div className="grid gap-3"><p>{t('Logged in somewhere you no longer use? Log out everywhere except here.', 'किसी ऐसी जगह लॉगिन रह गया जो अब आपकी नहीं? यहाँ छोड़कर सब जगह से लॉग आउट करें।')}</p><div><Button onClick={() => setAsk(true)}>{t('Log out everywhere else', 'बाकी सब जगह से लॉग आउट')}</Button></div></div></Section>
    {ask && <Confirm title={t('Log out everywhere else?', 'बाकी सब जगह से लॉग आउट करें?')} text={t('You stay logged in here.', 'यहाँ आप लॉगिन रहेंगे।')} yes={t('Log out', 'लॉग आउट')} onClose={() => setAsk(false)} onYes={async () => { await api('/others', 'POST'); toast(t('Done', 'हो गया')) }} />}</div>
}

import { useEffect, useRef, useState } from 'react'
import { AIM, type FileKind, LIMITS } from '../../shared/rules.ts'
import { api } from '../api.ts'
import { useT } from '../lang.tsx'
import { Button, Dialog, useSave, useToast } from './kit.tsx'
import { FaceSamples } from './samples.tsx'

const blob = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('no picture')), 'image/jpeg', q))
const picture = async (f: Blob) => createImageBitmap(f, { imageOrientation: 'from-image' })
/** Sharp when made smaller, and white where a PNG is see-through. */
function paint(c: HTMLCanvasElement, from: CanvasImageSource) { const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height) }
/** Lowers quality first, then size, until the picture fits. People should never be told to shrink a photo themselves. */
async function fit(src: HTMLCanvasElement, max: number) {
  let c = src
  for (;;) {
    for (const q of [0.85, 0.75, 0.65, 0.55]) { const b = await blob(c, q); if (b.size <= max) return b }
    const n = document.createElement('canvas'); n.width = Math.round(c.width * 0.8); n.height = Math.round(c.height * 0.8); paint(n, c); c = n
  }
}
const W = 350, H = 450
export function PhotoDialog({ to, onDone, onClose }: { to: string; onDone: () => void; onClose: () => void }) {
  const t = useT(), toast = useToast(), save = useSave(), [img, setImg] = useState<ImageBitmap | null>(null), [cam, setCam] = useState<MediaStream | null>(null), [zoom, setZoom] = useState(1)
  const canvas = useRef<HTMLCanvasElement>(null), video = useRef<HTMLVideoElement>(null), at = useRef({ x: 0, y: 0, z: 1 }), grab = useRef<[number, number] | null>(null)
  useEffect(() => () => cam?.getTracks().forEach(x => x.stop()), [cam])
  useEffect(() => { if (cam && video.current) video.current.srcObject = cam }, [cam])
  const draw = () => { const c = canvas.current; if (!c || !img) return; const p = at.current, k = Math.max(W / img.width, H / img.height) * p.z, w = img.width * k, h = img.height * k; p.x = Math.min(0, Math.max(W - w, p.x)); p.y = Math.min(0, Math.max(H - h, p.y)); c.getContext('2d')!.drawImage(img, p.x, p.y, w, h) }
  useEffect(() => { if (!img) return; const k = Math.max(W / img.width, H / img.height); at.current = { x: (W - img.width * k) / 2, y: (H - img.height * k) / 2, z: 1 }; setZoom(1); draw() }, [img]) // eslint-disable-line
  const take = async (f: Blob) => { try { setImg(await picture(f)); setCam(null) } catch { toast(t('Choose a JPG or PNG picture', 'JPG या PNG तस्वीर चुनें'), 'bad') } }
  const openCam = async () => { try { setImg(null); setCam(await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } } })) } catch { toast(t('The camera did not open. Choose a picture instead', 'कैमरा नहीं खुला। तस्वीर चुनें'), 'bad') } }
  const snap = async () => { const v = video.current!; if (!v.videoWidth) return; const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d')!.drawImage(v, 0, 0); await take(await blob(c, 0.95)) }
  const setZ = (z: number) => { const p = at.current, r = z / p.z; p.x = W / 2 - (W / 2 - p.x) * r; p.y = H / 2 - (H / 2 - p.y) * r; p.z = z; setZoom(z); draw() }
  return <Dialog title={t('Student photo', 'छात्र की फोटो')} onClose={onClose}><div className="grid justify-items-center gap-4">
    <div className="flex flex-wrap justify-center gap-2"><Button kind={img ? 'plain' : 'main'} onClick={openCam}>{t('Open camera', 'कैमरा खोलें')}</Button><label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-line px-4 text-[15px] font-semibold focus-within:outline-3 focus-within:outline-blue hover:bg-soft">{t('Choose from gallery', 'गैलरी से चुनें')}<input type="file" accept="image/*" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) take(f); e.target.value = '' }} /></label></div>
    {cam && <><video ref={video} autoPlay playsInline muted className="max-h-80 w-full -scale-x-100 rounded-xl bg-black" /><Button kind="main" onClick={snap}>{t('Take photo', 'फोटो खींचें')}</Button></>}
    {img && <><canvas ref={canvas} width={W} height={H} aria-label={t('Drag the photo to move it', 'फोटो को खिसकाएँ')} className="w-60 cursor-grab touch-none rounded-xl border border-line active:cursor-grabbing" onPointerDown={e => { grab.current = [e.clientX, e.clientY]; e.currentTarget.setPointerCapture(e.pointerId) }} onPointerUp={() => { grab.current = null }}
      onPointerMove={e => { if (!grab.current) return; const k = W / e.currentTarget.clientWidth; at.current.x += (e.clientX - grab.current[0]) * k; at.current.y += (e.clientY - grab.current[1]) * k; grab.current = [e.clientX, e.clientY]; draw() }} />
      <label className="grid w-60 gap-1 text-sm font-semibold">{t('Zoom', 'ज़ूम')}<input type="range" min="1" max="4" step="0.02" value={zoom} onChange={e => setZ(+e.target.value)} className="h-11 accent-btn" /></label>
      <Button kind="main" busy={save.busy} onClick={async () => { if (await save.run(async () => api(to, 'PUT', await fit(canvas.current!, AIM.photo)))) { toast(t('Photo saved', 'फोटो सेव हुई')); onDone(); onClose() } }}>{t('Use this photo', 'यही फोटो लगाएँ')}</Button></>}
    {!img && !cam && <FaceSamples />}
    {!img && !cam && <p className="text-center text-sm text-mut">{t('The photo is cut to passport size. You can move and zoom it.', 'फोटो passport size में कटेगी। आप उसे खिसका और ज़ूम कर सकते हैं।')}</p>}
  </div></Dialog>
}
/** Aadhaar or marksheet: a photo is made smaller here, a PDF must already be small enough. */
export function PaperButton({ studentId, kind, have, onDone }: { studentId: number; kind: Exclude<FileKind, 'photo'>; have: boolean; onDone: () => void }) {
  const t = useT(), toast = useToast(), save = useSave()
  const send = async (f: File) => {
    if (f.type === 'application/pdf') { if (f.size > LIMITS.pdf) return toast(t(`This PDF is ${Math.round(f.size / 1000)} KB. Keep it under ${LIMITS.pdf / 1000} KB, or add a photo of the paper`, `यह PDF ${Math.round(f.size / 1000)} KB की है। ${LIMITS.pdf / 1000} KB से छोटी रखें, या कागज़ की फोटो डालें`), 'bad') }
    else if (!f.type.startsWith('image/')) return toast(t('Choose a picture or a PDF', 'तस्वीर या PDF चुनें'), 'bad')
    if (await save.run(async () => {
      let b: Blob = f
      if (f.type !== 'application/pdf') { const i = await picture(f), k = Math.min(1, 1600 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * k; c.height = i.height * k; paint(c, i); b = await fit(c, AIM[kind]) }
      await api(`/students/${studentId}/files/${kind}`, 'PUT', b)
    })) { toast(t('Saved', 'सेव हुआ')); onDone() }
  }
  return <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-line px-4 text-[15px] font-semibold focus-within:outline-3 focus-within:outline-blue hover:bg-soft">{save.busy ? t('Saving…', 'सेव हो रहा है…') : have ? t('Change', 'बदलें') : t('Add photo or PDF', 'फोटो या PDF डालें')}<input type="file" accept="image/*,application/pdf" className="sr-only" disabled={save.busy} onChange={e => { const f = e.target.files?.[0]; if (f) send(f); e.target.value = '' }} /></label>
}

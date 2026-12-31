import type { SheetData } from 'write-excel-file/universal-single-thread'

export type Cell = string | number | null
export type Sheet = { name: string; head: string[]; rows: Cell[][]; widths?: number[] }
/** Saves an .xlsx file. The Excel code is only fetched when someone needs it. */
export async function saveExcel(file: string, sheets: Sheet[]) {
  const { default: write } = await import('write-excel-file/universal-single-thread')
  const data = sheets.map(s => ({ sheet: s.name, stickyRowsCount: 1, columns: s.head.map((h, i) => ({ width: s.widths?.[i] ?? Math.max(10, Math.min(34, h.length + 3)) })), data: [s.head.map(value => ({ value, fontWeight: 'bold' as const })), ...s.rows.map(r => r.map(value => value === null || value === '' ? null : { value, type: typeof value === 'number' ? Number : String }))] as SheetData }))
  const url = URL.createObjectURL(await write(data).toBlob()), a = document.createElement('a')
  a.href = url; a.download = file + '.xlsx'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
/** Reads every sheet as rows of text. Dates come out as 2026-12-30. */
export async function readExcel(file: File) {
  const { default: read } = await import('read-excel-file/universal-single-thread')
  return (await read(await file.arrayBuffer())).map(s => ({ name: s.sheet, rows: s.data.map(r => r.map(v => v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim())) }))
}

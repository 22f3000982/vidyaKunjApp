import { describe, expect, it } from 'vitest'
import { alike, matchNames, nameKey, readOmr } from '../shared/names.ts'

const people = (l: string[]) => l.map((n, i) => ({ id: i + 1, no: 101 + i, name: n.split('=')[0], also: n.includes('=') ? [nameKey(n.split('=')[1])] : [] })), run = (s: string[], p: string[]) => matchNames(s, people(p)).map(m => [m.how, m.id])
describe('joining OMR names', () => {
  it('knows capitals, dots and short forms', () => { expect(run(['PRANAV KR. SAXENA', 'tarun kr', 'MD KABIR'], ['Pranav Kumar Saxena', 'Tarun Kumar', 'Mohammad Kabir'])).toEqual([['sure', 1], ['sure', 2], ['sure', 3]]) })
  it('only suggests when the spelling differs', () => { expect(run(['ROUSHNI KUMAR', 'GITIKA ARORA', 'BHAWNA KUMARI'], ['Roshni Kumar', 'Geetika Arora', 'Bhavna Kumari', 'Amit Kumar'])).toEqual([['maybe', 1], ['maybe', 2], ['maybe', 3]]) })
  it('never guesses between two of the same name', () => { expect(run(['Rahul Kumar'], ['Rahul Kumar', 'Rahul Kumar'])[0]).toEqual(['ask', null]); expect(run(['Rahul Kumar', 'RAHUL KUMAR'], ['Rahul Kumar', 'Sonu Singh']).every(m => m[0] !== 'sure')).toBe(true); expect(run([''], ['Rahul Kumar'])[0]).toEqual(['ask', null]) })
  it('is careful when a longer name could be meant', () => { expect(run(['Leela Kumari'], ['Leela Kumari', 'Leela Kumari Sen'])[0][0]).not.toBe('sure'); expect(run(['Leela Kumari', 'LEELA KUMARI SEN'], ['Leela Kumari', 'Leela Kumari Sen'])).toEqual([['sure', 1], ['sure', 2]]); expect(run(['TARA KUMARI PAL', 'TARA KUMARI SEN'], ['Tara Kumari Sen', 'Tara Kumari Pal'])).toEqual([['sure', 2], ['sure', 1]]) })
  it('trusts the written number, unless the name says otherwise', () => { expect(run(['Rahul Kumar 102'], ['Rahul Kumar', 'Rahul Kumar'])).toEqual([['sure', 2]]); expect(run(['Priya Singh 101'], ['Rahul Kumar', 'Sonu Singh'])[0][0]).not.toBe('sure') })
  it('remembers a spelling', () => expect(run(['HIMANSU BAJPAI'], ['Himanshu Bajpai=Himansu Bajpai', 'Himanshu Verma'])).toEqual([['sure', 1]]))
  it('keeps Kumar and Kumari, and different people, apart', () => { expect(alike('Amit Kumar', 'Amita Kumari')).toBeLessThan(0.85); expect(alike('Satish Kumar', 'Girish Kumar')).toBeLessThan(0.78); expect(run(['Kajol Kumari'], ['Meera Kumari', 'Usha Rani'])[0]).toEqual(['ask', null]) })
})
describe('reading the OMR file', () => {
  const sheet = (title: string) => [{ name: 'Answers', rows: [['Student name', 'Marks', 'Q1'], ['x', '1', 'A']] }, { name: 'Result', rows: [['', 'VIDYA KUNJ'], ['', title + ' Result   ·   SOME ROAD'], ['Rank', 'Student name', 'Marks', 'Out of', '%', 'To check'], ['1', 'PRIYA', '71', '80', '0.88', '2'], ['2', '(no name)', '45.25', '80', '0.5', '0'], ['', '', ''], ['', 'Students', '2']] }], B = [{ id: 1, code: 'EM-16', subjects: [{ subject: 'Physics' }] }, { id: 2, code: 'HM-25', subjects: [{ subject: 'Physics' }, { subject: 'Biology' }] }]
  it('finds the batch, subject, date and marks', () => expect(readOmr(sheet('HM 25 BIO EX - 12 28.12.26'), 'a.xlsx', B)).toEqual({ title: 'HM 25 BIO EX - 12 28.12.26', name: 'HM 25 BIO EX - 12', batchId: 2, subject: 'Biology', heldOn: '2026-12-28', outOf: 80, rows: [{ name: 'PRIYA', marks: 71, doubt: 2 }, { name: '', marks: 45.25, doubt: 0 }] }))
  it('leaves empty what the title does not say, and refuses other files', () => { expect(readOmr(sheet('HINDI PAD SET - 01'), 'a.xlsx', B)).toMatchObject({ batchId: null, subject: '', heldOn: '' }); expect(readOmr([{ name: 'S', rows: [['a', 'b']] }], 'a.xlsx', B)).toBeNull() })
})

// Finding students by how a name sounds.
import { and, isNull, sql } from 'drizzle-orm'
import { soundOf, soundWords } from '../shared/names.ts'
import { type Ctx, db } from './env.ts'
import { students } from './schema.ts'

/** Students whose names sound like what was typed: a wrong spelling, or a name in Hindi. A teacher never searches by the father's name. */
export const soundsLike = (term: string, t = false) => { const l = soundWords(term); return l.length ? and(...l.map(x => sql`${t ? sql`substr(students.sound, 1, instr(students.sound, '|'))` : sql`students.sound`} like ${`% ${x}%`}`)) : undefined }
/** Students added before names were kept by sound get theirs on the first such search. */
export async function fillSounds(c: Ctx) {
  const l = await db(c).select({ id: students.id, name: students.name, father: students.father }).from(students).where(isNull(students.sound)).limit(500)
  if (l.length) await db(c).run(sql`update students set sound = (select json_extract(j.value, '$[1]') from json_each(${JSON.stringify(l.map(s => [s.id, soundOf(s.name, s.father)]))}) j where json_extract(j.value, '$[0]') = students.id) where id in (select json_extract(j.value, '$[0]') from json_each(${JSON.stringify(l.map(s => [s.id]))}) j)`)
}

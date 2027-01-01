import { describe, expect, it } from 'vitest'
import { aadhaarError, dobError, gmailError, mobileError, nameError, passwordError, readDate, spaced, suggestEmail, titleCase, typeDate, verhoeffOk } from '../shared/rules.ts'

/** Finds the right last digit, so tests never use a real person's number. */
export const withCheck = (n11: string) => { for (let i = 0; i < 10; i++) if (verhoeffOk(n11 + i)) return n11 + i; throw 0 }

describe('Aadhaar', () => {
  const good = withCheck('99994105705')
  it('knows the published check digit example', () => expect(verhoeffOk('2363')).toBe(true))
  it('takes a right number, with or without spaces', () => { expect(aadhaarError(good)).toBeNull(); expect(aadhaarError(spaced(good))).toBeNull() })
  it('says how many digits are missing', () => expect(aadhaarError(good.slice(0, 9))).toMatch(/^3 digits missing/))
  it('refuses more than 12, a first digit of 0 or 1, and letters', () => { expect(aadhaarError(good + '1')).toMatch(/Too many/); expect(aadhaarError('1' + good.slice(1))).toMatch(/0 or 1/); expect(aadhaarError('99994105705a')).toMatch(/Only numbers/) })
  it('catches every single wrong digit and every swap of neighbours', () => {
    for (let i = 1; i < 12; i++) {
      for (let d = 0; d < 10; d++) if (+good[i] !== d) expect(aadhaarError(good.slice(0, i) + d + good.slice(i + 1))).not.toBeNull()
      if (i < 11 && good[i] !== good[i + 1]) expect(aadhaarError(good.slice(0, i) + good[i + 1] + good[i] + good.slice(i + 2))).not.toBeNull()
    }
  })
})
describe('other boxes', () => {
  it('email must be Gmail', () => { expect(gmailError('rahul@gmail.com')).toBeNull(); for (const v of ['rahul', 'rahul@yahoo.com', '@gmail.com', 'a b@gmail.com', 'rahul@gmail.com.in', 'a..b@gmail.com']) expect(gmailError(v)).not.toBeNull() })
  it('suggests the right email for a slip', () => { expect(suggestEmail('rahul')).toBe('rahul@gmail.com'); expect(suggestEmail('rahul@gm')).toBe('rahul@gmail.com'); for (const d of ['gmial.com', 'gamil.com', 'gmai.com', 'gmail.con', 'gmal.com']) expect(suggestEmail('r@' + d), d).toBe('r@gmail.com'); expect(suggestEmail('r@gmail.com')).toBeNull(); expect(suggestEmail('r@yahoo.com')).toBeNull() })
  it('mobile', () => { for (const v of ['9812345678', '+91 98123 45678', '09812345678']) expect(mobileError(v)).toBeNull(); expect(mobileError('981234567')).toMatch(/1 digit/); expect(mobileError('5812345678')).toMatch(/starts with/) })
  it('date of birth', () => { expect(dobError('2011-05-15')).toBeNull(); for (const v of ['2011-02-30', '2099-01-01', '1900-01-01', '']) expect(dobError(v)).not.toBeNull() })
  it('reads dates the way people type them', () => { for (const v of ['15052011', '15/05/2011', '15-5-2011', '2011-05-15']) expect(readDate(v)).toBe('2011-05-15'); expect(readDate('31022011')).toBeNull(); expect(readDate('hello')).toBeNull() })
  it('names, Hindi too', () => { expect(nameError('राहुल कुमार')).toBeNull(); expect(nameError('Rahul 2')).not.toBeNull(); expect(titleCase('  rahul   kumar ')).toBe('Rahul Kumar') })
})

describe('typing a date of birth and a password', () => {
  it('puts the slashes in, and leaves passwords alone', () => { expect(['15', '1505', '15052011', '15/05/2011', '2011-05-15', '150520119', 'abc12'].map(typeDate)).toEqual(['15', '15/05', '15/05/2011', '15/05/2011', '15/05/2011', '15/05/2011', 'abc12']) })
  it('needs six, with a letter', () => { expect(passwordError('abc12')).toContain('1 more'); expect(passwordError('123456')).toBeTruthy(); expect(passwordError('abc123')).toBeNull() })
})

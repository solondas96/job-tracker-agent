import { strToU8, zipSync } from 'fflate'
import { expect, test, vi } from 'vitest'

// The PDF reader needs a real browser. The browser tests cover it.
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({ GlobalWorkerOptions: {}, getDocument: () => { throw new Error('broken') } }))
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url', () => ({ default: '' }))
const { findInCv, readCv } = await import('./cv')

const now = new Date('2026-12-30')
const years = (text: string) => findInCv(text, now).years

test('skills are found with the same rules as in postings', () => {
  expect(findInCv('Built JavaScript screens, PySpark jobs\nand dbt models on Google\nBig Query. See github.com/me', now).skills).toEqual(['Spark', 'BigQuery', 'dbt', 'Git'])
})

test('stated years win', () => {
  expect(findInCv('Senior Data Engineer with 9+ years of experience in data.\nJan 2010 - Present Acme', now)).toMatchObject({ years: 9, yearsFrom: 'your CV says “9+ years”' })
  expect(years('3 years of experience with Kafka, 11.5 yrs\nexperience overall')).toBe(11)
  expect(years('Managed data for a 99 years old bank')).toBeNull()
})

test('otherwise the job dates are added up, without study and without counting twice', () => {
  expect(years('Experience\nAcme, Jan 2019 – Dec 2021\nGlobex | 06/2021 - Present\nEducation\nB.Tech 2008 - 2012')).toBe(8)
  expect(years("Work history\nMar '18 to till date Acme")).toBe(8)
  expect(years('Acme 2015 - 2019\nUniversity of Pune 2011-2015')).toBe(4)
  expect(years('Education\nStanford 2011 - 2015\nProfessional experience\nAcme September 2020 until now')).toBe(6)
  expect(years('Call 98200 12345')).toBeNull()
})

const file = (content: string | Uint8Array) => ({ arrayBuffer: async () => (typeof content === 'string' ? strToU8(content) : content).slice().buffer }) as unknown as File
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const docx = (body: string) => file(zipSync({ 'word/document.xml': strToU8(`<w:document ${W}><w:body>${body}</w:body></w:document>`), 'word/media/x.png': new Uint8Array(9) }))

test('a Word file is read, with words that are split into pieces', async () => {
  const text = await readCv(docx('<w:p><w:r><w:t>Data Engineer, Snow</w:t></w:r><w:r><w:t>flake</w:t><w:tab/><w:t>2019 - 2024 at Acme</w:t></w:r></w:p><w:p><w:r><w:t>Airflow</w:t></w:r></w:p>'))
  expect(text).toBe('Data Engineer, Snowflake 2019 - 2024 at Acme\nAirflow')
})

test('files that cannot be read say so', async () => {
  await expect(readCv(file('hello'))).rejects.toThrow(/PDF or a Word file/)
  await expect(readCv(file('%PDF broken'))).rejects.toThrow(/could not be read/)
  await expect(readCv(file('PK broken'))).rejects.toThrow(/could not be read/)
  await expect(readCv(docx('<w:p/>'))).rejects.toThrow(/no text to read/)
})

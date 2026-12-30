import { unzipSync } from 'fflate'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import pdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url'

import SKILLS from './skills.json'

/** Reads a CV inside the browser. The file goes nowhere, and only what `findInCv` returns is used. Loaded when a file is chosen. */

GlobalWorkerOptions.workerSrc = pdfWorker

export async function readCv(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  // Looked at before reading, because the PDF reader takes the bytes away.
  const starts = new TextDecoder('latin1').decode(bytes.subarray(0, 4))
  const read = starts === '%PDF' ? pdfText : starts.startsWith('PK') ? docxText : null
  if (!read) throw new Error('Choose a PDF or a Word file that ends in .docx.')
  const text = await Promise.resolve(bytes).then(read).catch((problem: Error) => {
    if (problem.name === 'PasswordException') throw new Error('This PDF has a password. Save a copy without one and try again.', { cause: problem })
    throw new Error('This file could not be read. Try saving your CV as a PDF or .docx again, or pick your skills below.', { cause: problem })
  })
  if (text.trim().length < 40) throw new Error('This file has no text to read. It may be a scan or a picture. Pick your skills below instead.')
  return text
}

async function pdfText(data: Uint8Array): Promise<string> {
  const loading = getDocument({ data })
  try {
    const pdf = await loading.promise
    const pages: string[] = []
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent()
      pages.push(items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join(''))
    }
    return pages.join('\n')
  } finally {
    void loading.destroy()
  }
}

/** A .docx file is a zip with the text in one XML file. */
function docxText(bytes: Uint8Array): string {
  const name = 'word/document.xml'
  const xml = new TextDecoder().decode(unzipSync(bytes, { filter: (f) => f.name === name })[name])
  const page = new DOMParser().parseFromString(xml, 'application/xml')
  const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  return [...page.getElementsByTagNameNS(word, 'p')]
    .map((p) => [...p.getElementsByTagNameNS(word, '*')].map((e) => (e.localName === 't' ? e.textContent : e.localName === 'tab' || e.localName === 'br' ? ' ' : '')).join(''))
    .join('\n')
}

export type Found = { skills: string[]; years: number | null; yearsFrom: string }

export function findInCv(text: string, now = new Date()): Found {
  const tidy = text.replace(/[^\S\n]+/g, ' ')
  const skills = Object.entries(SKILLS)
    // The same edges as in the daily check: "java" is not in "javascript".
    .filter(([, pattern]) => new RegExp(`(?<![\\w-])(?:${pattern})(?!\\w)`, 'i').test(tidy))
    .map(([name]) => name)
  return { skills, ...yearsIn(tidy, now) }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DATE = `(?:(${MONTHS.join('|')})[a-z]*\\.?,? ?|(0?[1-9]|1[0-2]) ?[/.] ?)?((?:19|20)\\d\\d|['’]\\d\\d)`
const RANGE = new RegExp(`(?<![\\w/])${DATE} ?(?:-|–|—|to|until) ?(?:${DATE}(?!\\d)|((?:(?:un)?till? )?(?:present|date|now|today|current|ongoing)))`, 'gi')
const HEADING = /^\W*(?:(education|academic|qualifications?|certifications?|courses|training|volunteer|publications)|(?:(?:work|professional|career|relevant|employment) )*(?:experience|employment|history)|(?:technical |key |core )?skills|summary|profile)\b.{0,25}$/i
const STUDY = /\b(?:b\.? ?tech|m\.? ?tech|b\.? ?sc|m\.? ?sc|b\.?e\.|bachelor|master'?s?|degree|diploma|university|college|school|institute of technology)\b/i

function yearsIn(text: string, now: Date): Pick<Found, 'years' | 'yearsFrom'> {
  // What the CV says itself wins.
  const said = [...text.replaceAll('\n', ' ').matchAll(/(?<![\d.])(\d{1,2})(?:\.\d)? ?\+? ?(?:years?|yrs?)\b(?=.{0,60}\b(?:experience|exp|data|engineer\w*|industry)\b)/gi)]
    .filter((m) => Number(m[1]) <= 45)
    .sort((a, b) => Number(b[1]) - Number(a[1]))[0]
  if (said) return { years: Number(said[1]), yearsFrom: `your CV says “${said[0].trim()}”` }

  // Otherwise the months covered by the dates of the jobs, counting overlapping jobs once.
  const months = new Set<number>()
  const today = now.getFullYear() * 12 + now.getMonth()
  const at = (month: string | undefined, number: string | undefined, year: string) => {
    const full = /^\d/.test(year) ? Number(year) : 2000 + Number(year.slice(1))
    return full * 12 + (month ? MONTHS.indexOf(month.toLowerCase()) : number ? Number(number) - 1 : 0)
  }
  let studying = false
  for (const line of text.split('\n')) {
    const heading = HEADING.exec(line.trim())
    if (heading) studying = Boolean(heading[1])
    if (studying || STUDY.test(line)) continue
    for (const m of line.matchAll(RANGE)) {
      const from = at(m[1], m[2], m[3])
      // A last month counts in full. A year on its own does not, because the job may have ended in January.
      const to = m[7] ? today + 1 : Math.min(today, at(m[4], m[5], m[6]) + (m[4] || m[5] ? 1 : 0))
      if (to - from < 50 * 12) for (let n = from; n < to; n++) months.add(n)
    }
  }
  const years = Math.floor(months.size / 12)
  return years ? { years, yearsFrom: 'added up from the dates of your jobs' } : { years: null, yearsFrom: '' }
}

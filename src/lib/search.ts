/**
 * Forgiving search for every search box on the site: finds what was meant,
 * not only exact text, and puts the closest matches first.
 *
 * - case, accents and symbols don't count: "zepol" finds ZĒPØL, "aeteris" ÆTERIS
 * - punctuation and spacing don't count: "i am", "iam", "i.am" find I-AM
 * - numbers written as letters and back: "lola hartz" finds L0L4 Hartz
 * - small typos: "iamm", "el mamo", "tav shvy" (one slip every ~4 letters,
 *   and the first letter right: that's rarely the slip, and it keeps "techno"
 *   from finding "Matt Cano")
 * - words in any order: "mamu el"
 */

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' }

/** Lowercase words without accents or symbols: "ZĒPØL" → "zepol", "I-AM" → "i am". */
export function searchWords(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[øØ]/g, 'o')
    .replace(/[æÆ]/g, 'ae')
    .replace(/[œŒ]/g, 'oe')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const leet = (s: string) => s.replace(/[013457]/g, (d) => LEET[d])

/** Typos tolerated for a word of this length. Short words must be exact. */
const slack = (len: number) => (len <= 3 ? 0 : len <= 6 ? 1 : len <= 9 ? 2 : 3)

/** Fewest edits to turn `p` into the beginning of `t` ("mamo" → "mamu…": 1). */
function editsFromStart(p: string, t: string): number {
  let prev = Array.from({ length: t.length + 1 }, (_, j) => j)
  for (let i = 1; i <= p.length; i++) {
    const cur = [i]
    for (let j = 1; j <= t.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (p[i - 1] === t[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return Math.min(...prev)
}

/** How well `query` matches `text`: 0 = not at all, 100 = the same thing.
 *  Among equally close typo matches, a name about as long as what was typed
 *  goes first; real matches keep the list's own order. */
function score(text: string, query: string): number {
  const s = rawScore(text, query)
  if (s === 0 || s >= 70) return s
  const diff = Math.abs(text.replace(/ /g, '').length - query.replace(/ /g, '').length)
  return s - Math.min(0.9, diff * 0.05)
}

function rawScore(text: string, query: string): number {
  const t = text.split(' ')
  const q = query.split(' ')
  const tc = t.join('')
  const qc = q.join('')
  if (!tc) return 0
  if (tc === qc) return 100
  if (tc.startsWith(qc)) return 95
  // from the start of any word, spaces ignored: "am" → "I-AM", "iam" → "I-AM"
  if (t.some((_, i) => t.slice(i).join('').startsWith(qc))) return 90
  if (tc.includes(qc)) return 75 // inside a word: "iam" → "santIAMén"
  // every word typed matches some word of the name, in any order
  if (q.length > 1 && q.every((w) => t.some((x) => x.startsWith(w)))) return 85
  // typos, from the start of a word that begins with the same letter
  const starts = t.map((_, i) => t.slice(i).join(''))
  const near = (w: string, from: string[]) =>
    Math.min(Infinity, ...from.filter((x) => x[0] === w[0]).map((x) => editsFromStart(w, x)))
  const d = near(qc, starts)
  if (qc.length >= 4 && d <= slack(qc.length)) return 60 - 10 * d
  if (q.length > 1) {
    let total = 0
    for (const w of q) {
      const best = t.some((x) => x.includes(w)) ? 0 : near(w, t)
      if (best > slack(w.length)) return 0
      total += best
    }
    return 55 - 5 * total
  }
  return 0
}

/**
 * The items that match `query`, best first (ties keep their original order).
 * `fields` gives the texts to look in, e.g. a name and an email. An empty
 * query returns every item unchanged.
 */
export function searchRank<T>(items: readonly T[], query: string, fields: (item: T) => (string | null | undefined)[]): T[] {
  const q = searchWords(query)
  if (!q) return [...items]
  const ql = leet(q)
  return items
    .map((item, i) => {
      let best = 0
      for (const f of fields(item)) {
        if (!f) continue
        const w = searchWords(f)
        best = Math.max(best, score(w, q), score(leet(w), ql))
      }
      return { item, i, best }
    })
    .filter((r) => r.best > 0)
    .sort((a, b) => b.best - a.best || a.i - b.i)
    .map((r) => r.item)
}

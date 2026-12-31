import type { Card, Found } from '../api/schema.ts'

export type SearchHit = Card | Found

// A catalogue can return a title already shown from the library. Only an
// actual library ID establishes identity, even when the name and year match.
export function groupResults(cards: Card[], found: Found[]) {
  const library: SearchHit[] = [...cards]
  const catalogue: Found[] = []
  const seen = new Set(library.map((item) => item.id))
  for (const item of found) {
    if (item.id == null) {
      catalogue.push(item)
    } else if (!seen.has(item.id)) {
      seen.add(item.id)
      library.push(item)
    }
  }
  return { library, catalogue }
}

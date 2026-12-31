import type { Card, Found } from '../api/schema.ts'

export type SearchHit = Card | Found

// A catalogue can return a title already shown from the library. Only an
// actual library ID establishes identity, even when the name and year match.
export function groupResults(cards: Card[], found: Found[]) {
  const library = new Map<number, SearchHit>(cards.map((item) => [item.id, item]))
  const catalogue: Found[] = []
  for (const item of found) {
    if (item.id == null) catalogue.push(item)
    else if (!library.has(item.id)) library.set(item.id, item)
  }
  return { library: [...library.values()], catalogue }
}

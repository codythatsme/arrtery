---
status: accepted
---

# Everything at the edges is an extension

Sources, grabbers, media servers, request sources, subtitles and notifications are extensions on the public `arrtery` package. The bundled ones use nothing else. A SABnzbd adapter comes first and our own Usenet engine replaces it later; torrents must be addable without touching `core`.

Blood has no trait objects, so each kind of part is a `service` and each extension supplies a `layer`. Which one runs is a `match` on its id in `app`, the only package that names extensions. Installing one therefore means rebuilding; running third-party extensions as separate programs can come later over the same types.

## Consequences

- Shared law tests (`trial`) matter more than the types: the compiler checks shapes, the laws check behaviour.
- `core` and `arrtery` may not contain a protocol's vocabulary, and a check enforces it.

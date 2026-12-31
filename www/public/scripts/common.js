export const $ = (q, p = document) => p.querySelector(q),
  all = (q, p = document) => [...p.querySelectorAll(q)]
export const lessMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
export const goTo = (el) => el.scrollIntoView({ behavior: lessMotion ? 'instant' : 'smooth', block: 'center' })

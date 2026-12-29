// All money is a whole number of centavos. No floating-point arithmetic is used.
export const MAX_CENTAVOS = 1_000_000_000_000 // ₱10 billion

export function formatPeso(centavos: number, opts: { sign?: boolean } = {}): string {
  const abs = Math.abs(centavos)
  const cents = abs % 100
  const pesos = (abs - cents) / 100
  const sign = centavos < 0 ? '−' : opts.sign && centavos > 0 ? '+' : ''
  return `${sign}₱${pesos.toLocaleString('en-PH')}.${String(cents).padStart(2, '0')}`
}

/** Plain text for an input box, e.g. 12050 -> "120.50" */
export function toInput(centavos: number): string {
  const abs = Math.abs(centavos)
  const cents = abs % 100
  return `${centavos < 0 ? '-' : ''}${(abs - cents) / 100}.${String(cents).padStart(2, '0')}`
}

type Frac = { n: bigint; d: bigint }

/**
 * The amount-field calculator. Accepts + - × ÷ * / ( ) and commas.
 * Works in exact fractions, rounds once at the end (half away from zero).
 * Returns centavos, or null if the text is not a valid sum.
 */
export function evaluateAmount(input: string): number | null {
  const src = input.replace(/[,\s₱]/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
  if (!src || src.length > 100) return null
  const tokens = src.match(/\d+\.?\d*|\.\d+|[-+*/()]/g)
  if (!tokens || tokens.join('') !== src) return null
  let i = 0

  function factor(): Frac | null {
    const t = tokens![i++]
    if (t === '-') { const f = factor(); return f && { n: -f.n, d: f.d } }
    if (t === '(') { const e = expr(); return tokens![i++] === ')' ? e : null }
    if (!t || !/\d/.test(t)) return null
    const [whole, dec = ''] = t.split('.')
    return { n: BigInt((whole || '0') + dec), d: 10n ** BigInt(dec.length) }
  }
  function term(): Frac | null {
    let a = factor()
    while (a && (tokens![i] === '*' || tokens![i] === '/')) {
      const op = tokens![i++]
      const b = factor()
      if (!b || (op === '/' && b.n === 0n)) return null
      a = op === '*' ? { n: a.n * b.n, d: a.d * b.d } : { n: a.n * b.d, d: a.d * b.n }
    }
    return a
  }
  function expr(): Frac | null {
    let a = term()
    while (a && (tokens![i] === '+' || tokens![i] === '-')) {
      const op = tokens![i++]
      const b = term()
      if (!b) return null
      a = { n: op === '+' ? a.n * b.d + b.n * a.d : a.n * b.d - b.n * a.d, d: a.d * b.d }
    }
    return a
  }

  const r = expr()
  if (!r || i !== tokens.length) return null
  let n = r.n * 100n
  let d = r.d
  if (d < 0n) { n = -n; d = -d }
  const abs = n < 0n ? -n : n
  const rounded = (abs * 2n + d) / (d * 2n)
  if (rounded > BigInt(MAX_CENTAVOS)) return null
  return Number(n < 0n ? -rounded : rounded)
}

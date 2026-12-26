import { Buffer } from 'buffer'

const g = globalThis as typeof globalThis & {
  Buffer?: typeof Buffer
  global?: typeof globalThis
  process?: { env: Record<string, string> }
}

g.Buffer = g.Buffer || Buffer
g.global = g.global || g
g.process = g.process || { env: {} }

if (typeof window !== 'undefined') {
  const w = window as unknown as {
    Buffer?: typeof Buffer
    global?: typeof window
    process?: { env: Record<string, string> }
  }
  w.Buffer = w.Buffer || Buffer
  w.global = w.global || window
  w.process = w.process || { env: {} }
}

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Guard: no sentence in the guide, in the base messages or in the READMEs may contradict the legal texts (Use License
// 1.2, Terms 1.2, Privacy Notice 1.3) or the engine license: the desktop app, the phone app and the engine are free
// for personal and business use; there is no charge, no retroactive charge and no audit for commercial use; the daily
// fingerprint no longer serves to charge.
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const prohibidas: { id: string; patron: RegExp }[] = [
  // es
  { id: 'uso comercial exige suscripción', patron: /uso comercial[^.\n]{0,60}(requiere|exige|necesita|pide)[^.\n]{0,40}(suscripci|licencia|pago)/i },
  { id: 'suscripción para uso comercial', patron: /(suscripci[oó]n|licencia de pago)[^.\n]{0,40}(para|obligatoria en)[^.\n]{0,20}uso comercial/i },
  { id: 'cobro retroactivo', patron: /cobro[s]? retroactiv|cobra[rn]? (de forma |en forma )?retroactiv/i },
  { id: 'auditoría de uso', patron: /auditor[ií]a de (uso|licencias)|audita(r|remos)? (el uso|las licencias)/i },
  { id: 'huella para administrar licencias', patron: /huella[^.\n]{0,40}(administrar|para) licencias/i },
  { id: 'huella para cobrar', patron: /huella[^.\n]{0,40}(para )?(cobrar|facturar)/i },
  { id: 'lugar que incluye la cuenta sin condición', patron: /su lugar ya incluye su cuenta de VillApps/i },
  // en
  { id: 'commercial use requires a subscription', patron: /commercial use[^.\n]{0,60}(requires?|needs?)[^.\n]{0,40}(subscription|license|payment)/i },
  { id: 'subscription for commercial use', patron: /(subscription|paid license)[^.\n]{0,40}(for|required for) commercial use/i },
  { id: 'retroactive charge', patron: /retroactive(ly)? (charge|billing|fee)|charge[sd]? retroactively/i },
  { id: 'usage audit', patron: /(usage|license) audit|audit(s|ed)? (your|the) (usage|licenses?)/i },
  { id: 'fingerprint to manage licenses', patron: /(daily )?fingerprint[^.\n]{0,40}(to manage|for managing|for billing|to bill) licen[cs]es?|fingerprint[^.\n]{0,40}(for|to) billing/i },
  { id: 'seat that includes the account, unconditioned', patron: /whose seat includes their VillApps account/i },
]

function recorrer(dir: string, salida: string[] = []): string[] {
  for (const nombre of readdirSync(dir)) {
    if (nombre === 'node_modules' || nombre === 'dist' || nombre.startsWith('.')) continue
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) recorrer(ruta, salida)
    else if (/\.(md|json)$/.test(nombre)) salida.push(ruta)
  }
  return salida
}

// The reading surfaces of the client: the guide (all languages), the messages of the base and of the field types,
// the READMEs and AGENTS.md.
const archivos = [
  ...recorrer(join(raiz, 'base', 'guide')),
  ...recorrer(join(raiz, 'base', 'ui', 'src', 'i18n')),
  ...recorrer(join(raiz, 'base', 'field-types')),
  join(raiz, 'README.md'),
  join(raiz, 'AGENTS.md'),
]

describe('legal texts: no sentence of the template contradicts them', () => {
  it('reads the expected surfaces', () => {
    expect(archivos.length).toBeGreaterThan(20)
    expect(archivos.some((a) => a.endsWith(join('es', 'licensed-system.md')))).toBe(true)
    expect(archivos.some((a) => a.endsWith(join('en', 'licensed-system.md')))).toBe(true)
  })

  it('no contradictory sentence reappears', () => {
    const halladas: string[] = []
    for (const archivo of archivos) {
      const texto = readFileSync(archivo, 'utf8')
      for (const { id, patron } of prohibidas) {
        const m = patron.exec(texto)
        if (m) halladas.push(`${relative(raiz, archivo)}: ${id}: «${m[0]}»`)
      }
    }
    expect(halladas).toEqual([])
  })
})

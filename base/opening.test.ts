import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// The texts that open the template: the license and its notice at the root, and the three policies in `base/`.
const base = dirname(fileURLToPath(import.meta.url))
const root = join(base, '..')

// sha256 of the official text, https://www.apache.org/licenses/LICENSE-2.0.txt (11,358 bytes).
const APACHE_2_0_SHA256 = 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30'

const POLICIES = ['TRADEMARKS.md', 'CONTRIBUTING.md', 'SECURITY.md']

const read = (...parts: string[]) => readFileSync(join(root, ...parts), 'utf8')
const json = (...parts: string[]) => JSON.parse(read(...parts)) as Record<string, unknown>

/** The targets of the Markdown links of a text, without anchors. */
function linkTargets(markdown: string): string[] {
  return [...markdown.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]!.split('#')[0]!)
}

describe('opening texts: license and notice', () => {
  it('LICENSE is the official Apache License 2.0 text, byte for byte', () => {
    const bytes = readFileSync(join(root, 'LICENSE'))
    expect(bytes.length).toBe(11358)
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(APACHE_2_0_SHA256)
  })

  it('NOTICE has only the copyright holder', () => {
    expect(read('NOTICE')).toMatch(/^Copyright \d{4}(-\d{4})? VillApps Labs\n$/)
  })

  it('git converts no line ending of LICENSE or NOTICE, so a clone on Windows keeps the bytes these tests compare', () => {
    const rules = read('.gitattributes').split(/\r?\n/)
    for (const file of ['LICENSE', 'NOTICE']) expect(rules, file).toContain(`${file} -text`)
  })

  it('the root package.json and the one of base/ declare the license and stay private', () => {
    for (const manifest of [json('package.json'), json('base', 'package.json')]) {
      expect(manifest.license).toBe('Apache-2.0')
      expect(manifest.private).toBe(true)
    }
  })

  // In an app made from the template, app/package.json belongs to the app: its owner picks the license there.
  it.skipIf(existsSync(join(root, 'app', 'app.json')))('the bare template leaves app/package.json as it was, without a license', () => {
    expect(json('app', 'package.json')).toEqual({
      name: 'villapps-app',
      version: '0.1.0',
      private: true,
      description: "This app's own libraries. The base is not edited: whatever the app needs is installed here.",
      type: 'module',
      dependencies: { '@villapps/base': '*' },
    })
  })
})

describe('opening texts: trademarks, contributing and security', () => {
  it('base/README.md links the three policies, the license and the notice, and they exist', () => {
    const targets = linkTargets(read('base', 'README.md'))
    for (const file of [...POLICIES, '../LICENSE', '../NOTICE']) {
      expect(targets, `base/README.md does not link ${file}`).toContain(file)
      expect(existsSync(join(base, file)), `${file} is missing`).toBe(true)
    }
  })

  it('every relative link of the policies leads to a file', () => {
    for (const policy of POLICIES) {
      for (const target of linkTargets(read('base', policy))) {
        if (/^[a-z]+:/i.test(target)) continue
        expect(existsSync(join(base, target)), `${policy} links ${target}, which is missing`).toBe(true)
      }
    }
  })

  it('the trademark policy allows the two phrases, forbids the name in products, and does not claim a registration', () => {
    const text = read('base', 'TRADEMARKS.md')
    expect(text).toContain('"made with the VillApps template"')
    expect(text).toContain('"runs on VillApps"')
    expect(text).not.toContain('VillApps Engine') // the new program is «VillApps»; the old name left the policy
    expect(text).toMatch(/name of a product, a company or a domain/)
    expect(text).toMatch(/official, or as endorsed/)
    expect(text).not.toMatch(/registered|®|\(R\)/i)
  })

  it('contributing carries the agreement: sublicensing, changing the license, one line in the pull request, nothing merged in public', () => {
    const text = read('base', 'CONTRIBUTING.md')
    expect(text).toContain('## VillApps Contribution Agreement')
    expect(text).toContain('I have read the VillApps Contribution Agreement and I agree to it.')
    expect(text).toMatch(/right to sublicense/)
    expect(text).toMatch(/any other license terms it chooses/)
    expect(text).toMatch(/AI agents review it/)
    expect(text).toMatch(/Nothing is merged in the public repository/)
    expect(text).toMatch(/next export/)
  })

  it('the security policy asks for a private report, publishes no email and promises neither a deadline nor a bounty', () => {
    const text = read('base', 'SECURITY.md')
    expect(text).toMatch(/private vulnerability reporting/)
    expect(text).toMatch(/before any other work/)
    expect(text).toMatch(/No response or fix time is promised/)
    expect(text).toMatch(/Only the latest version/)
    expect(text).toMatch(/no bounties/)
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i)
  })
})

// What the guide says up front, in its two languages, and what the two README files say with it.
const GUIDE_LANGS = ['en', 'es'] as const
const page = (lang: string, name: string) => read('base', 'guide', lang, name).replace(/\s+/g, ' ')
/** One section of a page, by its position: the text between its `## ` heading and the next one. */
const sections = (lang: string, name: string) => read('base', 'guide', lang, name).split(/^## /m).slice(1)
/** What a text names in code spans (hosts, files, commands, values), in order. */
const namedItems = (text: string) => [...text.matchAll(/`([^`\n]+)`/g)].map((match) => match[1]!)

describe('opening texts: what the guide says up front, in both languages', () => {
  it('the page has the same sections in both languages and each names the same items in the same order', () => {
    const [en, es] = GUIDE_LANGS.map((lang) => sections(lang, 'what-this-is.md')) as [string[], string[]]
    expect(en.length).toBe(6)
    expect(es.length).toBe(en.length)
    expect(namedItems(en.join('')).length).toBeGreaterThan(20)
    en.forEach((section, i) => {
      expect(namedItems(es[i]!), section.split('\n')[0]).toEqual(namedItems(section))
    })
  })

  it('says what leaves the machine: the update check, with version and type of computer, and the download of a new version; the server sees the address and does not store it', () => {
    const say = {
      en: [
        /no VillApps account, no map accepted, and no AI or source connected, the engine sends out only its update check and, when there is a new version, the download of that version from the same server/,
        /the installed version of the engine and the type of computer/,
        /at most once per day \(the day of UTC\)/,
        /It looks whether it is time when it starts and then once every hour it is running/,
        /If nothing reached the server \(no network, for example\), it tries again within the hour; once the request reached the server, answered or not, it does not ask again until the next day/,
        /no account, no identifier of the machine or of the installation, no name of an app, and no data/,
        /The server sees the network \(IP\) address the request comes from/,
        /It does not store it/,
        /downloads it from the same server without asking first/,
        /does not install it until the owner of the machine approves it/,
      ],
      es: [
        /sin cuenta de VillApps, sin mapa aceptado y sin IA ni fuentes conectadas, el motor solo manda hacia fuera su consulta de actualización y, cuando hay una versión nueva, la descarga de esa versión del mismo servidor/,
        /la versión instalada del motor y el tipo de equipo/,
        /a lo más una vez por día \(el día de UTC\)/,
        /Mira si toca al arrancar y después una vez por cada hora que pasa encendido/,
        /Si al servidor no le llegó nada \(sin red, por ejemplo\), lo intenta otra vez dentro de la hora; una vez que la consulta le llegó, haya contestado o no, no vuelve a preguntar hasta el día siguiente/,
        /No lleva cuenta, ni identificador de la máquina o de la instalación, ni el nombre de una app, ni datos/,
        /El servidor ve la dirección de red \(IP\) de donde viene la consulta/,
        /No la guarda/,
        /la baja del mismo servidor sin preguntar antes/,
        /No la instala hasta que el dueño de la máquina la aprueba/,
      ],
    }
    for (const lang of GUIDE_LANGS) for (const pattern of say[lang]) expect(page(lang, 'what-this-is.md'), `${lang}: ${pattern}`).toMatch(pattern)
  })

  it('says what else goes out when the person accepts a map, and names the providers of the contract', () => {
    const say = {
      en: [/When the person accepts the background of a map/, /The provider sees the zone being looked at and the network \(IP\) address/, /asks nothing before the person accepts/, /a map opened after that asks nothing; a map that was already open keeps asking until it is closed/],
      es: [/Cuando la persona acepta el fondo de un mapa/, /El proveedor ve la zona que se mira y la dirección de red \(IP\)/, /no pide nada antes de que la persona acepte/, /un mapa abierto después ya no pide nada; uno que ya estaba abierto sigue pidiendo hasta que se cierra/],
    }
    // The hosts of the providers, as the copy of the engine's contract lists them.
    const hosts = [...read('base', 'sdk', 'map.yaml').matchAll(/`(?:openfreemap|maptiler)` \([^,]+, `([a-z0-9.-]+)`/g)].map((match) => match[1]!)
    expect(hosts).toEqual(['tiles.openfreemap.org', 'api.maptiler.com'])
    for (const lang of GUIDE_LANGS) {
      for (const pattern of say[lang]) expect(page(lang, 'what-this-is.md'), `${lang}: ${pattern}`).toMatch(pattern)
      for (const host of hosts) expect(page(lang, 'what-this-is.md'), `${lang}: ${host}`).toContain(`\`${host}\``)
    }
  })

  it('says it up front: open template on a closed engine, written by an AI with no outside audit, a stranger\'s repository is their code', () => {
    const say = {
      en: [/open template on a closed engine/i, /written by an AI/, /No outside party has audited it/i, /Running someone else's repository runs their code/, /Read it before `npm install`/],
      es: [/plantilla abierta sobre un motor cerrado/i, /lo escribió una IA/, /Nadie de fuera lo ha auditado/i, /Correr el repositorio de otro es correr su código/, /Léelo antes de `npm install`/],
    }
    const first = {
      en: [/open template on a closed engine/, /written by an AI and no outside party has audited it/, /is running that someone's code/, /sends out only its update check\*\* \(its version and the type of computer\) \*\*and, when there is a new version, the download of that version/],
      es: [/plantilla abierta sobre un motor cerrado/, /lo escribió una IA y nadie de fuera lo ha auditado/, /es correr el código de ese alguien/, /solo manda hacia fuera su consulta de actualización\*\* \(su versión y el tipo de equipo\) \*\*y, cuando hay una versión nueva, la descarga de esa versión/],
    }
    for (const lang of GUIDE_LANGS) {
      for (const pattern of say[lang]) expect(page(lang, 'what-this-is.md'), `${lang}: ${pattern}`).toMatch(pattern)
      // The entry page of the guide says it before its rules, and sends to the whole page.
      const start = page(lang, 'start.md')
      const upFront = start.slice(0, start.indexOf('npm run check'))
      for (const pattern of first[lang]) expect(upFront, `${lang} start.md: ${pattern}`).toMatch(pattern)
      expect(upFront, `${lang} start.md`).toContain('`what-this-is.md`')
    }
  })

  it('says what the license covers: the template is Apache-2.0, app/ belongs to each person, the engine is not open', () => {
    const say = {
      en: [/is under the Apache License 2\.0/, /`app\/` belongs to whoever makes the app/, /any license they choose: put it in `app\/LICENSE`/, /The engine is not open/, /its own license of use/],
      es: [/está bajo la Licencia Apache 2\.0/, /`app\/` es de quien hace la app/, /la licencia que quiera: va en `app\/LICENSE`/, /El motor no es abierto/, /su propia licencia de uso/],
    }
    for (const lang of GUIDE_LANGS) for (const pattern of say[lang]) expect(page(lang, 'what-this-is.md'), `${lang}: ${pattern}`).toMatch(pattern)
    expect(json('package.json').license).toBe('Apache-2.0')
  })

  it('assumes no particular AI and no particular country, and names no AI product anywhere in the guide', () => {
    expect(page('en', 'what-this-is.md')).toMatch(/assumes no particular AI/)
    expect(page('en', 'what-this-is.md')).toMatch(/assumes no particular country/)
    expect(page('es', 'what-this-is.md')).toMatch(/no supone ninguna IA/)
    expect(page('es', 'what-this-is.md')).toMatch(/No supone ningún país/)
    const products = /\b(claude|anthropic|chatgpt|openai|gemini|copilot|codex)\b/i
    for (const lang of GUIDE_LANGS) {
      for (const name of readdirSync(join(root, 'base', 'guide', lang)).filter((file) => file.endsWith('.md'))) {
        expect(products.exec(read('base', 'guide', lang, name))?.[0], `${lang}/${name}`).toBeUndefined()
      }
    }
  })
})

describe('opening texts: the README files', () => {
  it('the root README is in English and says what this is, how to run it, where the engine comes from, the license and the policies', () => {
    const text = read('README.md')
    for (const command of ['npm install', 'npm run dev', 'npm run check']) expect(text).toContain(command)
    expect(text).toMatch(/open template on a closed engine/)
    expect(text).toMatch(/written by an AI, and no outside party has audited it/)
    expect(text).toMatch(/stop and say where to download it/)
    expect(text).toMatch(/Apache License 2\.0/)
    expect(text).toMatch(/`app\/LICENSE`/)
    // No address of a download page here: the command gives the one in force.
    expect(text).not.toMatch(/https?:\/\//)
    const targets = linkTargets(text)
    for (const target of ['LICENSE', 'NOTICE', 'base/README.md', 'base/guide/en/what-this-is.md', 'base/guide/es/what-this-is.md', ...POLICIES.map((file) => `base/${file}`)]) {
      expect(targets, target).toContain(target)
    }
    for (const target of targets) expect(existsSync(join(root, target)), target).toBe(true)
  })

  it('neither README keeps Spanish prose or says the template is private', () => {
    for (const file of ['README.md', join('base', 'README.md')]) {
      const text = read(file)
      expect(text, file).not.toMatch(/[áéíóúñ¿¡«»]/i)
      expect(text, file).not.toMatch(/\b(privado|private until|until its publication)\b/i)
    }
    expect(read('base', 'README.md')).toContain('base/guide/en/what-this-is.md')
  })
})

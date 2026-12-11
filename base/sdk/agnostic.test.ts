import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// The API reference (openapi.yaml, the .yaml files it references and schema.d.ts, which is generated from them) reaches every
// client, which can use any AI: no example or description names a specific AI. These .yaml files are a copy of the
// engine contract (`npm run generate:sdk -- <contract>`): if the contract names one again, this test fails instead of
// the copy letting it through unnoticed.
// The names are those of the AIs and their makers; «cursor» is not included because it is also the cursor of the API pages.
const aiNames = /\b(claude|anthropic|codex|openai|chatgpt|gpt|gemini|antigravity|copilot|vscode|grok|kilo)\b/i

const sdk = dirname(fileURLToPath(import.meta.url))

describe('sdk · the API reference assumes no AI', () => {
  const files = [...readdirSync(sdk).filter((f) => f.endsWith('.yaml')), 'schema.d.ts']
  it.each(files)('%s does not name a specific AI', (file) => {
    const hits = readFileSync(join(sdk, file), 'utf8')
      .split('\n')
      .map((line, i) => ({ line: i + 1, text: line.trim() }))
      .filter(({ text }) => aiNames.test(text))
    expect(hits).toEqual([])
  })
})

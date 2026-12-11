import { describe, expect, it } from 'vitest'
import { LONG_TEXT_LIMITS, longTextFindings, wordCount } from './messages.mjs'

describe('wordCount', () => {
  it('counts the words of each language of the base', () => {
    expect(wordCount('Save the order now', 'en')).toBe(4)
    expect(wordCount('Guardar el pedido ahora', 'es')).toBe(4)
    expect(wordCount('Сохранить заказ сейчас', 'ru')).toBe(3)
    expect(wordCount('حفظ الطلب الآن', 'ar')).toBe(3)
    expect(wordCount('अभी ऑर्डर सहेजें', 'hi')).toBe(3)
  })

  it('counts Chinese by its words, not by spaces', () => {
    const words = wordCount('保存订单', 'zh-CN')
    expect(words).toBeGreaterThanOrEqual(1)
    expect(words).toBeLessThanOrEqual(4)
    expect(wordCount('请在提交之前检查所有的订单信息并且确认客户地址是否正确', 'zh-CN')).toBeGreaterThan(4)
  })

  it('ignores placeholders, markup and punctuation', () => {
    expect(wordCount('{total} items', 'en')).toBe(1)
    expect(wordCount('Total: {count} of {max}', 'en')).toBe(2)
    expect(wordCount('<b>Save</b> now!', 'en')).toBe(2)
    expect(wordCount('', 'en')).toBe(0)
  })
})

describe('longTextFindings', () => {
  const entry = (kind: 'label' | 'sentence', words: number) => ({
    file: 'app/messages/en.json',
    key: 'k',
    language: 'en',
    text: Array.from({ length: words }, () => 'word').join(' '),
    kind,
  })

  it('has the documented limits', () => {
    expect(LONG_TEXT_LIMITS).toEqual({ label: 4, sentence: 20 })
  })

  it('accepts a text at its limit and reports one over it', () => {
    expect(longTextFindings([entry('label', 4), entry('sentence', 20)])).toEqual([])
    expect(longTextFindings([entry('label', 5)])).toEqual([{ file: 'app/messages/en.json', key: 'k', language: 'en', words: 5, limit: 4, kind: 'label' }])
    expect(longTextFindings([entry('sentence', 21)])[0]).toMatchObject({ words: 21, limit: 20, kind: 'sentence' })
  })

  it('applies the label limit to labels and the sentence limit to sentences', () => {
    expect(longTextFindings([entry('sentence', 10), entry('label', 10)]).map((f) => f.kind)).toEqual(['label'])
  })
})

import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FakeEngine } from '../../../testing/fake-engine'
import { renderApp } from '../../../testing/render'
import { screen } from '@testing-library/react'
import { directionOf } from './direction'
import { I18nProvider } from './I18n'

describe('right to left', () => {
  it('the direction comes from the language, and from the script if one is given', () => {
    expect(['ar', 'ar-EG', 'he', 'fa', 'ur-PK', 'az-Arab'].map(directionOf)).toEqual(Array(6).fill('rtl'))
    expect(['es', 'en', 'zh-CN', 'ru', 'hi', 'pt-BR', 'ar-Latn', 'uz-Cyrl'].map(directionOf)).toEqual(Array(8).fill('ltr'))
  })

  it('the whole document carries the language and its direction, and they change with the language', () => {
    const { rerender } = render(<I18nProvider language="ar" appLanguage="en">x</I18nProvider>)
    expect([document.documentElement.lang, document.documentElement.dir]).toEqual(['ar', 'rtl'])
    rerender(<I18nProvider language="es" appLanguage="en">x</I18nProvider>)
    expect([document.documentElement.lang, document.documentElement.dir]).toEqual(['es', 'ltr'])
    rerender(<I18nProvider language="ar-EG" appLanguage="en">x</I18nProvider>)
    expect([document.documentElement.lang, document.documentElement.dir]).toEqual(['ar-EG', 'rtl'])
  })

  it('the app in Arabic is rendered right to left; in the other languages, it is not', async () => {
    for (const language of ['ar', 'es', 'en', 'zh-CN', 'ru', 'hi']) {
      const view = renderApp(new FakeEngine(), { language })
      await screen.findByRole('table')
      expect([language, document.documentElement.lang, document.documentElement.dir]).toEqual([language, language, language === 'ar' ? 'rtl' : 'ltr'])
      view.unmount()
    }
  })
})

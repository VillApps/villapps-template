import { describe, expect, it } from 'vitest'
import { checkCode, deviceNumber, latinInput, latinLocationInput, locationLiteral, locationText, nfcText, parseDeviceValue, parseLink, parseLocation, parseReading, typedDeviceValue, type CodeFormat } from '.'

const NOW = new Date('2026-11-28T10:20:30.500Z')

describe('values of the field types', () => {
  it('Arabic and Persian digits become Latin, without direction marks', () => {
    expect(latinInput('‏١٢٬٣٤٥٫٦‎')).toBe('12345.6')
    expect(latinInput('۱۲۳')).toBe('123')
    expect(latinLocationInput('١٩٫٤، ٩٩')).toBe('19.4, 99')
  })

  it.each<[string, CodeFormat, boolean]>([
    ['7501031311309', 'ean13', true], ['7501031311308', 'ean13', false], ['96385074', 'ean8', true], ['036000291452', 'upc_a', true],
    ['10614141000415', 'itf14', true], ['04252614', 'upc_e', true], ['04252615', 'upc_e', false], ['AB-12', 'code39', true], ['ab-12', 'code39', false],
    ['A123B', 'codabar', true], ['A123', 'codabar', false], ['lo que sea', 'qr', true],
  ])('code %s as %s: %s', (text, format, ok) => expect(checkCode(text, [format]).ok).toBe(ok))

  it('code: tells a failing digit from a shape that is not right, and with several symbologies one is enough', () => {
    expect(checkCode('7501031311308', ['ean13'])).toEqual({ ok: false, reason: 'check_digit', formats: ['ean13'] })
    expect(checkCode('750', ['ean13', 'ean8'])).toEqual({ ok: false, reason: 'shape', formats: ['ean13', 'ean8'] })
    expect(checkCode('96385074', ['ean13', 'ean8'])).toEqual({ ok: true, format: 'ean8' })
    expect(checkCode('7501031311308', ['ean13', 'qr'])).toEqual({ ok: true, format: null })
    expect(checkCode(' x ', undefined)).toEqual({ ok: true, format: null })
  })

  it('link: only https, without credentials, spaces or invisible characters', () => {
    expect(parseLink(' https://www.Example.com/a?b#c ')).toEqual({ value: 'https://www.Example.com/a?b#c', href: 'https://www.example.com/a?b#c', domain: 'www.example.com' })
    for (const bad of ['http://a.com', 'javascript:alert(1)', 'https://u:p@a.com', 'https://a.com/x y', 'https://a.com\\b', 'https://a.com/​x', 'a.com', '', `https://a.com/${'x'.repeat(2048)}`]) expect(parseLink(bad), bad).toBeNull()
  })

  it('nfc: 130 bytes, without control characters', () => {
    expect(nfcText(' 04:A2 ')).toBe('04:A2')
    expect(nfcText('é'.repeat(65))).not.toBeNull()
    expect(nfcText('é'.repeat(66))).toBeNull()
    expect(nfcText('a\u0007b')).toBeNull()
    expect(nfcText('a‮b')).toBeNull()
  })

  it('location: ranges, accuracy and instant; the canonical form', () => {
    expect(locationLiteral(parseLocation(' 19.4300 , -99.100000 ')!)).toBe('19.43,-99.1')
    expect(locationLiteral(parseLocation('-0.0,100')!)).toBe('0,100')
    expect(parseLocation('19.43,-99.1,12,2026-11-28T10:00:00Z')).toEqual({ lat: 19.43, lng: -99.1, accuracy: 12, at: '2026-11-28T10:00:00Z' })
    expect(locationLiteral({ lat: 1.23456789, lng: 2, accuracy: 4.6, at: null })).toBe('1.234568,2,5')
    expect(locationText(parseLocation('19.432608,-99.133209')!)).toBe('19.43261, -99.13321')
    for (const bad of ['91,0', '0,181', '19', '1,2,x', '1,2,,2026-02-31T10:00:00Z', '1.1234567,2', '1,2,3,4,5']) expect(parseLocation(bad), bad).toBeNull()
  })

  it('reading: the shape, the measure and the newer version', () => {
    expect(parseReading('12.5,2026-11-28T10:00:00Z,sensor', 'inclination')).toMatchObject({ number: 12.5, origin: 'sensor', fits: true })
    expect(parseReading('95', 'inclination')).toMatchObject({ fits: false, at: null })
    expect(parseReading('10,2026-11-28T10:00:00Z,sensor,ref=nmm', 'heading')).toMatchObject({ fits: false })
    expect(parseReading('10,2026-11-28T10:00:00Z,sensor,ref=nmm,prec=3', 'altitude')).toMatchObject({ fits: true })
    expect(parseReading('999,2026-11-28T10:00:00Z,sensor,f=2', 'inclination')).toMatchObject({ format: 2 })
    for (const bad of ['abc', '1,2026-11-28T10:00:00Z', '1,ayer,sensor', '1,2026-11-28T10:00:00Z,sensor,x']) expect(parseReading(bad), bad).toBeNull()
  })

  it('devices: what is typed to the by-hand literal, according to the format', () => {
    const at = '2026-11-28T10:20:30Z'
    expect(typedDeviceValue('12,50', { format: 'number', unit: 'kg' }, NOW)).toBe(`12.5,${at},mano,u=kg`)
    expect(typedDeviceValue(' ١٢٫٥ ', { format: 'float32' }, NOW)).toBe(`12.5,${at},mano`)
    expect(typedDeviceValue('.5', { format: 'uint8' }, NOW)).toBe(`0.5,${at},mano`)
    expect(typedDeviceValue('0x1a 2b', { format: 'hex' }, NOW)).toBe(`0x1A2B,${at},mano`)
    expect(typedDeviceValue(' a,b% ', { format: 'text' }, NOW)).toBe(`a%2Cb%25,${at},mano`)
    expect(parseDeviceValue(`a%2Cb%25,${at},mano`)).toMatchObject({ text: 'a,b%', origin: 'mano' })
    for (const [text, format] of [['abc', 'number'], ['1,2,3', 'number'], ['1e5', 'float32'], ['1a2', 'hex'], ['  ', 'utf8']] as const) expect(typedDeviceValue(text, { format }, NOW), text).toBeNull()
    expect(deviceNumber(1.0000005)).toBe('1.000001')
    expect(deviceNumber(-0)).toBe('0')
    expect(deviceNumber(1e16)).toBeNull()
  })

  it('devices: what is not a literal, with repeated keys or a stray comma', () => {
    expect(parseDeviceValue('1,2026-11-28T10:20:30Z,aparato,u=kg,x=1')).toMatchObject({ number: 1, unit: 'kg', origin: 'aparato', format: 1 })
    expect(parseDeviceValue('0.10')).toMatchObject({ text: '0.10', number: 0.1, at: null })
    for (const bad of ['', '1,', 'abc,', '12,2026-11-28T10:20:30Z,mano,', '1,2026-11-28T10:20:30Z,mano,u=a,u=b', 'a%zz', '1,2026-11-28T10:20:30Z']) expect(parseDeviceValue(bad), bad).toBeNull()
  })
})

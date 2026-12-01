import { describe, expect, it } from 'vitest'
import { formatCatalogLinkMessage, formatProductMessage } from './format-product-message'

describe('formatProductMessage', () => {
  it('lays out name, referencia, valor and description on separate lines', () => {
    const text = formatProductMessage({
      name: 'Diadema Bluetooth X1',
      sku: 'DB-X1',
      price: 89900,
      currency: 'COP',
      description: 'Sonido estéreo',
    })
    const lines = text.split('\n')
    expect(lines[0]).toBe('*Diadema Bluetooth X1*')
    expect(lines[1]).toBe('Referencia: DB-X1')
    expect(lines[2]).toMatch(/^Valor: /)
    expect(lines[3]).toBe('')
    expect(lines[4]).toBe('Sonido estéreo')
  })

  it('omits referencia and description when empty', () => {
    const text = formatProductMessage({ name: 'Cable', sku: '  ', price: 5, currency: 'USD', description: null })
    expect(text.split('\n')).toHaveLength(2)
    expect(text).not.toContain('Referencia')
  })
})

describe('formatCatalogLinkMessage', () => {
  it('uses the business name and puts the link on its own line', () => {
    expect(formatCatalogLinkMessage('TecnoHogar Electrónica', 'https://x.test/catalog/1')).toBe(
      'Catálogo de productos TecnoHogar Electrónica\nhttps://x.test/catalog/1',
    )
  })

  it('falls back to a generic title without a name', () => {
    expect(formatCatalogLinkMessage(null, 'https://x.test/c')).toBe('Catálogo de productos\nhttps://x.test/c')
  })
})

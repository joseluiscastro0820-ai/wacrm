import { formatCurrency } from '@/lib/currency'

/**
 * Minimal product shape needed to build the WhatsApp text, so both the
 * inbox composer (full `Product` rows) and server-side callers can use it.
 */
export interface ProductMessageInput {
  name: string
  sku?: string | null
  price: number
  currency: string
  description?: string | null
}

/**
 * Neat, customer-facing text for a product, using WhatsApp formatting
 * (*bold*). Example:
 *
 *   *Diadema Bluetooth X1*
 *   Referencia: DB-X1
 *   Valor: $ 89.900
 *
 *   Sonido estéreo, 20 h de batería.
 *
 * "Referencia" is the product's SKU; the line is omitted when empty.
 */
export function formatProductMessage(product: ProductMessageInput): string {
  const lines: string[] = [`*${product.name.trim()}*`]

  const reference = product.sku?.trim()
  if (reference) lines.push(`Referencia: ${reference}`)

  lines.push(`Valor: ${formatCurrency(product.price, product.currency)}`)

  const description = product.description?.trim()
  if (description) lines.push('', description)

  return lines.join('\n')
}

/** Heading + link used when the catalog link is shared with a customer. */
export function formatCatalogLinkMessage(businessName: string | null | undefined, url: string): string {
  const name = businessName?.trim()
  const title = name ? `Catálogo de productos ${name}` : 'Catálogo de productos'
  return `${title}\n${url}`
}

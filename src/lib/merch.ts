import { supabase } from './supabase'
import { formatCOP } from './format'

export type ProductVariant = {
  id: string
  size: string
  stock: number
}

export type ProductSummary = {
  id: string
  slug: string
  name: string
  price_cop: number
  images: string[]
  /** launch day (YYYY-MM-DD, Bogotá); before it the product can't be bought */
  release_on: string | null
}

/** Catalog card: the summary plus whether every size is out of stock. */
export type ProductCard = ProductSummary & { soldOut: boolean }

/** Same rule as the product page: sizes exist and none has stock. */
export const isSoldOut = (variants: { stock: number }[]) =>
  variants.length > 0 && variants.every((v) => v.stock <= 0)

/** Today in Bogotá, as YYYY-MM-DD. */
const todayInBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })

/** "21 de diciembre" while the launch day is still ahead; null once it's on
 *  sale (or has no date). Sales open at 00:00 Bogotá that day. */
export function releaseDay(releaseOn: string | null | undefined): string | null {
  if (!releaseOn || releaseOn <= todayInBogota()) return null
  return new Date(`${releaseOn}T12:00:00Z`).toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
}

/** What a store card shows under the name: launch day, sold out, or price. */
export function cardStatus(p: ProductCard): string {
  const day = releaseDay(p.release_on)
  if (day) return `SALE EL ${day.toUpperCase()}`
  return p.soldOut ? 'AGOTADO' : formatCOP(p.price_cop)
}

export type ProductDetail = ProductSummary & {
  description: string | null
  variants: ProductVariant[]
}

/** Active products for the catalog (RLS already hides inactive ones). */
export async function fetchProducts(): Promise<ProductCard[]> {
  const { data, error } = await supabase
    .from('products')
    .select('id, slug, name, price_cop, images, release_on, variants:product_variants(stock)')
    .eq('active', true)
    .order('created_at', { ascending: false })
  if (error) throw error
  return ((data ?? []) as unknown as (ProductSummary & { variants: { stock: number }[] | null })[]).map(
    ({ variants, ...p }) => ({ ...p, soldOut: isSoldOut(variants ?? []) }),
  )
}

export async function fetchProductBySlug(slug: string): Promise<ProductDetail | null> {
  const { data, error } = await supabase
    .from('products')
    .select('id, slug, name, price_cop, images, release_on, description, variants:product_variants(id, size, stock)')
    .eq('slug', slug)
    .eq('active', true)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const detail = data as unknown as ProductDetail
  // stable size order (common apparel order, then anything else)
  const ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'ÚNICA', 'UNICA']
  detail.variants = [...(detail.variants ?? [])].sort((a, b) => {
    const ia = ORDER.indexOf(a.size.toUpperCase())
    const ib = ORDER.indexOf(b.size.toUpperCase())
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
  })
  return detail
}

/** Re-check current stock for a set of variants (used before checkout). */
export async function fetchVariantStock(
  variantIds: string[],
): Promise<Record<string, number>> {
  if (variantIds.length === 0) return {}
  const { data, error } = await supabase
    .from('product_variants')
    .select('id, stock')
    .in('id', variantIds)
  if (error) throw error
  const map: Record<string, number> = {}
  for (const row of data ?? []) map[row.id as string] = row.stock as number
  return map
}

import { supabase } from './supabase'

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
}

/** Catalog card: the summary plus whether every size is out of stock. */
export type ProductCard = ProductSummary & { soldOut: boolean }

/** Same rule as the product page: sizes exist and none has stock. */
export const isSoldOut = (variants: { stock: number }[]) =>
  variants.length > 0 && variants.every((v) => v.stock <= 0)

export type ProductDetail = ProductSummary & {
  description: string | null
  variants: ProductVariant[]
}

/** Active products for the catalog (RLS already hides inactive ones). */
export async function fetchProducts(): Promise<ProductCard[]> {
  const { data, error } = await supabase
    .from('products')
    .select('id, slug, name, price_cop, images, variants:product_variants(stock)')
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
    .select('id, slug, name, price_cop, images, description, variants:product_variants(id, size, stock)')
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

-- ============================================================================
-- NO.ID RECORDS — two new shirts from NOIDENTITYWEB.pdf, listed as sold out
--
-- Photos live in the site itself (public/merch/<slug>/1-3.webp, from
-- Contenido/MERCH) — the same plain URLs the Gestión → Merch editor stores,
-- so they can be swapped or removed there like any other photo.
-- Every size starts at stock 0, which the store shows as AGOTADO; give a size
-- stock in Gestión → Merch to open sales. The price is a placeholder (same
-- as the other shirts) until the label sets the real one.
-- Idempotent: an existing slug or size is left untouched.
-- ============================================================================

insert into public.products (slug, name, description, price_cop, images, active)
values
  (
    'camiseta-estrella-negra',
    'Camiseta — Estrella Negra',
    'Camiseta negra. Estrella en spray rojo con la firma NO.ID en la espalda y '
    || 'logo NO.ID al frente. Edición limitada de 25.',
    120000,
    array[
      'https://noidentityrecords.com/merch/camiseta-estrella-negra/1.webp',
      'https://noidentityrecords.com/merch/camiseta-estrella-negra/2.webp',
      'https://noidentityrecords.com/merch/camiseta-estrella-negra/3.webp'
    ],
    true
  ),
  (
    'camiseta-estrella-blanca',
    'Camiseta — Estrella Blanca',
    'Camiseta blanca. Bola disco en semitono azul con destellos rojos y la frase '
    || '«Fexs, graciosxs y con buen gusto musical» en la espalda; logo NO.ID azul '
    || 'al frente. Edición limitada de 25.',
    120000,
    array[
      'https://noidentityrecords.com/merch/camiseta-estrella-blanca/1.webp',
      'https://noidentityrecords.com/merch/camiseta-estrella-blanca/2.webp',
      'https://noidentityrecords.com/merch/camiseta-estrella-blanca/3.webp'
    ],
    true
  )
on conflict (slug) do nothing;

insert into public.product_variants (product_id, size, stock)
select p.id, s.size, 0
from public.products p
cross join (values ('S'), ('M'), ('L'), ('XL')) as s (size)
where p.slug in ('camiseta-estrella-negra', 'camiseta-estrella-blanca')
on conflict (product_id, size) do nothing;

-- check: both shirts, 4 sizes each, 0 stock
select p.name, count(v.id) as tallas, coalesce(sum(v.stock), 0) as stock
from public.products p
left join public.product_variants v on v.product_id = p.id
where p.slug in ('camiseta-estrella-negra', 'camiseta-estrella-blanca')
group by p.name;

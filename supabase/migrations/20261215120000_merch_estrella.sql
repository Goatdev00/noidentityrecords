-- ============================================================================
-- NO.ID RECORDS — release dates for merch + the Estrella and Bola Disco shirts
--
-- 1. products.release_on: optional launch day. Until then the store shows
--    "SALE EL 21 DE DICIEMBRE" (card and product page) and won't add the
--    product to the cart, whatever its stock — so stock can be loaded
--    early and sales open by themselves that day (Bogotá date). Editable in
--    Gestión → Merch. NOTE for phase 6: create-payment must also refuse
--    products whose release_on is still in the future.
-- 2. The two new shirts from NOIDENTITYWEB.pdf, out on 2026-12-21. Photos
--    live in the site itself (public/merch/<slug>/1-3.webp) — the same plain
--    URLs the Gestión → Merch editor stores. Sizes S–XL at stock 0. The price
--    is a placeholder (same as the other shirts) until the label sets it.
--    The white shirt was first published as "Camiseta — Estrella Blanca"
--    (slug camiseta-estrella-blanca) and renamed to Bola Disco by the label in
--    Gestión → Merch, which also moves the slug; its photos keep their
--    original folder (public/merch/camiseta-estrella-blanca/).
--
-- Idempotent and safe to re-run: existing products, sizes, stock and any
-- release date already set are left untouched.
-- ============================================================================

alter table public.products add column if not exists release_on date;

comment on column public.products.release_on is
  'Launch day (Bogotá). Before it the store shows the date and blocks the cart.';

insert into public.products (slug, name, description, price_cop, images, active, release_on)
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
    true,
    date '2026-12-21'
  ),
  (
    'camiseta-bola-disco',
    'Camiseta — Bola Disco',
    'Camiseta blanca. Bola disco en semitono azul con destellos rojos y la frase '
    || '«Fexs, graciosxs y con buen gusto musical» en la espalda; logo NO.ID azul '
    || 'al frente. Edición limitada de 25.',
    120000,
    array[
      'https://noidentityrecords.com/merch/camiseta-estrella-blanca/1.webp',
      'https://noidentityrecords.com/merch/camiseta-estrella-blanca/2.webp',
      'https://noidentityrecords.com/merch/camiseta-estrella-blanca/3.webp'
    ],
    true,
    date '2026-12-21'
  )
on conflict (slug) do nothing;

-- in case the shirts were created by the first version of this file (no date)
update public.products
set release_on = date '2026-12-21'
where slug in ('camiseta-estrella-negra', 'camiseta-bola-disco')
  and release_on is null;

insert into public.product_variants (product_id, size, stock)
select p.id, s.size, 0
from public.products p
cross join (values ('S'), ('M'), ('L'), ('XL')) as s (size)
where p.slug in ('camiseta-estrella-negra', 'camiseta-bola-disco')
on conflict (product_id, size) do nothing;

-- check: both shirts, 4 sizes, 0 stock, out on the 21st
select p.name, p.release_on as sale, count(v.id) as tallas, coalesce(sum(v.stock), 0) as stock
from public.products p
left join public.product_variants v on v.product_id = p.id
where p.slug in ('camiseta-estrella-negra', 'camiseta-bola-disco')
group by p.name, p.release_on;

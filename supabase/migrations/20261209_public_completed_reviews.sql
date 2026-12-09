-- Public read-only feed of ratings left by customers after completed visits.
-- Each appointment has a single review; do not expose names, contact details,
-- free-form comments, or appointment identifiers to anonymous visitors.
create or replace function public.public_completed_reviews()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(to_jsonb(feed) order by feed.rated_at desc, feed.id desc), '[]'::jsonb)
  from (
    select r.id, r.rating, r.updated_at as rated_at,
      array_agg(distinct item.service_name order by item.service_name) as services
    from public.appointment_reviews r
    join public.appointments a on a.id = r.appointment_id and a.status = 'completed'
    join public.appointment_items item on item.appointment_id = a.id
    group by r.id, r.rating, r.updated_at
    order by r.updated_at desc, r.id desc
    limit 30
  ) feed;
$$;

revoke all on function public.public_completed_reviews() from public;
grant execute on function public.public_completed_reviews() to anon, authenticated;
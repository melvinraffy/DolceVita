-- Show only masked initials in the public completed-visit ratings feed.
-- Never return full profile names, contact details, review text, or appointment IDs.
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
      array_agg(distinct item.service_name order by item.service_name) as services,
      case when btrim(coalesce(p.first_name, '')) = '' and btrim(coalesce(p.last_name, '')) = ''
        then 'Verified customer'
        else concat_ws(' ',
          case when btrim(coalesce(p.first_name, '')) <> '' then left(btrim(p.first_name), 1) || '****' end,
          case when btrim(coalesce(p.last_name, '')) <> '' then left(btrim(p.last_name), 1) || '****' end)
      end as customer_name
    from public.appointment_reviews r
    join public.appointments a on a.id = r.appointment_id and a.status = 'completed'
    join public.profiles p on p.id = a.customer_id
    join public.appointment_items item on item.appointment_id = a.id
    group by r.id, r.rating, r.updated_at, p.first_name, p.last_name
    order by r.updated_at desc, r.id desc
    limit 30
  ) feed;
$$;

revoke all on function public.public_completed_reviews() from public;
grant execute on function public.public_completed_reviews() to anon, authenticated;
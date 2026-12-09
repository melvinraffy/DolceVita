-- Only aggregate verified reviews of completed appointments for the public service menu.
-- Do not expose customer names, review text, or individual appointment records.
create or replace function public.public_service_ratings()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(to_jsonb(summary) order by summary.service_id), '[]'::jsonb)
  from (
    select item.service_id, round(avg(r.rating)::numeric, 1) as average_rating,
           count(*)::integer as rating_count
    from (
      select distinct appointment_id, service_id
      from public.appointment_items
      where service_id is not null
    ) item
    join public.appointments a on a.id = item.appointment_id and a.status = 'completed'
    join public.appointment_reviews r on r.appointment_id = a.id
    group by item.service_id
  ) summary;
$$;

revoke all on function public.public_service_ratings() from public;
grant execute on function public.public_service_ratings() to anon, authenticated;
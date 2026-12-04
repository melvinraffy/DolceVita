-- Customer reviews, staff service designations, duration-aware booking, and owner financial reporting.

create table if not exists public.staff_service_assignments (
  staff_id uuid not null references public.profiles(id) on delete cascade,
  service_id bigint not null references public.services(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (staff_id, service_id)
);

alter table public.appointments add column if not exists staff_id uuid references public.profiles(id);
create index if not exists appointments_staff_schedule_idx on public.appointments(staff_id, appointment_date, start_time);

create table if not exists public.appointment_reviews (
  id bigint generated always as identity primary key,
  appointment_id bigint not null unique references public.appointments(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  review text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id bigint generated always as identity primary key,
  expense_date date not null default current_date,
  category text not null,
  description text,
  amount numeric(10,2) not null check (amount > 0),
  recorded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.cash_drawer_checks (
  id bigint generated always as identity primary key,
  check_date date not null unique default current_date,
  expected_cash numeric(10,2) not null,
  counted_cash numeric(10,2) not null,
  variance numeric(10,2) not null,
  notes text,
  checked_by uuid not null references public.profiles(id),
  checked_at timestamptz not null default now()
);

alter table public.staff_service_assignments enable row level security;
alter table public.appointment_reviews enable row level security;
alter table public.expenses enable row level security;
alter table public.cash_drawer_checks enable row level security;

create policy "staff service assignment read" on public.staff_service_assignments for select to authenticated using (public.is_staff());
create policy "admin staff service assignment" on public.staff_service_assignments for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "review read" on public.appointment_reviews for select to authenticated using (customer_id=auth.uid() or public.is_staff());
create policy "expense admin read" on public.expenses for select to authenticated using (public.is_admin());
create policy "cash drawer admin read" on public.cash_drawer_checks for select to authenticated using (public.is_admin());

create or replace function public.app_bootstrap() returns jsonb language plpgsql security definer set search_path=public as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id=auth.uid();
  if p.id is null or p.status<>'active' then raise exception 'Your account is not active.'; end if;
  return jsonb_build_object(
    'user',to_jsonb(p),
    'users',case when p.role in('staff','admin') then coalesce((select jsonb_agg(to_jsonb(x)) from public.profiles x),'[]') else coalesce((select jsonb_agg(to_jsonb(x)) from public.profiles x where x.role='staff' and x.status='active'),'[]') end,
    'categories',coalesce((select jsonb_agg(to_jsonb(c)) from public.service_categories c),'[]'),
    'services',coalesce((select jsonb_agg(to_jsonb(s)) from public.services s),'[]'),
    'staff_service_assignments',coalesce((select jsonb_agg(to_jsonb(x)) from public.staff_service_assignments x),'[]'),
    'appointments',coalesce((select jsonb_agg(to_jsonb(a)||jsonb_build_object(
      'items',coalesce((select jsonb_agg(to_jsonb(ai)) from public.appointment_items ai where ai.appointment_id=a.id),'[]'),
      'sale',(select to_jsonb(s) from public.sales s where s.appointment_id=a.id),
      'review',(select to_jsonb(r) from public.appointment_reviews r where r.appointment_id=a.id)
    )) from public.appointments a where p.role<>'customer' or a.customer_id=p.id),'[]'),
    'inquiries',coalesce((select jsonb_agg(to_jsonb(i)||jsonb_build_object('messages',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.customer_inquiry_messages m where m.inquiry_id=i.id),'[]')) order by i.updated_at desc) from public.customer_inquiries i where p.role<>'customer' or i.customer_id=p.id),'[]'),
    'sales',case when p.role='admin' then coalesce((select jsonb_agg(to_jsonb(s)) from public.sales s),'[]') else '[]'::jsonb end,
    'expenses',case when p.role='admin' then coalesce((select jsonb_agg(to_jsonb(e) order by e.expense_date desc,e.id desc) from public.expenses e),'[]') else '[]'::jsonb end,
    'cash_drawer_checks',case when p.role='admin' then coalesce((select jsonb_agg(to_jsonb(c) order by c.check_date desc) from public.cash_drawer_checks c),'[]') else '[]'::jsonb end
  );
end$$;

create or replace function public.create_appointment(request jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare a bigint; total numeric:=0; duration integer:=0; s public.services; service_id bigint; selected_staff uuid:=nullif(request->>'staff_id','')::uuid; requested_date date:=(request->>'appointment_date')::date; requested_time time:=(request->>'start_time')::time;
begin
  if selected_staff is null then raise exception 'Choose your preferred staff member.'; end if;
  if not exists(select 1 from public.profiles where id=selected_staff and role='staff' and status='active') then raise exception 'That staff member is unavailable.'; end if;
  for service_id in select distinct jsonb_array_elements_text(request->'service_ids')::bigint loop
    select * into s from public.services where id=service_id and is_active and is_available;
    if s.id is null then raise exception 'A selected service is unavailable.'; end if;
    if not exists(select 1 from public.staff_service_assignments where staff_id=selected_staff and service_id=s.id) then raise exception 'The selected staff member is not designated for every chosen service.'; end if;
    total:=total+s.price; duration:=duration+s.duration_minutes;
  end loop;
  if duration=0 then raise exception 'Select at least one service.'; end if;
  if requested_time + make_interval(mins=>duration) > time '18:00' then raise exception 'Choose an earlier start time for the selected service duration.'; end if;
  if exists(select 1 from public.appointments existing where existing.staff_id=selected_staff and existing.appointment_date=requested_date and existing.status in('pending','confirmed') and requested_time < existing.start_time + make_interval(mins=>existing.estimated_duration_minutes) and existing.start_time < requested_time + make_interval(mins=>duration)) then raise exception 'That staff member is already booked during part of this service.'; end if;
  insert into public.appointments(booking_reference,customer_id,staff_id,appointment_date,start_time,estimated_total,estimated_duration_minutes,contact_number,notes) values('DV-'||to_char(now(),'YYMMDD')||'-'||substr(gen_random_uuid()::text,1,6),auth.uid(),selected_staff,requested_date,requested_time,total,duration,request->>'contact_number',nullif(request->>'notes','')) returning id into a;
  for service_id in select distinct jsonb_array_elements_text(request->'service_ids')::bigint loop select * into s from public.services where id=service_id; insert into public.appointment_items(appointment_id,service_id,service_name,unit_price,duration_minutes,line_total) values(a,s.id,s.name,s.price,s.duration_minutes,s.price); end loop;
  return jsonb_build_object('appointment_id',a,'message','Appointment requested.');
end$$;

create or replace function public.save_appointment_review(appointment bigint, score smallint, body text default null) returns jsonb language plpgsql security definer set search_path=public as $$
begin
  if score not between 1 and 5 then raise exception 'Choose a rating from 1 to 5.'; end if;
  if not exists(select 1 from public.appointments where id=appointment and customer_id=auth.uid() and status='completed') then raise exception 'Only completed appointments can be reviewed.'; end if;
  insert into public.appointment_reviews(appointment_id,customer_id,rating,review) values(appointment,auth.uid(),score,nullif(trim(body),'')) on conflict(appointment_id) do update set rating=excluded.rating,review=excluded.review,updated_at=now();
  return jsonb_build_object('message','Thank you for sharing your review.');
end$$;

create or replace function public.save_staff_services(staff_id uuid, service_ids jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'Administrator access is required.'; end if;
  if not exists(select 1 from public.profiles where id=staff_id and role='staff' and status='active') then raise exception 'Choose an active staff member.'; end if;
  delete from public.staff_service_assignments where staff_service_assignments.staff_id=save_staff_services.staff_id;
  insert into public.staff_service_assignments(staff_id,service_id) select staff_id,value::bigint from jsonb_array_elements_text(coalesce(service_ids,'[]'::jsonb)) value join public.services s on s.id=value::bigint where s.is_active and s.is_available;
  return jsonb_build_object('message','Staff service designations saved.');
end$$;

create or replace function public.create_expense(request jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'Administrator access is required.'; end if;
  if coalesce(trim(request->>'category'),'')='' or coalesce((request->>'amount')::numeric,0)<=0 then raise exception 'Enter an expense category and amount greater than zero.'; end if;
  insert into public.expenses(expense_date,category,description,amount,recorded_by) values(coalesce(nullif(request->>'expense_date','')::date,current_date),trim(request->>'category'),nullif(trim(request->>'description'),''),(request->>'amount')::numeric,auth.uid());
  return jsonb_build_object('message','Expense saved.');
end$$;

create or replace function public.close_cash_drawer(request jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare check_day date:=coalesce(nullif(request->>'check_date','')::date,current_date); expected numeric; counted numeric:=(request->>'counted_cash')::numeric;
begin
  if not public.is_admin() then raise exception 'Administrator access is required.'; end if;
  if counted is null then raise exception 'Enter the counted cash amount.'; end if;
  select coalesce(sum(actual_total) filter(where payment_method='cash'),0) into expected from public.sales where collected_at::date=check_day;
  insert into public.cash_drawer_checks(check_date,expected_cash,counted_cash,variance,notes,checked_by) values(check_day,expected,counted,counted-expected,nullif(trim(request->>'notes'),''),auth.uid()) on conflict(check_date) do update set expected_cash=excluded.expected_cash,counted_cash=excluded.counted_cash,variance=excluded.variance,notes=excluded.notes,checked_by=excluded.checked_by,checked_at=now();
  return jsonb_build_object('message','End-of-day cash drawer check saved.','expected_cash',expected,'variance',counted-expected);
end$$;

grant execute on function public.create_appointment(jsonb),public.save_appointment_review(bigint,smallint,text),public.save_staff_services(uuid,jsonb),public.create_expense(jsonb),public.close_cash_drawer(jsonb) to authenticated;
-- Specialists perform services without authentication; staff profiles remain reception/cashier logins.
-- Apply after 20261204_customer_reviews_staff_reports.sql and 20261205_specialist_availability.sql.
create table if not exists public.specialists (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.specialist_service_assignments (
  specialist_id uuid not null references public.specialists(id) on delete cascade,
  service_id bigint not null references public.services(id) on delete cascade,
  primary key (specialist_id, service_id)
);
alter table public.appointments add column if not exists specialist_id uuid references public.specialists(id);
create index if not exists appointments_specialist_schedule_idx on public.appointments(specialist_id, appointment_date, start_time);
alter table public.specialists enable row level security;
alter table public.specialist_service_assignments enable row level security;
-- Customers may see active names and their service designations, never staff account details.
create policy "active specialist read" on public.specialists for select to authenticated using (is_active or public.is_admin());
create policy "specialist assignments read" on public.specialist_service_assignments for select to authenticated using (exists (select 1 from public.specialists s where s.id=specialist_id and s.is_active) or public.is_admin());
revoke all on public.specialists, public.specialist_service_assignments from anon, authenticated;
grant select on public.specialists, public.specialist_service_assignments to authenticated;

create or replace function public.create_specialist(specialist_name text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare new_id uuid;
begin
  if not public.is_admin() then raise exception 'Administrator access is required.'; end if;
  if length(trim(coalesce(specialist_name,''))) < 1 or length(trim(specialist_name)) > 120 then raise exception 'Enter a specialist name (up to 120 characters).'; end if;
  insert into public.specialists(name) values(trim(specialist_name)) returning id into new_id;
  return jsonb_build_object('id',new_id,'message','Specialist added. Assign their services to make them bookable.');
end$$;

create or replace function public.save_specialist_services(specialist_id uuid, service_ids jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare ids bigint[];
begin
  if not public.is_admin() then raise exception 'Administrator access is required.'; end if;
  perform 1 from public.specialists s where s.id=save_specialist_services.specialist_id for update;
  if not found then raise exception 'Specialist not found.'; end if;
  if jsonb_typeof(service_ids) is distinct from 'array' then raise exception 'Choose a list of services.'; end if;
  select coalesce(array_agg(distinct v.value::bigint),'{}'::bigint[]) into ids from jsonb_array_elements_text(service_ids) as v(value);
  if exists (select 1 from unnest(ids) as chosen(service_id) left join public.services s on s.id=chosen.service_id and s.is_active and s.is_available where s.id is null) then
    raise exception 'One or more selected services are unavailable.';
  end if;
  delete from public.specialist_service_assignments a where a.specialist_id=save_specialist_services.specialist_id;
  insert into public.specialist_service_assignments(specialist_id,service_id) select save_specialist_services.specialist_id,chosen.service_id from unnest(ids) as chosen(service_id);
  return jsonb_build_object('message','Specialist services saved.');
end$$;

create or replace function public.set_specialist_active(specialist_id uuid, active boolean) returns jsonb
language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'Administrator access is required.'; end if;
  update public.specialists s set is_active=active where s.id=set_specialist_active.specialist_id;
  if not found then raise exception 'Specialist not found.'; end if;
  return jsonb_build_object('message',case when active then 'Specialist activated.' else 'Specialist deactivated. Existing bookings remain on record.' end);
end$$;

-- Replace the old bootstrap with the same operational data plus non-login specialists.
create or replace function public.app_bootstrap() returns jsonb language plpgsql security definer set search_path=public as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id=auth.uid();
  if p.id is null or p.status<>'active' then raise exception 'Your account is not active.'; end if;
  return jsonb_build_object(
    'user',to_jsonb(p),
    'users',case when p.role in('staff','admin') then coalesce((select jsonb_agg(to_jsonb(x)) from public.profiles x),'[]') else jsonb_build_array(to_jsonb(p)) end,
    'categories',coalesce((select jsonb_agg(to_jsonb(c)) from public.service_categories c),'[]'),
    'services',coalesce((select jsonb_agg(to_jsonb(s)) from public.services s),'[]'),
    'specialists',coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from public.specialists x where x.is_active or p.role='admin'),'[]'),
    'specialist_service_assignments',coalesce((select jsonb_agg(to_jsonb(x)) from public.specialist_service_assignments x join public.specialists s on s.id=x.specialist_id where s.is_active or p.role='admin'),'[]'),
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

create or replace function public.specialist_busy_times(specialist uuid, on_date date) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and role='customer' and status='active') then raise exception 'An active customer account is required.'; end if;
  if not exists(select 1 from public.specialists s where s.id=specialist and s.is_active) then raise exception 'This salon specialist is not available.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('start_time',a.start_time,'estimated_duration_minutes',a.estimated_duration_minutes))
    from public.appointments a where a.specialist_id=specialist and a.appointment_date=on_date and a.status in('pending','confirmed')),'[]'::jsonb);
end$$;

-- Serialize bookings on the specialist row; staff_id is intentionally not set for new bookings.
create or replace function public.create_appointment(request jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare a bigint; total numeric:=0; duration integer:=0; s public.services; service_id bigint; selected_specialist uuid:=nullif(request->>'specialist_id','')::uuid; requested_date date:=nullif(request->>'appointment_date','')::date; requested_time time:=nullif(request->>'start_time','')::time;
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and role='customer' and status='active') then raise exception 'An active customer account is required.'; end if;
  if selected_specialist is null then raise exception 'Choose your preferred salon specialist.'; end if;
  perform 1 from public.specialists x where x.id=selected_specialist and x.is_active for update;
  if not found then raise exception 'This salon specialist is not available.'; end if;
  if requested_date is null or requested_time is null or requested_date < (now() at time zone 'Asia/Manila')::date or (requested_date+requested_time) <= (now() at time zone 'Asia/Manila') then raise exception 'Choose a future date and time.'; end if;
  if requested_time < time '09:00' then raise exception 'Choose a start time from 9:00 AM.'; end if;
  for service_id in select distinct jsonb_array_elements_text(request->'service_ids')::bigint loop
    select * into s from public.services where id=service_id and is_active and is_available;
    if s.id is null then raise exception 'A selected service is unavailable.'; end if;
    if not exists(select 1 from public.specialist_service_assignments x where x.specialist_id=selected_specialist and x.service_id=s.id) then raise exception 'The selected salon specialist is not designated for every chosen service.'; end if;
    total:=total+s.price; duration:=duration+s.duration_minutes;
  end loop;
  if duration=0 then raise exception 'Select at least one service.'; end if;
  if duration>540 or requested_time + make_interval(mins=>duration) > time '18:00' then raise exception 'The salon specialist you have chosen will be unavailable on the date you prefer. Choose another date, time, or salon specialist to continue with your online booking appointment.'; end if;
  if exists(select 1 from public.appointments existing where existing.specialist_id=selected_specialist and existing.appointment_date=requested_date and existing.status in('pending','confirmed') and requested_time < existing.start_time + make_interval(mins=>existing.estimated_duration_minutes) and existing.start_time < requested_time + make_interval(mins=>duration)) then raise exception 'The salon specialist you have chosen will be unavailable on the date you prefer. Choose another date, time, or salon specialist to continue with your online booking appointment.'; end if;
  insert into public.appointments(booking_reference,customer_id,specialist_id,appointment_date,start_time,estimated_total,estimated_duration_minutes,contact_number,notes) values('DV-'||to_char(now(),'YYMMDD')||'-'||substr(gen_random_uuid()::text,1,6),auth.uid(),selected_specialist,requested_date,requested_time,total,duration,request->>'contact_number',nullif(request->>'notes','')) returning id into a;
  for service_id in select distinct jsonb_array_elements_text(request->'service_ids')::bigint loop select * into s from public.services where id=service_id; insert into public.appointment_items(appointment_id,service_id,service_name,unit_price,duration_minutes,line_total) values(a,s.id,s.name,s.price,s.duration_minutes,s.price); end loop;
  return jsonb_build_object('appointment_id',a,'message','Appointment requested.');
end$$;

-- A reschedule must lock the same specialist row used by new bookings.
create or replace function public.customer_reschedule_appointment(appointment bigint, new_date date, new_time time) returns jsonb
language plpgsql security definer set search_path=public as $$
declare booking public.appointments;
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and role='customer' and status='active') then raise exception 'An active customer account is required.'; end if;
  select * into booking from public.appointments where id=appointment and customer_id=auth.uid();
  if not found then raise exception 'Appointment not found.'; end if;
  if booking.status not in('pending','confirmed') then raise exception 'Only pending or confirmed appointments can be rescheduled.'; end if;
  if new_date is null or new_time is null or new_date < (now() at time zone 'Asia/Manila')::date or (new_date+new_time) <= (now() at time zone 'Asia/Manila') then raise exception 'Choose a future appointment date and time (Manila time).'; end if;
  if new_time < time '09:00' or new_time > time '17:00' or extract(minute from new_time)<>0 or extract(second from new_time)<>0 or new_time+make_interval(mins=>booking.estimated_duration_minutes)>time '18:00' then raise exception 'Choose an available hourly start time between 9 AM and 5 PM that fits the service duration.'; end if;
  if new_date=booking.appointment_date and new_time=booking.start_time then raise exception 'Choose a different date or time.'; end if;
  if booking.specialist_id is not null then
    perform 1 from public.specialists s where s.id=booking.specialist_id and s.is_active for update;
    if not found then raise exception 'The assigned specialist is unavailable. Please contact the salon.'; end if;
  elsif booking.staff_id is not null then
    perform 1 from public.profiles p where p.id=booking.staff_id for update;
  end if;
  select * into booking from public.appointments where id=appointment and customer_id=auth.uid() for update;
  if booking.status not in('pending','confirmed') then raise exception 'Only pending or confirmed appointments can be rescheduled.'; end if;
  if new_date=booking.appointment_date and new_time=booking.start_time then raise exception 'Choose a different date or time.'; end if;
  if exists(select 1 from public.appointments other where other.id<>booking.id and other.status in('pending','confirmed') and other.appointment_date=new_date and (case when booking.specialist_id is not null then other.specialist_id=booking.specialist_id when booking.staff_id is not null then other.staff_id=booking.staff_id else true end) and new_time < other.start_time+make_interval(mins=>other.estimated_duration_minutes) and other.start_time < new_time+make_interval(mins=>booking.estimated_duration_minutes)) then raise exception 'That time is already booked. Please choose another slot.'; end if;
  update public.appointments set appointment_date=new_date,start_time=new_time,status='pending',updated_at=now() where id=booking.id;
  insert into public.appointment_status_history(appointment_id,status,changed_by,notes) values(booking.id,'pending',auth.uid(),'Customer requested a new date and time; staff confirmation required.');
  return jsonb_build_object('message','Reschedule requested. Your new time is pending staff confirmation.');
end$$;

revoke all on function public.create_specialist(text),public.save_specialist_services(uuid,jsonb),public.set_specialist_active(uuid,boolean) from public;
grant execute on function public.create_specialist(text),public.save_specialist_services(uuid,jsonb),public.set_specialist_active(uuid,boolean) to authenticated;
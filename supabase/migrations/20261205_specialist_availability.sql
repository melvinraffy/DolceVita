-- Expose only occupied time ranges, not other customers' appointment records.
create or replace function public.specialist_busy_times(specialist uuid, on_date date)
returns jsonb
language plpgsql stable security definer set search_path=public
as $$
begin
  if not exists (select 1 from public.profiles where id=auth.uid() and role='customer' and status='active') then
    raise exception 'An active customer account is required.';
  end if;
  if not exists (select 1 from public.profiles where id=specialist and role='staff' and status='active') then
    raise exception 'This salon specialist is not available.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('start_time',a.start_time,'estimated_duration_minutes',a.estimated_duration_minutes))
    from public.appointments a
    where a.staff_id=specialist and a.appointment_date=on_date and a.status in ('pending','confirmed')
  ),'[]'::jsonb);
end;
$$;

revoke all on function public.specialist_busy_times(uuid,date) from public;
grant execute on function public.specialist_busy_times(uuid,date) to authenticated;

-- Lock the specialist before the overlap check: concurrent requests and reschedules
-- for the same specialist serialize on the same profiles row.
create or replace function public.create_appointment(request jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare a bigint; total numeric:=0; duration integer:=0; s public.services; service_id bigint; selected_staff uuid:=nullif(request->>'staff_id','')::uuid; requested_date date:=(request->>'appointment_date')::date; requested_time time:=(request->>'start_time')::time;
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and role='customer' and status='active') then raise exception 'An active customer account is required.'; end if;
  if selected_staff is null then raise exception 'Choose your preferred salon specialist.'; end if;
  perform 1 from public.profiles where id=selected_staff and role='staff' and status='active' for update;
  if not found then raise exception 'This salon specialist is not available.'; end if;
  if requested_date is null or requested_time is null or requested_date<current_date then raise exception 'Choose a future date and time.'; end if;
  if requested_time<time '09:00' then raise exception 'Choose a start time from 9:00 AM.'; end if;
  for service_id in select distinct jsonb_array_elements_text(request->'service_ids')::bigint loop
    select * into s from public.services where id=service_id and is_active and is_available;
    if s.id is null then raise exception 'A selected service is unavailable.'; end if;
    if not exists(select 1 from public.staff_service_assignments where staff_id=selected_staff and service_id=s.id) then raise exception 'The selected salon specialist is not designated for every chosen service.'; end if;
    total:=total+s.price; duration:=duration+s.duration_minutes;
  end loop;
  if duration=0 then raise exception 'Select at least one service.'; end if;
  if duration>540 or requested_time + make_interval(mins=>duration) > time '18:00' then raise exception 'The salon specialist you have chosen will be unavailable on the date you prefer. Choose another date, time, or salon specialist to continue with your online booking appointment.'; end if;
  if exists(select 1 from public.appointments existing where existing.staff_id=selected_staff and existing.appointment_date=requested_date and existing.status in('pending','confirmed') and requested_time < existing.start_time + make_interval(mins=>existing.estimated_duration_minutes) and existing.start_time < requested_time + make_interval(mins=>duration)) then raise exception 'The salon specialist you have chosen will be unavailable on the date you prefer. Choose another date, time, or salon specialist to continue with your online booking appointment.'; end if;
  insert into public.appointments(booking_reference,customer_id,staff_id,appointment_date,start_time,estimated_total,estimated_duration_minutes,contact_number,notes) values('DV-'||to_char(now(),'YYMMDD')||'-'||substr(gen_random_uuid()::text,1,6),auth.uid(),selected_staff,requested_date,requested_time,total,duration,request->>'contact_number',nullif(request->>'notes','')) returning id into a;
  for service_id in select distinct jsonb_array_elements_text(request->'service_ids')::bigint loop select * into s from public.services where id=service_id; insert into public.appointment_items(appointment_id,service_id,service_name,unit_price,duration_minutes,line_total) values(a,s.id,s.name,s.price,s.duration_minutes,s.price); end loop;
  return jsonb_build_object('appointment_id',a,'message','Appointment requested.');
end$$;

revoke all on function public.create_appointment(jsonb) from public;
grant execute on function public.create_appointment(jsonb) to authenticated;
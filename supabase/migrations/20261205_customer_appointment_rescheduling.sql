-- Customer-owned, unfinished appointments may request a different future slot.
create or replace function public.customer_reschedule_appointment(appointment bigint, new_date date, new_time time)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  booking public.appointments;
begin
  if not exists (
    select 1 from public.profiles
    where id=auth.uid() and role='customer' and status='active'
  ) then
    raise exception 'An active customer account is required.';
  end if;

  select * into booking from public.appointments
  where id=appointment and customer_id=auth.uid();
  if not found then raise exception 'Appointment not found.'; end if;
  if booking.status not in ('pending','confirmed') then
    raise exception 'Only pending or confirmed appointments can be rescheduled.';
  end if;
  if new_date is null or new_time is null or
     new_date < (now() at time zone 'Asia/Manila')::date or
     (new_date + new_time) <= (now() at time zone 'Asia/Manila') then
    raise exception 'Choose a future appointment date and time (Manila time).';
  end if;
  if new_time < time '08:00' or new_time > time '17:00' or
     extract(minute from new_time) <> 0 or extract(second from new_time) <> 0 or
     new_time + make_interval(mins=>booking.estimated_duration_minutes) > time '18:00' then
    raise exception 'Choose an available hourly start time between 8 AM and 5 PM that fits the service duration.';
  end if;
  if new_date=booking.appointment_date and new_time=booking.start_time then
    raise exception 'Choose a different date or time.';
  end if;
  -- Serialize reschedules for the same staff member before checking overlap.
  -- The booking RPC currently checks availability separately; concurrent booking
  -- requests may require additional database-wide locking to avoid races.
  if booking.staff_id is not null then
    perform 1 from public.profiles where id=booking.staff_id for update;
    if not found or not exists (
      select 1 from public.profiles where id=booking.staff_id and role='staff' and status='active'
    ) then raise exception 'The assigned staff member is unavailable. Please contact the salon.'; end if;
  end if;
  select * into booking from public.appointments
  where id=appointment and customer_id=auth.uid()
  for update;
  if booking.status not in ('pending','confirmed') then
    raise exception 'Only pending or confirmed appointments can be rescheduled.';
  end if;
  if new_date=booking.appointment_date and new_time=booking.start_time then
    raise exception 'Choose a different date or time.';
  end if;
  if exists (
    select 1 from public.appointments other
    where other.id<>booking.id
      and other.status in ('pending','confirmed')
      and other.appointment_date=new_date
      and (booking.staff_id is null or other.staff_id=booking.staff_id)
      and new_time < other.start_time + make_interval(mins=>other.estimated_duration_minutes)
      and other.start_time < new_time + make_interval(mins=>booking.estimated_duration_minutes)
  ) then raise exception 'That time is already booked. Please choose another slot.'; end if;

  update public.appointments
  set appointment_date=new_date, start_time=new_time, status='pending', updated_at=now()
  where id=booking.id;
  insert into public.appointment_status_history(appointment_id,status,changed_by,notes)
  values(booking.id,'pending',auth.uid(),'Customer requested a new date and time; staff confirmation required.');
  return jsonb_build_object('message','Reschedule requested. Your new time is pending staff confirmation.');
end;
$$;

revoke all on function public.customer_reschedule_appointment(bigint,date,time) from public;
grant execute on function public.customer_reschedule_appointment(bigint,date,time) to authenticated;
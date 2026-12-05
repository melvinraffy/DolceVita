-- Apply after 20261206_separate_service_specialists.sql.
alter table public.specialists add column if not exists photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('specialist-photos', 'specialist-photos', true, 52428800, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true, file_size_limit=52428800, allowed_mime_types=excluded.allowed_mime_types;

create policy "specialist photo public read" on storage.objects for select to public
using (bucket_id='specialist-photos');
create policy "admin specialist photo upload" on storage.objects for insert to authenticated
with check (bucket_id='specialist-photos' and public.is_admin() and (storage.foldername(name))[1]='specialists');
create policy "admin specialist photo cleanup" on storage.objects for delete to authenticated
using (bucket_id='specialist-photos' and public.is_admin() and (storage.foldername(name))[1]='specialists');

create or replace function public.set_specialist_photo(specialist_id uuid, photo_path text)
returns jsonb language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'Administrator access is required.'; end if;
  if photo_path is null or photo_path !~ ('^specialists/' || set_specialist_photo.specialist_id::text || '/[0-9a-f-]{36}[.](jpg|png|webp)$') then
    raise exception 'Invalid specialist photo path.';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id='specialist-photos' and o.name=photo_path) then
    raise exception 'Upload the specialist photo before saving it.';
  end if;
  update public.specialists s set photo_path=set_specialist_photo.photo_path where s.id=set_specialist_photo.specialist_id;
  if not found then raise exception 'Specialist not found.'; end if;
  return jsonb_build_object('message','Specialist photo saved.');
end$$;

revoke all on function public.set_specialist_photo(uuid,text) from public;
grant execute on function public.set_specialist_photo(uuid,text) to authenticated;
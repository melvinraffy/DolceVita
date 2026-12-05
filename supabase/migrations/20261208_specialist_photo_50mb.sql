-- Apply after 20261207_specialist_photos.sql to raise the limit on existing projects.
-- The Supabase project-wide Storage file size limit must also be at least 50 MB.
update storage.buckets
set file_size_limit = 52428800
where id = 'specialist-photos';
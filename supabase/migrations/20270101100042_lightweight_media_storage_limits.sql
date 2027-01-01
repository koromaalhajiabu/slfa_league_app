-- Lightweight SLFA media storage: new uploads are compressed still images only.
-- Existing media records and stored objects are retained; restrictions apply to future uploads.
update storage.buckets
set file_size_limit = 1048576,
    allowed_mime_types = array['image/jpeg']::text[]
where id in ('slfa-media','slfa-media-staging');

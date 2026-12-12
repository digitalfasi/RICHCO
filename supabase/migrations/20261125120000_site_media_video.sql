-- Phase C: Allow MP4 and WebM video uploads (up to 25 MB) in site-media bucket only.
-- Rollback: supabase/rollback/20261125120000_site_media_video.down.sql

update storage.buckets
set
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'],
  file_size_limit = 26214400
where id = 'site-media';

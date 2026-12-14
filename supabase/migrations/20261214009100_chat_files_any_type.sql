-- Version 2.135: chat, task and Notes files accept any file type (owner, 2026-12-14:
-- "all type of files can we share"). The app already allowed every type
-- (isAllowedMime in src/lib/chat-files.ts, since 2026-11-26), but the chat-files
-- bucket still kept its own short list (photos, PDF, Word, audio), so Excel,
-- PowerPoint, video, ZIP, CSV, text and files the browser gives no type for were
-- refused by storage. Null = no type list; size is still limited (bucket 25 MB,
-- app 15 MB). The bucket stays private: files are still opened only through
-- /api/files after a permission check.
update storage.buckets
set allowed_mime_types = null
where id = 'chat-files';

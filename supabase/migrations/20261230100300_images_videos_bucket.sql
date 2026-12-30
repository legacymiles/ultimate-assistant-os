-- ---------------------------------------------------------------------------
-- Images & Videos, part 4 of 4: where small previews and voice notes live.
-- Private, with no storage policies: only the server reads or writes it, after
-- checking who is asking. Safe to run twice.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('media-previews', 'media-previews', false)
on conflict (id) do update set public = false;

-- ============================================================================
-- Jarvis memory: plain-question word search, and Folders mirrored into memory.
--
-- 1. jarvis_search's word half used websearch_to_tsquery, which ANDs every
--    word, so "open source photoshop alternative I saved" matched nothing.
--    It now scores each word by how rare it is (idf) and keeps the strong
--    matches only, so the meaning half is not drowned in weak word hits.
-- 2. Folders live in app_state ('recall:v1'), which search_memory never read.
--    A trigger mirrors each item into jarvis_memories as source 'note' with
--    external_id 'recall:<item id>', on every save from any device. Folders is
--    the source of truth; these rows are a disposable mirror.
--    Never mirrored: logins, password, secret, every field but the web
--    address, attachments and profile notes. Key-shaped text is masked.
-- 3. The ivfflat index stays gone: an exact scan is right for a few thousand
--    rows. Never refill this table with code chunks (it reached 366 MB and
--    23-second searches, so every search timed out).
--
-- Additive and idempotent: safe to run twice.
-- ============================================================================

drop index if exists public.jarvis_memories_embedding_idx;

create or replace function public.jarvis_search(
  p_user uuid, p_profile text, p_embedding vector(1536),
  p_query text, p_k int default 10, p_sources text[] default null
)
returns table (
  id uuid, source text, title text, content text, origin text,
  captured_at timestamptz, vector_rank int, word_rank int
)
language plpgsql stable security invoker as $$
#variable_conflict use_column
begin
  return query
  with by_vector as (
    select t.id, row_number() over (order by t.dist) as rk
    from (
      select m.id, m.embedding <=> p_embedding as dist
      from public.jarvis_memories m
      where m.user_id = p_user
        and m.profile_id = p_profile
        and (p_sources is null or m.source = any (p_sources))
        and p_embedding is not null
        and m.embedding is not null
      order by m.embedding <=> p_embedding
      limit p_k
    ) t
  ),
  lexemes as (
    -- Filler typed around a question says nothing about the answer.
    select l, quote_literal(l)::tsquery as q
    from unnest(tsvector_to_array(to_tsvector('english', coalesce(p_query, '')))) l
    where l not in ('save', 'find', 'found', 'show', 'tell', 'thing', 'someth', 'anyth', 'look',
                    'store', 'know', 'pleas', 'use', 'want', 'need', 'get', 'got', 'folder', 'jarvi')
    limit 24
  ),
  matches as (
    select m.id, lx.l,
           ts_rank('{0.1,0.2,0.5,1.0}'::real[], m.tsv, lx.q, 1) as r,
           count(*) over (partition by lx.l) as df
    from lexemes lx
    join public.jarvis_memories m on m.tsv @@ lx.q
    where m.user_id = p_user
      and m.profile_id = p_profile
      and (p_sources is null or m.source = any (p_sources))
  ),
  total as (
    select greatest(count(*), 1)::float8 as n
    from public.jarvis_memories m
    where m.user_id = p_user and m.profile_id = p_profile
  ),
  scored as (
    select x.id, sum(x.r * ln(1 + t.n / x.df)) as score
    from matches x cross join total t
    group by x.id
  ),
  strong as (
    select s.id, s.score, max(s.score) over () as best from scored s
  ),
  by_words as (
    select t.id, row_number() over (order by t.score desc) as rk
    from (
      select s.id, s.score from strong s
      where s.score >= s.best * 0.35
      order by s.score desc
      limit p_k
    ) t
  ),
  hits as (
    select by_vector.id from by_vector
    union
    select by_words.id from by_words
  )
  select m.id, m.source, m.title, m.content, m.origin, m.captured_at,
         coalesce(v.rk, 0)::int as vector_rank,
         coalesce(w.rk, 0)::int as word_rank
  from hits h
  join public.jarvis_memories m on m.id = h.id
  left join by_vector v on v.id = h.id
  left join by_words w on w.id = h.id;
end
$$;

-- ----- Folders -> memory ----------------------------------------------------

create or replace function public.mirror_folders_to_memory(p_user uuid, p_data jsonb)
returns int language plpgsql security invoker set search_path = public, extensions as $$
declare changed int;
begin
  if jsonb_typeof(p_data->'items') is distinct from 'array'
     or jsonb_typeof(p_data->'folders') is distinct from 'array' then
    return 0;
  end if;

  with recursive folders as (
    select f->>'id' as id, f->>'name' as name, nullif(f->>'parentId', '') as parent
    from jsonb_array_elements(p_data->'folders') f
  ),
  paths as (
    select f.id, f.name as path, 1 as depth
    from folders f
    where f.parent is null or not exists (select 1 from folders p where p.id = f.parent)
    union all
    select c.id, p.path || ' › ' || c.name, p.depth + 1
    from folders c join paths p on c.parent = p.id
    where p.depth < 32
  ),
  raw as (
    select distinct on (i->>'id')
      i->>'id' as id,
      i->>'title' as title,
      coalesce(i->>'kind', 'item') as kind,
      i->>'folderId' as fid,
      coalesce(i->>'body', '') as body,
      coalesce(i->>'summary', '') as summary,
      coalesce(i->>'extract', '') as extract,
      -- A login inside a web address (https://user:pass@host) is dropped.
      regexp_replace(coalesce(nullif(i->>'url', ''), i->'fields'->>'url', ''), '//[^/@]*@', '//') as url,
      case when jsonb_typeof(i->'tags') = 'array'
           then array(select jsonb_array_elements_text(i->'tags')) else '{}'::text[] end as tags,
      case when (i->>'createdAt') ~ '^\d{4}-\d{2}-\d{2}T'
           then (i->>'createdAt')::timestamptz else now() end as created
    from jsonb_array_elements(p_data->'items') i
    where coalesce(i->>'id', '') <> ''
      and coalesce(i->>'kind', '') <> 'credential'
      and coalesce(i->>'profileId', '') = ''
  ),
  src as (
    select r.id, r.kind, r.tags, r.created,
      coalesce(p.path, 'Unfiled') as path,
      left(coalesce(nullif(trim(r.title), ''), 'Untitled'), 300) as title,
      left(
        regexp_replace(
          concat_ws(E'\n',
            'Saved in Folders: ' || coalesce(p.path, 'Unfiled') || ' (' || r.kind || ')',
            nullif(r.url, ''),
            case when r.summary not in ('', 'Website', r.url)
                  and position(left(r.summary, 60) in r.body) = 0 then r.summary end,
            nullif(left(r.body, 6000), ''),
            nullif(left(r.extract, 6000), ''),
            case when cardinality(r.tags) > 0 then 'Tags: ' || array_to_string(r.tags, ', ') end),
          '(sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|sbp_[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{16}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_.-]+|(password|passwd|api[ _-]?key|secret)\s*[:=]\s*\S+)',
          '[hidden]', 'gi'),
        12000) as content
    from raw r left join paths p on p.id = r.fid
  ),
  gone as (
    delete from public.jarvis_memories m
    where m.user_id = p_user and m.source = 'note' and m.external_id like 'recall:%'
      and not exists (select 1 from src where 'recall:' || src.id = m.external_id)
    returning 1
  ),
  written as (
    insert into public.jarvis_memories
      (user_id, profile_id, source, title, content, origin, tags, meta, external_id, embedding, captured_at, updated_at)
    select p_user, 'owner', 'note', s.title, s.content, 'Folders › ' || s.path, s.tags,
           jsonb_build_object('folderItem', s.id, 'path', s.path, 'kind', s.kind),
           'recall:' || s.id, null, s.created, now()
    from src s
    left join public.jarvis_memories e
      on e.user_id = p_user and e.source = 'note' and e.external_id = 'recall:' || s.id
    where e.id is null or e.title is distinct from s.title or e.content is distinct from s.content
    on conflict (user_id, source, external_id)
    do update set title = excluded.title, content = excluded.content, origin = excluded.origin,
                  tags = excluded.tags, meta = excluded.meta, embedding = null, updated_at = now()
    returning 1
  )
  select (select count(*) from written) + (select count(*) from gone) into changed;
  return changed;
end $$;

revoke all on function public.mirror_folders_to_memory(uuid, jsonb) from public, anon;
grant execute on function public.mirror_folders_to_memory(uuid, jsonb) to authenticated, service_role;

create or replace function public.app_state_folders_to_memory()
returns trigger language plpgsql security invoker set search_path = public, extensions as $$
begin
  begin
    perform public.mirror_folders_to_memory(new.user_id, new.data);
  exception when others then
    -- Saving a folder must never fail because the mirror did.
    raise warning 'folders mirror skipped: %', sqlerrm;
  end;
  return new;
end $$;

drop trigger if exists app_state_folders_mirror on public.app_state;
create trigger app_state_folders_mirror
  after insert or update of data on public.app_state
  for each row when (new.key = 'recall:v1')
  execute function public.app_state_folders_to_memory();

-- Backfill what is already saved.
select public.mirror_folders_to_memory(user_id, data) from public.app_state where key = 'recall:v1';

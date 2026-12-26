create table raw_responses (
  id bigserial primary key,
  source text not null,
  kind text not null,
  source_id text not null,
  url text not null,
  body text not null,
  body_hash text not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (source, kind, source_id, body_hash)
);

create table raw_fetches (
  id bigserial primary key,
  response_id bigint not null references raw_responses (id) on delete cascade,
  http_status integer not null,
  fetched_at timestamptz not null default now()
);

create index raw_fetches_response_idx on raw_fetches (response_id);

create table removals (
  source text not null,
  kind text not null check (kind in ('post', 'author')),
  value text not null,
  removed_at timestamptz not null default now(),
  primary key (source, kind, value)
);

alter table ingestion_runs add column responses_saved boolean not null default false;

alter table comment_versions drop constraint comment_versions_comment_id_fkey;

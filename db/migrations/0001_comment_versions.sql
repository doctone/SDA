create table comment_versions (
  id bigserial primary key,
  comment_id bigint not null references comments (id),
  text_html text not null,
  content_hash text not null,
  first_seen_at timestamptz not null default now(),
  unique (comment_id, content_hash)
);

insert into comment_versions (comment_id, text_html, content_hash, first_seen_at)
select id, text_html, content_hash, coalesce(text_changed_at, first_fetched_at)
from comments
where text_html is not null and content_hash is not null;

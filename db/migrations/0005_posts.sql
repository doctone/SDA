create table posts (
  id bigserial primary key,
  source text not null,
  source_id text not null,
  company text not null,
  title text not null,
  text text not null,
  location text,
  link text not null,
  posted_at timestamptz not null,
  first_seen_at timestamptz not null,
  last_seen_at timestamptz not null,
  unique (source, source_id)
);

create table greenhouse_jobs (
  post_id bigint primary key references posts (id) on delete cascade,
  board text not null,
  in_uk text not null check (in_uk in ('yes', 'no', 'unclear')),
  is_tech boolean not null
);

create index greenhouse_jobs_board_idx on greenhouse_jobs (board);

create table post_extractions (
  post_id bigint not null references posts (id) on delete cascade,
  extraction_version text not null,
  primary key (post_id, extraction_version)
);

insert into posts (source, source_id, company, title, text, location, link, posted_at, first_seen_at, last_seen_at)
select 'hn', c.id::text, trim(split_part(split_part(text_plain, E'\n', 1), '|', 1)), split_part(text_plain, E'\n', 1), text_plain, null,
  'https://news.ycombinator.com/item?id=' || c.id, coalesce(c.posted_at, t.posted_at), c.first_fetched_at, c.last_fetched_at
from comments c
join hiring_threads t on t.id = c.thread_id
where eligibility = 'posting' and text_plain is not null;

insert into post_extractions (post_id, extraction_version)
select p.id, e.extraction_version
from comment_extractions e
join posts p on p.source = 'hn' and p.source_id = e.comment_id::text;

alter table skill_mentions alter column comment_id drop not null;
alter table skill_mentions add column post_id bigint references posts (id) on delete cascade;
alter table skill_mentions add constraint skill_mentions_owner_check check (comment_id is not null or post_id is not null);

update skill_mentions m set post_id = p.id
from posts p
where p.source = 'hn' and p.source_id = m.comment_id::text;

create index skill_mentions_post_idx on skill_mentions (post_id, extraction_version);

create view counted_posts as
select p.id as post_id, p.source, to_char(t.posted_at at time zone 'UTC', 'YYYY-MM') as month
from posts p
join comments c on p.source = 'hn' and p.source_id = c.id::text
join hiring_threads t on t.id = c.thread_id
where exists (select 1 from ingestion_runs r where r.thread_id = t.id and r.status = 'completed')
union all
select p.id, p.source, to_char(open_month, 'YYYY-MM')
from posts p
join greenhouse_jobs j on j.post_id = p.id
cross join lateral generate_series(
  date_trunc('month', p.first_seen_at at time zone 'UTC'),
  date_trunc('month', p.last_seen_at at time zone 'UTC'),
  interval '1 month'
) as open_month
where j.in_uk = 'yes' and j.is_tech;

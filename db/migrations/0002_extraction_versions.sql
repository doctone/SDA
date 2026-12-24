create table comment_extractions (
  comment_id bigint not null references comments (id) on delete cascade,
  extraction_version text not null,
  primary key (comment_id, extraction_version)
);

create table extraction_versions (
  version text primary key,
  completed_at timestamptz not null default now()
);

insert into comment_extractions (comment_id, extraction_version)
select id, 'v1' from comments;

insert into extraction_versions (version) values ('v1');

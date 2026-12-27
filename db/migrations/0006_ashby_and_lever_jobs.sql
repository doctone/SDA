create table ashby_jobs (
  post_id bigint primary key references posts (id) on delete cascade,
  board text not null,
  in_uk text not null check (in_uk in ('yes', 'no', 'unclear')),
  is_tech boolean not null
);

create index ashby_jobs_board_idx on ashby_jobs (board);

create table lever_jobs (
  post_id bigint primary key references posts (id) on delete cascade,
  board text not null,
  in_uk text not null check (in_uk in ('yes', 'no', 'unclear')),
  is_tech boolean not null
);

create index lever_jobs_board_idx on lever_jobs (board);

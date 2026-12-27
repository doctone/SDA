create table board_jobs (
  post_id bigint primary key references posts (id) on delete cascade,
  board text not null,
  in_uk text not null check (in_uk in ('yes', 'no', 'unclear')),
  is_tech boolean not null
);

create index board_jobs_board_idx on board_jobs (board);

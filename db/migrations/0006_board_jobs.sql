alter table greenhouse_jobs rename to board_jobs;

create view greenhouse_jobs as
select post_id, board, in_uk, is_tech
from board_jobs j
where exists (select 1 from posts p where p.id = j.post_id and p.source = 'greenhouse');

alter table raw_responses add column part_ids bigint[];
alter table raw_responses add column parts_offset integer;
alter table raw_responses add constraint raw_responses_parts_check check ((part_ids is null) = (parts_offset is null));

create function raw_response_body(response_id bigint) returns text
language sql stable
as $$
  select case
    when r.part_ids is null then r.body
    else left(r.body, r.parts_offset)
      || coalesce((
        select string_agg(part.body, ',' order by listed.position)
        from unnest(r.part_ids) with ordinality as listed (id, position)
        left join raw_responses part on part.id = listed.id
        having count(*) = count(part.id)
      ), case when cardinality(r.part_ids) = 0 then '' end)
      || substr(r.body, r.parts_offset + 1)
  end
  from raw_responses r
  where r.id = response_id
$$;

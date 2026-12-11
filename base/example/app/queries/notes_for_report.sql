-- The notes already summarized: one row per status, priority and due month, with how many there are, their cost and how
-- many are pinned. The report adds these rows up again; this way the query returns few rows, far from the engine's cap
-- (10,000 rows or 8 MB), whatever the number of notes. Its parameters are those of
-- the filter bar; without them, all rows come out.
select status,
       priority,
       date_trunc('month', due)::date as due_month,
       count(*) as notes,
       sum(cost) as cost,
       count(*) filter (where pinned) as pinned
from notes
where ($1::date is null or due >= $1)
  and ($2::date is null or due <= $2)
  and ($3::text is null or status = $3)
group by status, priority, date_trunc('month', due)::date
order by status, priority, due_month

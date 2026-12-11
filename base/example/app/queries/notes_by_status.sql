select status, count(*)::integer as total
from notes
where coalesce(priority, 0) >= $1
group by status
order by status

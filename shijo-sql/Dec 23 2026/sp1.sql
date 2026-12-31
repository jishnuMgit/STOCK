
ALTER TABLE dbo.tblyear
ALTER COLUMN fyear TYPE varchar(4)
USING fyear::varchar(4);


CREATE FUNCTION dbo.getyears(p_coid character varying)
RETURNS TABLE (fyear character varying)
LANGUAGE sql
STABLE
AS $$
    SELECT DISTINCT y.fyear
    FROM dbo.tblyear y
    WHERE y.fcoid = p_coid
    ORDER BY y.fyear DESC;
$$;
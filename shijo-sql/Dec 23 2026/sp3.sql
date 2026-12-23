DROP FUNCTION IF EXISTS dbo.fillyear(character varying);

CREATE OR REPLACE FUNCTION dbo.fillyear(
	p_strcoid character varying)
    RETURNS TABLE(fyear character varying) 
    LANGUAGE 'plpgsql'
    COST 100
    VOLATILE PARALLEL UNSAFE
    ROWS 1000

AS $BODY$
BEGIN

    RETURN QUERY
        SELECT DISTINCT
            t.fyear
        FROM dbo.tblyear t
        WHERE t.fcoid = p_strcoid
        ORDER BY t.fyear;

END;
$BODY$;

ALTER FUNCTION dbo.fillyear(character varying)
    OWNER TO postgres;


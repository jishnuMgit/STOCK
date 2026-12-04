CREATE OR REPLACE FUNCTION dbo.fillparentaccountpayables()
    RETURNS TABLE(faccountid character varying, faccountname character varying)
    LANGUAGE plpgsql
    COST 100
    VOLATILE PARALLEL UNSAFE
    ROWS 1000
AS $BODY$
BEGIN
    RETURN QUERY
    SELECT
        a.faccountid,
        a.faccountname
    FROM dbo.tblaccount a
    INNER JOIN dbo.tblcoasetting c
        ON a.faccountid = c.fgaccountid
    WHERE c.fgph = 'P'
      AND c.ftype = 'A/P'
    ORDER BY a.faccountid ASC;
END;
$BODY$;

ALTER FUNCTION dbo.fillparentaccountpayables() OWNER TO postgres;

-- FUNCTION: dbo.filllookupgaccountid(character varying)

-- DROP FUNCTION IF EXISTS dbo.filllookupgaccountid(character varying);

CREATE OR REPLACE FUNCTION dbo.filllookupgaccountid(
	p_coid character varying)
    RETURNS TABLE(fcoid character varying, faccountid character varying, fgcs character varying, fhavedivision boolean, fhavecc boolean, faccountname character varying)
    LANGUAGE 'plpgsql'
    COST 100
    VOLATILE PARALLEL UNSAFE
    ROWS 1000

AS $BODY$
BEGIN
    RETURN QUERY
    SELECT
        a.fcoid,
        a.faccountid,
        a.fgcs,
        a.fhavedivision,
        a.fhavecc,
        a.faccountname
    FROM dbo.tblaccount AS a
    WHERE a.fcoid = p_coid
      AND dbo.isgaccounthead(a.fcoid, a.faccountid)
    ORDER BY a.faccountid;
END;
$BODY$;

ALTER FUNCTION dbo.filllookupgaccountid(character varying)
    OWNER TO postgres;

-- FUNCTION: dbo.filllookupgaccountname(character varying)

-- DROP FUNCTION IF EXISTS dbo.filllookupgaccountname(character varying);

CREATE OR REPLACE FUNCTION dbo.filllookupgaccountname(
	p_coid character varying)
    RETURNS TABLE(fcoid character varying, faccountid character varying, fgcs character varying, fhavedivision boolean, fhavecc boolean, faccountname character varying)
    LANGUAGE 'plpgsql'
    COST 100
    VOLATILE PARALLEL UNSAFE
    ROWS 1000

AS $BODY$
BEGIN
    RETURN QUERY
    SELECT
        a.fcoid,
        a.faccountid,
        a.fgcs,
        a.fhavedivision,
        a.fhavecc,
        a.faccountname
    FROM dbo.tblaccount AS a
    WHERE a.fcoid = p_coid
      AND dbo.isgaccounthead(a.fcoid, a.faccountid)
    ORDER BY a.faccountname;
END;
$BODY$;

ALTER FUNCTION dbo.filllookupgaccountname(character varying)
    OWNER TO postgres;

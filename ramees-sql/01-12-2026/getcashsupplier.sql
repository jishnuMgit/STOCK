-- FUNCTION: dbo.getcashsupplierid(character varying)

-- DROP FUNCTION IF EXISTS dbo.getcashsupplierid(character varying);

CREATE OR REPLACE FUNCTION dbo.getcashsupplierid(
	p_coid character varying)
    RETURNS character varying
    LANGUAGE 'sql'
    COST 100
    STABLE PARALLEL UNSAFE
AS $BODY$
    SELECT lpad(
        (coalesce(max(fcashsupplierid::int), 0) + 1)::text,
        5,
        '0'
    )
    FROM dbo.tblcashsupplier
    WHERE fcoid = p_coid
      AND fcashsupplierid ~ '^[0-9]+$';
$BODY$;

ALTER FUNCTION dbo.getcashsupplierid(character varying)
    OWNER TO postgres;


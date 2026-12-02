CREATE OR REPLACE FUNCTION dbo.getrplaccountid(
    pstrcoid character varying)
    RETURNS character varying
    LANGUAGE 'plpgsql'
    COST 100
    VOLATILE PARALLEL UNSAFE
AS $BODY$
DECLARE
    strResult VARCHAR(12);
BEGIN

    SELECT fAccountID
    INTO strResult
    FROM dbo.tblFinSetting
    WHERE fCoID = pstrcoid
      AND fType = 'RP&L'
      AND fGroupOrHead = 'H';

    RETURN strResult;

END;
$BODY$;

ALTER FUNCTION dbo.getrplaccountid(character varying)
    OWNER TO postgres;
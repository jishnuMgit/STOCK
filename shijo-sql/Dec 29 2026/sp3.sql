
CREATE OR REPLACE FUNCTION dbo.getusertype(pstrcoid character varying, pstruserid character varying)
 RETURNS character varying
 LANGUAGE plpgsql
AS $function$
DECLARE
    strResult VARCHAR(2);
BEGIN
    -- the super admin is session-only (never in tbluserlogin)
    IF pstruserid = 'SUPERADMIN' THEN
        RETURN 'AU';
    END IF;

    strResult := 'RU';

    SELECT COALESCE(fUserType, 'RU')
    INTO strResult
    FROM dbo.tblUserLogin
    WHERE fCoID = pstrCoID
      AND fUserID = pstrUserID;

    RETURN strResult;
END;
$function$;
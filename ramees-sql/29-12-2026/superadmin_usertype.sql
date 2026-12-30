-- SuperAdmin saw "No Branch Found" (Set Document No. and other screens).
-- Cause: SUPERADMIN has no row in dbo.tbluserlogin, so dbo.getusertype returned no user type and
-- dbo.userbranches rejected every branch. The backend already treats SUPERADMIN as an admin ('AU').
-- Run the whole file. Safe to run again. No backend restart is needed.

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

-- check: must list every branch of the company
SELECT * FROM dbo.fillbranchofuser('01', 'SUPERADMIN');

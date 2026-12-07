-- FUNCTION: dbo.filluserid(p_strcoid character varying)

-- The User ID lookup of the two User Permission screens (Menu and Branch): User ID | User Type | Status.
-- The User Type and the Status come as names (Admin User, Restricted User / Active, Idle) from dbo.tbluserparam.
-- ADMIN is not in the list (it has every right already), as before.
--
-- The function returns more columns now, so the old one is dropped first.

DROP FUNCTION IF EXISTS dbo.filluserid(character varying);

CREATE FUNCTION dbo.filluserid(p_strcoid character varying)
 RETURNS TABLE(fuserid character varying, fusertypename character varying, fuserstatusname character varying)
 LANGUAGE plpgsql
AS $function$
BEGIN

    RETURN QUERY
        SELECT
            t.fuserid,
            tp.fpname,
            sp.fpname
        FROM dbo.tbluserlogin t
        LEFT JOIN dbo.tbluserparam tp
               ON tp.fcoid = t.fcoid
              AND tp.fptype = 'USERTP'
              AND tp.fpid = t.fusertype
        LEFT JOIN dbo.tbluserparam sp
               ON sp.fcoid = t.fcoid
              AND sp.fptype = 'USERST'
              AND sp.fpid = t.fuserstatus
        WHERE t.fcoid = p_strcoid
          AND t.fuserid <> 'ADMIN'
        ORDER BY t.fuserid;

END;
$function$;

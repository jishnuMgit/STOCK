-- Security > User Transaction Audit: every audit row whose Document No./Key ID (dbo.tbluseraudit.fdoctypeno) has
-- the typed text in it (JD, INV, 2600008 or the whole number), from all years. Same columns and order as the User Audit report (dbo.sp_pageuseraudit): by user, then by date.
-- An Admin User sees every user's rows, anyone else only their own.
CREATE OR REPLACE PROCEDURE dbo.sp_pageusertransactionaudit(
    IN    p_pstrcoid      varchar,
    IN    p_strdocno      varchar,
    IN    p_pstruserid    varchar,
    INOUT p_result_cursor refcursor
)
LANGUAGE plpgsql
AS $$
BEGIN

    OPEN p_result_cursor FOR
        SELECT
            a.fyear,
            a.fbrid,
            b.fbrname,
            a.fdoctype,
            a.fdoctypeno AS fdocno,
            a.fscreenname,
            a.faction,
            a.fnote,
            a.fcuserid AS fuserid,
            -- the audit date and time as text (16 Jun 2026 09:42:34), so no
            -- time zone can move it
            to_char(a.fcuserdate, 'DD Mon YYYY HH24:MI:SS') AS fuserdate
        FROM dbo.tbluseraudit a
        LEFT JOIN dbo.tblbranch b
               ON b.fcoid = a.fcoid
              AND b.fbrid = a.fbrid
        WHERE a.fcoid = p_pstrcoid
          -- the typed text anywhere in the number, capital or small letters (strpos: % and _ are ordinary characters)
          AND strpos(upper(a.fdoctypeno), upper(trim(p_strdocno))) > 0
          AND (dbo.getusertype(p_pstrcoid, p_pstruserid) = 'AU'
               OR a.fcuserid = p_pstruserid)
        ORDER BY
            a.fcuserid,
            a.fcuserdate,
            a.id;

END;
$$;

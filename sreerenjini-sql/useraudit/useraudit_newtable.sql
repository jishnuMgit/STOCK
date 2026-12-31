-- =====================================================================
-- User Audit on the new dbo.tbluseraudit
-- (fdoctypeno, fcuserid, fcuserdate; no fscreenkey, fuserid, fuserdate)
--
-- Run it after the new table is created. Safe to run more than once.
-- Both procedures take the same values as before, so no screen and no
-- backend code has to change.
--
-- fdoctypeno gets:  document screens   type/number   e.g. BG/BG, BR/JD-26000001
--                   other screens      the key       e.g. a user id, a division id
--                                      (what fscreenkey used to hold)
-- =====================================================================

-- 1  room for it: 5 characters only fits BG/BG; a receipt number needs 14, a balance of a customer up to 15.
ALTER TABLE dbo.tbluseraudit
    ALTER COLUMN fdoctypeno TYPE character varying(20);

-- 2  writes one audit row
CREATE OR REPLACE PROCEDURE dbo.sp_useraudit(
    IN p_strcoid        character varying DEFAULT NULL,
    IN p_stryear        character varying DEFAULT NULL,
    IN p_strbrid        character varying DEFAULT NULL,
    IN p_strdoctype     character varying DEFAULT NULL,
    IN p_strdocno       character varying DEFAULT NULL,
    IN p_strscreenname  character varying DEFAULT NULL,
    IN p_straction      character varying DEFAULT NULL,
    IN p_strnote        character varying DEFAULT NULL,
    IN p_struserid      character varying DEFAULT NULL
)
LANGUAGE plpgsql
AS $procedure$
BEGIN

    INSERT INTO dbo.tbluseraudit
    (
        fcoid,
        fyear,
        fbrid,
        fdoctype,
        fdoctypeno,
        fscreenname,
        faction,
        fnote,
        fcuserid,
        fcuserdate
    )
    VALUES
    (
        p_strcoid,
        p_stryear,
        p_strbrid,
        p_strdoctype,
        CASE
            WHEN COALESCE(p_strdocno, '') = '' THEN NULL
            WHEN COALESCE(p_strdoctype, '') = '' THEN p_strdocno
            ELSE p_strdoctype || '/' || p_strdocno
        END,
        p_strscreenname,
        p_straction,
        p_strnote,
        p_struserid,
        CURRENT_TIMESTAMP
    );

END;
$procedure$;

-- 3  the rows of the User Audit report (the column names it returns are the same as before)
CREATE OR REPLACE PROCEDURE dbo.sp_pageuseraudit(
    IN p_pstrcoid character varying,
    IN p_rdguser smallint,
    IN p_struserid character varying,
    IN p_rdgaction smallint,
    IN p_stractionid character varying,
    IN p_dtpfromdate date,
    IN p_dtptodate date,
    IN p_pstruserid character varying,
    INOUT p_result_cursor refcursor DEFAULT 'cur_pageuseraudit'::refcursor
)
LANGUAGE plpgsql
AS $procedure$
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
          -- an Admin User sees every user, anyone else only themselves
          AND (dbo.getusertype(p_pstrcoid, p_pstruserid) = 'AU'
               OR a.fcuserid = p_pstruserid)
          -- one user, or every user
          AND (p_rdguser <> 0
               OR a.fcuserid = p_struserid)
          -- one action, or every action
          AND (p_rdgaction <> 0
               OR a.faction = p_stractionid)
          -- the period, the to date counting the whole day
          AND a.fcuserdate >= p_dtpfromdate
          AND a.fcuserdate <  p_dtptodate + 1
        ORDER BY
            a.fcuserid,
            a.fcuserdate,
            a.id;

END;
$procedure$;

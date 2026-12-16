-- CHANGED (modes S, M, MP): the logged in user (p_pstruserid) is kept on the row: fcuserid / fcuserdate for a new user,
--   fmuserid / fmuserdate for a changed one. The columns are added by userlogin_createdby_print.sql (run that file too).
--   The signature changed (a new argument), so the earlier version is dropped first.
-- ADDED: p_dtpserverdate - the time written on the row (fcuserdate / fmuserdate), as on the other pages. The page gets it from the
--   database server's clock (GET /datetime/server-date) and the backend checks it and passes it, so every row of one save
--   carries the same time. NULL = the procedure's own now().
-- CHANGED (mode D1): deleting a user also deletes the user's default branch and branch / menu rights (see D1 below). Same signature: just run this file.
-- PROCEDURE: dbo.sp_pageuserlogin(IN p_strmode character varying, IN p_pstrcoid character varying, IN p_struserid character varying, IN p_strusername character varying, IN p_struserpwd character varying, IN p_strusertype character varying, IN p_struserstatus character varying, IN p_numdatevalidity numeric, IN p_stroriginal_userid character varying, IN p_strmenuname character varying, IN p_pstruserid character varying, IN p_dtpserverdate timestamp without time zone, IN p_result_cursor refcursor)

-- DROP PROCEDURE IF EXISTS dbo.sp_pageuserlogin(IN p_strmode character varying, IN p_pstrcoid character varying, IN p_struserid character varying, IN p_strusername character varying, IN p_struserpwd character varying, IN p_strusertype character varying, IN p_struserstatus character varying, IN p_numdatevalidity numeric, IN p_stroriginal_userid character varying, IN p_strmenuname character varying, IN p_result_cursor refcursor);

DROP PROCEDURE IF EXISTS dbo.sp_pageuserlogin(character varying, character varying, character varying, character varying, character varying, character varying, character varying, numeric, character varying, character varying, refcursor);
DROP PROCEDURE IF EXISTS dbo.sp_pageuserlogin(character varying, character varying, character varying, character varying, character varying, character varying, character varying, numeric, character varying, character varying, character varying, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pageuserlogin(IN p_strmode character varying, IN p_pstrcoid character varying DEFAULT NULL::character varying, IN p_struserid character varying DEFAULT NULL::character varying, IN p_strusername character varying DEFAULT NULL::character varying, IN p_struserpwd character varying DEFAULT NULL::character varying, IN p_strusertype character varying DEFAULT NULL::character varying, IN p_struserstatus character varying DEFAULT NULL::character varying, IN p_numdatevalidity numeric DEFAULT 0, IN p_stroriginal_userid character varying DEFAULT NULL::character varying, IN p_strmenuname character varying DEFAULT NULL::character varying, IN p_pstruserid character varying DEFAULT NULL::character varying, IN p_dtpserverdate timestamp without time zone DEFAULT NULL::timestamp without time zone, IN p_result_cursor refcursor DEFAULT 'cur_userlogin'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    /* =====================================================
       MODE G - GET
    ===================================================== */

    IF p_strmode = 'G' THEN

        OPEN p_result_cursor FOR
            SELECT
                fuserid,
                fusername,
                fuserpwd,
                fusertype,
                fuserstatus,
                fdatevalidity
            FROM dbo.tbluserlogin
            WHERE fcoid = p_pstrcoid
            ORDER BY fuserid;

    END IF;

    /* =====================================================
       MODE S - SAVE (insert)
    ===================================================== */

    IF p_strmode = 'S' THEN

        INSERT INTO dbo.tbluserlogin (
            fcoid,
            fuserid,
            fusername,
            fuserpwd,
            fusertype,
            fuserstatus,
            fdatevalidity,
            fcuserid,
            fcuserdate
        )
        VALUES (
            p_pstrcoid,
            p_struserid,
            p_strusername,
            p_struserpwd,
            p_strusertype,
            p_struserstatus,
            COALESCE(p_numdatevalidity, 0),
            p_pstruserid,
            COALESCE(p_dtpserverdate, now())
        );

    END IF;

    /* =====================================================
       MODE M - MODIFY
    ===================================================== */

    IF p_strmode = 'M' THEN

        UPDATE dbo.tbluserlogin
        SET
            fuserid       = p_struserid,
            fusername     = p_strusername,
            fuserpwd      = COALESCE(NULLIF(p_struserpwd, ''), fuserpwd),
            fusertype     = p_strusertype,
            fuserstatus   = p_struserstatus,
            fdatevalidity = COALESCE(p_numdatevalidity, fdatevalidity),
            fmuserid      = p_pstruserid,
            fmuserdate    = COALESCE(p_dtpserverdate, now())
        WHERE fcoid = p_pstrcoid
          AND fuserid = p_stroriginal_userid;

    END IF;

    /* =====================================================
       MODE MP - MODIFY PASSWORD ONLY
    ===================================================== */

    IF p_strmode = 'MP' THEN

        UPDATE dbo.tbluserlogin
        SET fuserpwd   = p_struserpwd,
            fmuserid   = p_pstruserid,
            fmuserdate = COALESCE(p_dtpserverdate, now())
        WHERE fcoid = p_pstrcoid
          AND fuserid = p_struserid;

    END IF;

    /* =====================================================
       MODE D1 - DELETE ONE
    ===================================================== */

    IF p_strmode = 'D1' THEN

        -- what belongs to the user goes with the user, so no row of a deleted user is left behind (Set Default Branch used to
        -- go on listing it): the default branch, the branch rights and the menu rights of this company.
        -- NOT deleted: dbo.tbluseraudit (the history of what the user did stays) and dbo.tblusersession.
        DELETE FROM dbo.tbldefaultbranch
        WHERE fcoid = p_pstrcoid
          AND fuserid = p_stroriginal_userid;

        DELETE FROM dbo.tbluserpermissionbranch
        WHERE fcoid = p_pstrcoid
          AND fuserid = p_stroriginal_userid;

        DELETE FROM dbo.tbluserpermission
        WHERE fcoid = p_pstrcoid
          AND fuserid = p_stroriginal_userid;

        DELETE FROM dbo.tbluserlogin
        WHERE fcoid = p_pstrcoid
          AND fuserid = p_stroriginal_userid;

    END IF;

END;
$procedure$;

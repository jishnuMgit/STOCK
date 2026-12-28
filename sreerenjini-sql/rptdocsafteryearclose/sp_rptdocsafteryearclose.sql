-- Utility > Documents After Year Close (the old SP_rptDocAfterYearClose)
--
--   The documents of a year that the year close did not include (tblfintrans.fyearclose is not set):
--   entered or posted after the year was closed. A year that was never closed lists all its documents.
--
-- Changed from the old procedure:
--   * All Branch = all the branches the user has a right to (the old one always took one branch)
--   * a document is listed when any of its lines is not in the year close, and its total is the whole document
--   * sorted by type, date and document no. (there is no fintdocno)
--   * User ID / User Date = the last change of the document, or else who created it
--   * the Document No. shown is fdoctypeno (e.g. BR/JD-26000001)
--
-- Safe to run again.

DROP PROCEDURE IF EXISTS dbo.sp_rptdocsafteryearclose(varchar, varchar, varchar, varchar, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptdocsafteryearclose(
    IN p_pstrcoid varchar,
    IN p_pstruserid varchar,
    IN p_lkpbranch varchar,          -- '' = all the user's branches
    IN p_lkpyear varchar,
    INOUT p_result_cursor refcursor)
LANGUAGE plpgsql
AS $BODY$
DECLARE
    v_branches varchar[];
BEGIN
    -- the branches of the report
    SELECT array_agg(br.fbrid) INTO v_branches
      FROM dbo.tblbranch br
     WHERE br.fcoid = p_pstrcoid
       AND (COALESCE(p_lkpbranch, '') = '' OR br.fbrid = p_lkpbranch)
       AND dbo.userbranches(p_pstrcoid, p_pstruserid, br.fbrid);

    OPEN p_result_cursor FOR
    SELECT t.fbrid, b.fbrname, t.fdoctype, t.fdocno, t.fdoctypeno, t.fdate,
           t.fdebit, t.fcredit, t.fuserid, t.fuserdate
      FROM (
            SELECT f.fbrid, f.fdoctype, f.fdocno,
                   MAX(f.fdoctypeno) AS fdoctypeno,
                   MAX(f.fdate)      AS fdate,
                   SUM(COALESCE(f.fdebit, 0))  AS fdebit,
                   SUM(COALESCE(f.fcredit, 0)) AS fcredit,
                   (array_agg(COALESCE(NULLIF(f.fmuserid, ''), f.fcuserid)
                              ORDER BY COALESCE(f.fmuserdate, f.fcuserdate) DESC NULLS LAST))[1] AS fuserid,
                   MAX(COALESCE(f.fmuserdate, f.fcuserdate)) AS fuserdate
              FROM dbo.tblfintrans f
             WHERE f.fcoid = p_pstrcoid
               AND f.fbrid = ANY (v_branches)
               AND f.fyear = p_lkpyear
             GROUP BY f.fbrid, f.fdoctype, f.fdocno
            HAVING bool_or(NOT COALESCE(f.fyearclose, false))
           ) t
      LEFT JOIN dbo.tblbranch b ON b.fcoid = p_pstrcoid AND b.fbrid = t.fbrid
     ORDER BY t.fbrid, t.fdoctype, t.fdate, t.fdocno;
END;
$BODY$;

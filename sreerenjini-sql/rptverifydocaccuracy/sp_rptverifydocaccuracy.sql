-- Utility > Verify Document Accuracy (the old SP_rptVerifyDocAccuracy)
--
--   p_rdgaccuracy = 'Arithmetic'  documents whose debit and credit differ in tblfintrans
--   p_rdgaccuracy = 'Posting'     documents whose A/R & A/P amounts differ between tblfintrans and tblarap
--
-- Changed from the old procedure:
--   * the beginning balance documents (BG, OP) are left out: C/S Beginning Balance is saved in tblarap only
--   * tblarap is totalled from fdebit / fcredit, not from the sign of fdocamt (a receipt saves fdocamt as plus)
--   * sorted by document no. (there is no fintdocno)
--   * only the branches the user has a right to
--   * the Document No. shown is fdoctypeno (e.g. BR/JD-26000001)
--
-- Safe to run again.

DROP PROCEDURE IF EXISTS dbo.sp_rptverifydocaccuracy(varchar, varchar, varchar, date, date, varchar, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptverifydocaccuracy(
    IN p_pstrcoid varchar,
    IN p_pstruserid varchar,
    IN p_lkpbranch varchar,          -- '' = all the user's branches
    IN p_dtpfromdate date,
    IN p_dtptodate date,
    IN p_rdgaccuracy varchar,        -- 'Posting' or 'Arithmetic'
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

    IF p_rdgaccuracy = 'Arithmetic' THEN

        OPEN p_result_cursor FOR
        SELECT t.fbrid, b.fbrname, t.fdoctype, t.fdocno, t.fdoctypeno, t.fdate,
               t.fdebit, t.fcredit, t.fdebit - t.fcredit AS fdrcr
          FROM (
                SELECT f.fbrid, f.fdoctype, f.fdocno, MAX(f.fdoctypeno) AS fdoctypeno, MAX(f.fdate) AS fdate,
                       SUM(COALESCE(f.fdebit, 0))  AS fdebit,
                       SUM(COALESCE(f.fcredit, 0)) AS fcredit
                  FROM dbo.tblfintrans f
                 WHERE f.fcoid = p_pstrcoid
                   AND f.fbrid = ANY (v_branches)
                   AND f.fdate >= p_dtpfromdate
                   AND f.fdate < p_dtptodate + 1
                   AND f.fdoctype NOT IN ('BG', 'OP')
                 GROUP BY f.fbrid, f.fdoctype, f.fdocno
                HAVING SUM(COALESCE(f.fdebit, 0)) <> SUM(COALESCE(f.fcredit, 0))
               ) t
          LEFT JOIN dbo.tblbranch b ON b.fcoid = p_pstrcoid AND b.fbrid = t.fbrid
         ORDER BY t.fbrid, t.fdate, t.fdoctype, t.fdocno;

    ELSE

        OPEN p_result_cursor FOR
        SELECT t.fbrid, b.fbrname, t.fdoctype, t.fdocno, t.fdoctypeno, t.fdate,
               t.fgl_arapdebit, t.fgl_arapcredit, t.farap_arapdebit, t.farap_arapcredit
          FROM (
                SELECT x.fbrid, x.fdoctype, x.fdocno, MAX(x.fdoctypeno) AS fdoctypeno, MAX(x.fdate) AS fdate,
                       SUM(x.gldebit)    AS fgl_arapdebit,
                       SUM(x.glcredit)   AS fgl_arapcredit,
                       SUM(x.arapdebit)  AS farap_arapdebit,
                       SUM(x.arapcredit) AS farap_arapcredit
                  FROM (
                        SELECT f.fbrid, f.fdoctype, f.fdocno, f.fdoctypeno, f.fdate, f.faccountid,
                               COALESCE(f.fdebit, 0) AS gldebit, COALESCE(f.fcredit, 0) AS glcredit,
                               0::numeric AS arapdebit, 0::numeric AS arapcredit
                          FROM dbo.tblfintrans f
                         WHERE f.fcoid = p_pstrcoid
                           AND f.fbrid = ANY (v_branches)
                           AND f.fdate >= p_dtpfromdate
                           AND f.fdate < p_dtptodate + 1
                           AND f.fdoctype NOT IN ('BG', 'OP')

                        UNION ALL

                        SELECT a.fbrid, a.fdoctype, a.fdocno, a.fdoctypeno, a.fdate, a.faccountid,
                               0, 0,
                               COALESCE(a.fdebit, 0), COALESCE(a.fcredit, 0)
                          FROM dbo.tblarap a
                         WHERE a.fcoid = p_pstrcoid
                           AND a.fbrid = ANY (v_branches)
                           AND a.fdate >= p_dtpfromdate
                           AND a.fdate < p_dtptodate + 1
                           AND a.fdoctype NOT IN ('BG', 'OP')
                       ) x
                 -- customer and supplier lines only (the same test as dbo.isar / dbo.isap, without a call per line)
                 WHERE EXISTS (SELECT 1
                                 FROM dbo.tblaccountcs cs
                                WHERE cs.fcoid = p_pstrcoid
                                  AND cs.fcsaccountid = x.faccountid
                                  AND cs.fcs IN ('C', 'S'))
                 GROUP BY x.fbrid, x.fdoctype, x.fdocno
                HAVING SUM(x.gldebit) <> SUM(x.arapdebit) OR SUM(x.glcredit) <> SUM(x.arapcredit)
               ) t
          LEFT JOIN dbo.tblbranch b ON b.fcoid = p_pstrcoid AND b.fbrid = t.fbrid
         ORDER BY t.fbrid, t.fdate, t.fdoctype, t.fdocno;

    END IF;
END;
$BODY$;

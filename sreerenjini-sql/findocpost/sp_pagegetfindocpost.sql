-- =====================================================================
-- dbo.sp_pagegetfindocpost   (Document Post - Finance > Transaction > Document Post, mnuFinDocPost)
--
-- The Postgres port of the two old procedures of the form frmFinDocPost, in ONE procedure with a mode (as the
-- other sp_page<form> procedures):
--
--   mode 'G'   SP_GetFinPost - the documents that are not posted yet, one row per document, in the cursor:
--              fdoctype, fdocno, fdate (yyyy-mm-dd), faccountid, fdocamt
--   mode 'P'   SP_FinPost    - posts ONE document: fpost = true on tblfintrans and tblarap; p_intpostedcount
--                              comes back 1
--
-- 'G'   The page has no Document box: every document type of dbo.fillfindocpost (the Document screen's "To Be
--       Post" ones) is listed, up to the As On Date (p_dtpasondate), for the login year and the branch.
--       The generated lines of a voucher (forigin 'UIG' - the bank / cash side; the old 'G') are left out, so the
--       amount is the voucher's own amount: Abs(Sum(fdebit - fcredit)). A journal is balanced (that sum is 0), so
--       its amount is the Sum of the debits. Account ID = MAX(faccountid) of those lines (as the old procedure).
--       The old order was Date, Int Doc. No.; tblfintrans has no fintdocno, so it is Date, Doc. No.
--       (The old "Advance Invoice" (SIR, fOrigDocType = 'DN') branch is not here: tblfintrans has no forigdoctype.)
--
-- 'P'   As the old SP_FinPost: the lines of the document that are not posted (fpost = false) get fpost = true.
--
-- Called from the backend:  Backend/services/Finance/Transaction/DocumentPost/documentPostService.ts
--   CALL dbo.sp_pagegetfindocpost(p_strmode => 'G', p_pstrcoid => '01', p_pstryear => '2026', p_strbrid => 'JD',
--        p_dtpasondate => '2026-12-12'::date, p_result_cursor => 'cur_x');
--   FETCH ALL FROM cur_x;
-- =====================================================================

DROP PROCEDURE IF EXISTS dbo.sp_pagegetfindocpost(character varying, character varying, character varying, character varying, character varying, character varying, date, integer, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pagegetfindocpost(
    IN    p_strmode          character varying,
    IN    p_pstrcoid         character varying,
    IN    p_pstryear         character varying,
    IN    p_strbrid          character varying,
    IN    p_strdoctype       character varying DEFAULT NULL::character varying,
    IN    p_strdocno         character varying DEFAULT NULL::character varying,
    IN    p_dtpasondate      date              DEFAULT NULL::date,
    INOUT p_intpostedcount   integer           DEFAULT 0,
    INOUT p_result_cursor    refcursor         DEFAULT 'cur_findocpost'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    /* ---------------------------------------------------------
       G - the documents that are not posted yet (SP_GetFinPost)
    --------------------------------------------------------- */
    IF p_strmode = 'G' THEN

        OPEN p_result_cursor FOR
            SELECT
                t.fdoctype                             AS fdoctype,
                t.fdocno                               AS fdocno,
                to_char(MAX(t.fdate), 'YYYY-MM-DD')    AS fdate,
                MAX(t.faccountid)                      AS faccountid,
                CASE
                    WHEN t.fdoctype = 'JV' THEN SUM(COALESCE(t.fdebit, 0))
                    ELSE ABS(SUM(COALESCE(t.fdebit, 0) - COALESCE(t.fcredit, 0)))
                END                                    AS fdocamt
            FROM dbo.tblfintrans t
            WHERE t.fcoid    = p_pstrcoid
              AND t.fyear    = p_pstryear
              AND t.fbrid    = p_strbrid
              AND t.fdoctype IN (SELECT d.fdoctype FROM dbo.fillfindocpost(p_pstrcoid) d)
              AND t.forigin NOT IN ('G', 'UIG')
              AND t.fpost    = false
              AND t.fdate::date <= p_dtpasondate
            GROUP BY t.fdoctype, t.fdocno
            ORDER BY MAX(t.fdate), t.fdocno;

    /* ---------------------------------------------------------
       P - posts ONE document (SP_FinPost)
    --------------------------------------------------------- */
    ELSIF p_strmode = 'P' THEN

        UPDATE dbo.tblfintrans
           SET fpost = true
         WHERE fcoid    = p_pstrcoid
           AND fyear    = p_pstryear
           AND fbrid    = p_strbrid
           AND fdoctype = p_strdoctype
           AND fdocno   = p_strdocno
           AND fpost    = false;

        UPDATE dbo.tblarap
           SET fpost = true
         WHERE fcoid    = p_pstrcoid
           AND fyear    = p_pstryear
           AND fbrid    = p_strbrid
           AND fdoctype = p_strdoctype
           AND fdocno   = p_strdocno
           AND fpost    = false;

        p_intpostedcount := 1;

    ELSE

        RAISE EXCEPTION 'Unknown mode %', p_strmode;

    END IF;

END;
$procedure$;

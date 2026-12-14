-- =====================================================================
-- dbo.sp_finpost   (Document Post - Finance > Transaction > Document Post, mnuFinDocPost)
--
-- The port of the old SP_FinPost: posts ONE document - fpost = true on its lines in tblfintrans and tblarap (only those not
-- posted yet). p_intpostedcount is 1, as in the old procedure (the documents to post are found by dbo.sp_getfinpost, which
-- lists only the ones not posted yet).
--
--   CALL dbo.sp_finpost(p_pstrcoid => '01', p_pstryear => '2026', p_strbrid => 'JD', p_strdoctype => 'BR',
--        p_strdocno => 'JD-26000011');
--
-- Called from the backend (one call per document found, all in one transaction):
--   Backend/services/Finance/Transaction/documentPostService.ts
-- =====================================================================


DROP PROCEDURE IF EXISTS dbo.sp_finpost(character varying, character varying, character varying, character varying, character varying, integer);

CREATE OR REPLACE PROCEDURE dbo.sp_finpost(
    IN    p_pstrcoid         character varying,
    IN    p_pstryear         character varying,
    IN    p_strbrid          character varying,
    IN    p_strdoctype       character varying,
    IN    p_strdocno         character varying,
    INOUT p_intpostedcount   integer DEFAULT 0)
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    p_intpostedcount := 1;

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

END;
$procedure$;

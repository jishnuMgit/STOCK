-- =====================================================================
-- dbo.sp_finunpost   (Document Un-Post - Finance > Transaction > Document Un-Post, mnuFinDocUnPost)
--
-- The mirror of dbo.sp_finpost (the old SP_FinPost): un-posts ONE document - fpost = false on its lines in tblfintrans and
-- tblarap (only those posted). p_intunpostedcount is 1 (the documents to un-post are found by dbo.sp_getfinunpost, which
-- lists only the posted ones).
--
--   CALL dbo.sp_finunpost(p_pstrcoid => '01', p_pstryear => '2026', p_strbrid => 'JD', p_strdoctype => 'BR',
--        p_strdocno => 'JD-26000011');
--
-- Called from the backend (one call per document found, all in one transaction):
--   Backend/services/Finance/Transaction/documentUnPostService.ts
-- =====================================================================

DROP PROCEDURE IF EXISTS dbo.sp_finunpost(character varying, character varying, character varying, character varying, character varying, integer);

CREATE OR REPLACE PROCEDURE dbo.sp_finunpost(
    IN    p_pstrcoid           character varying,
    IN    p_pstryear           character varying,
    IN    p_strbrid            character varying,
    IN    p_strdoctype         character varying,
    IN    p_strdocno           character varying,
    INOUT p_intunpostedcount   integer DEFAULT 0)
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    p_intunpostedcount := 1;

    UPDATE dbo.tblfintrans
       SET fpost = false
     WHERE fcoid    = p_pstrcoid
       AND fyear    = p_pstryear
       AND fbrid    = p_strbrid
       AND fdoctype = p_strdoctype
       AND fdocno   = p_strdocno
       AND fpost    = true;

    UPDATE dbo.tblarap
       SET fpost = false
     WHERE fcoid    = p_pstrcoid
       AND fyear    = p_pstryear
       AND fbrid    = p_strbrid
       AND fdoctype = p_strdoctype
       AND fdocno   = p_strdocno
       AND fpost    = true;

END;
$procedure$;

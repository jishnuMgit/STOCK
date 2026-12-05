-- =====================================================================
-- dbo.filldocumentrvpv   (Receipt / Payment Summary report: the Document dropdown)
--
-- Only the receipts and payments of the Finance module, in their position order:
--     BR Bank Receipt, CR Cash Receipt, BP Bank Payment, CP Cash Payment
-- (Journal, Debit Note, Credit Note, Supplier Invoice ... are not listed). The names and the order come from
-- dbo.tbldocument. dbo.filldocument is not changed.
--
-- Called from the backend:  Backend/services/Finance/Report/rptRVPVSumService.ts
--   SELECT * FROM dbo.filldocumentrvpv('01');
-- =====================================================================

CREATE OR REPLACE FUNCTION dbo.filldocumentrvpv(p_strcoid character varying)
 RETURNS TABLE(fdoctype character varying, fdocname character varying)
 LANGUAGE plpgsql
AS $function$
BEGIN

    RETURN QUERY
        SELECT
            t.fdoctype,
            t.fdocname
        FROM dbo.tbldocument t
        WHERE t.fcoid = p_strcoid
          AND t.fmoduleid = 'FIN'
          AND t.fdoctype IN ('BR', 'CR', 'BP', 'CP')
        ORDER BY t.fpositionno;

END;
$function$;

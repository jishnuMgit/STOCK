-- =====================================================================
-- dbo.fillfindocpost(p_pstrcoid)   (Document Post - the finance documents that are posted here)
--
-- The old clsFinDocPost.FillCombos row filter (the commented-out one, which the Administration > Document screen
-- drives):
--     fModuleID = <finance module> AND fToBePost = 1      ORDER BY fPositionNo, fDocName
-- The finance module is 'FIN'. A document is posted here only while "To Be Post" is ticked on the Document screen
-- (today: BR, CR, BP, CP, JV, DN, CN, SINV).
-- =====================================================================

CREATE OR REPLACE FUNCTION dbo.fillfindocpost(p_pstrcoid character varying)
 RETURNS TABLE(fdoctype character varying, fdocname character varying)
 LANGUAGE plpgsql
AS $function$
BEGIN

    RETURN QUERY
        SELECT
            t.fdoctype,
            t.fdocname
        FROM dbo.tbldocument t
        WHERE t.fcoid = p_pstrcoid
          AND t.fmoduleid = 'FIN'
          AND t.ftobepost = true
        ORDER BY t.fpositionno, t.fdocname;

END;
$function$;

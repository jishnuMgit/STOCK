-- =====================================================================
-- dbo.filllookupbcaccountname   (Receipt / Payment Summary report: the Account ID / Account Name dropdowns)
--
-- The BANK and the CASH accounts together, by account name. The same as dbo.filllookupcbaccountname of the Receipt
-- screen ('B' = bank, dbo.isbank; 'C' = cash, dbo.iscash), but both in one list.
--
-- Called from the backend:  Backend/services/Finance/Report/rptRVPVSumService.ts
--   SELECT * FROM dbo.filllookupbcaccountname('01');
-- =====================================================================

CREATE OR REPLACE FUNCTION dbo.filllookupbcaccountname(p_coid character varying)
 RETURNS TABLE(fcoid character varying, faccountid character varying, fgph character varying, fgcs character varying, faccountname character varying)
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
    SELECT
        a.fcoid,
        a.faccountid,
        a.fgph,
        a.fgcs,
        a.faccountname
    FROM dbo.tblaccount AS a
    WHERE a.fcoid = p_coid
      AND (dbo.isbank(p_coid, a.faccountid) OR dbo.iscash(p_coid, a.faccountid))
    ORDER BY a.faccountname;
END;
$function$;

-- =====================================================================
-- dbo.filllookupbegbalaccountid / dbo.filllookupbegbalaccountname
-- (Finance > Transaction > Beginning Balance: the Account ID and Account Name boxes)
--
-- The same as dbo.filllookupaccountid / dbo.filllookupaccountname, but ONLY the general accounts (fgcs = 'G').
-- They are separate functions so the other screens that use the two old ones (e.g. General Ledger) stay as they are.
--
--   SELECT * FROM dbo.filllookupbegbalaccountid('01');     -- in Account ID order
--   SELECT * FROM dbo.filllookupbegbalaccountname('01');   -- in Account Name order
--
-- Called from the backend: Backend/services/Finance/Transaction/beginningBalanceService.ts
-- =====================================================================


CREATE OR REPLACE FUNCTION dbo.filllookupbegbalaccountid(p_coid character varying)
 RETURNS TABLE(fcoid character varying, faccountid character varying, fgcs character varying, fhavedivision boolean, fhavecc boolean, faccountname character varying)
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
    SELECT a.fcoid,
           a.faccountid,
           a.fgcs,
           a.fhavedivision,
           a.fhavecc,
           a.faccountname
      FROM dbo.tblaccount AS a
     WHERE a.fcoid = p_coid
       AND a.fgcs  = 'G'
       AND dbo.isaccounthead(a.fcoid, a.faccountid)
     ORDER BY a.faccountid;
END;
$function$;


CREATE OR REPLACE FUNCTION dbo.filllookupbegbalaccountname(p_coid character varying)
 RETURNS TABLE(fcoid character varying, faccountid character varying, fgcs character varying, fhavedivision boolean, fhavecc boolean, faccountname character varying)
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
    SELECT a.fcoid,
           a.faccountid,
           a.fgcs,
           a.fhavedivision,
           a.fhavecc,
           a.faccountname
      FROM dbo.tblaccount AS a
     WHERE a.fcoid = p_coid
       AND a.fgcs  = 'G'
       AND dbo.isaccounthead(a.fcoid, a.faccountid)
     ORDER BY a.faccountname;
END;
$function$;

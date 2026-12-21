-- PROCEDURE: dbo.sp_rptcustbalance(character varying, smallint, character varying, character varying, character varying, refcursor)
-- Balance Confirmation (port of SP_rptCustBalance). Same name, same parameters, same output fields as the supplied procedure.
--
-- WHY THIS REPLACES THE SUPPLIED VERSION (it could not run, in any mode):
--   1. "dbo.isarap(...) = 1": isarap returns a boolean -> ERROR: operator does not exist: boolean = integer.
--   2. it read the customer name / address (ffax, fcity, fstreetname, fbuildingno, fpostalcode, fcustcountryid) from dbo.tblaccount,
--      which has none of those columns; the customers are in dbo.tblaccountcs.
--   3. it filtered tblarap.faccountid; the customer of a transaction is tblarap.fcsaccountid (as sp_rptreceivables does).
-- The data model is the one of sp_rptreceivables:
--   customer (tblaccountcs.fcsaccountid, fcs = 'C') -> GL account (tblaccountcs.fgaccountid = tblaccount.faccountid)
--   -> GL account group (tblaccount.faccountgroupid).
--
-- p_rdaccount: 0 = One Customer      (p_straccountid = the customer)
--              1 = One GL Account    (p_straccountid = the GL account, p_strgroupid = its GL account group, optional)
--              2 (anything else) = All Customers (every customer, fcs = 'C')
-- p_strasondate: DD/MM/YYYY. A customer whose balance is 0 is not returned (as the supplied procedure).
-- Columns: fcoid, faccountid (the customer), fdate (the last transaction date), fdrcr (debit - credit), faccountname, faddress1.

CREATE OR REPLACE PROCEDURE dbo.sp_rptcustbalance(
	IN p_gstrcoid character varying,
	IN p_rdaccount smallint,
	IN p_strgroupid character varying DEFAULT NULL::character varying,
	IN p_straccountid character varying DEFAULT NULL::character varying,
	IN p_strasondate character varying DEFAULT NULL::character varying,
	INOUT p_result refcursor DEFAULT 'rptcustbalance_cursor'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
BEGIN

    OPEN p_result FOR

    WITH cust_balance AS
    (
        SELECT
            a.fcoid,
            a.fcsaccountid AS faccountid,
            MAX(a.fdate) AS fdate,
            SUM(COALESCE(a.fdebit, 0) - COALESCE(a.fcredit, 0)) AS fdrcr
        FROM dbo.tblarap a
        INNER JOIN dbo.tblaccountcs c
            ON  c.fcoid = a.fcoid
            AND c.fcsaccountid = a.fcsaccountid
            AND c.fcs = 'C'
        LEFT JOIN dbo.tblaccount g
            ON  g.fcoid = c.fcoid
            AND g.faccountid = c.fgaccountid
        WHERE a.fcoid = p_gstrcoid
          AND
          (
                (p_rdaccount = 0 AND a.fcsaccountid = p_straccountid)

             OR (p_rdaccount = 1
                 AND c.fgaccountid = p_straccountid
                 AND (COALESCE(p_strgroupid, '') = '' OR g.faccountgroupid = p_strgroupid))

             OR (p_rdaccount NOT IN (0, 1))
          )
          AND a.fdate::date <= TO_DATE(p_strasondate, 'DD/MM/YYYY')
        GROUP BY a.fcoid, a.fcsaccountid
        HAVING SUM(COALESCE(a.fdebit, 0) - COALESCE(a.fcredit, 0)) <> 0
    )

    SELECT
        a.fcoid,
        a.faccountid,
        a.fdate,
        a.fdrcr,
        b.fcsaccountname AS faccountname,
        -- "city , street , Building # no , P O Box # postal" (a part that is empty is left out)
        CONCAT_WS(' , ',
            NULLIF(BTRIM(b.fcity), ''),
            NULLIF(BTRIM(b.fstreetname), ''),
            CASE WHEN NULLIF(BTRIM(b.fbuildingno), '') IS NOT NULL THEN 'Building # ' || BTRIM(b.fbuildingno) END,
            CASE WHEN NULLIF(BTRIM(b.fpostalcode), '') IS NOT NULL THEN 'P O Box # ' || BTRIM(b.fpostalcode) END
        ) AS faddress1
    FROM cust_balance a
    LEFT JOIN dbo.tblaccountcs b
        ON  b.fcoid = a.fcoid
        AND b.fcsaccountid = a.faccountid
    ORDER BY a.faccountid;

END;
$BODY$;

ALTER PROCEDURE dbo.sp_rptcustbalance(character varying, smallint, character varying, character varying, character varying, refcursor)
    OWNER TO postgres;

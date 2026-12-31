-- =====================================================================
-- C/S BEGINNING BALANCE LIST (the Print of Finance > Reports > A/R & A/P > C/S Beginning Balance List)
--
-- One row for EVERY customer (p_rdgcs = 'C') or supplier (p_rdgcs = 'S') of dbo.tblaccountcs: ID, Name,
-- Division ID and the balance of all its Beginning Balance lines (dbo.tblarap, fdoctype 'BG') of all branches,
-- posted and not posted. A customer with divisions (dbo.tblcustdivision) has one row for EACH division, with
-- that division's balance; a line saved without a division is on a row with an empty Division ID.
-- One with no lines has the balance 0. The balance is CREDIT minus DEBIT: positive = Cr, negative = Dr (as on the screen).
-- A customer/supplier has one Division ID on the C/S Beginning Balance screen.
--
-- p_strfromid / p_strtoid: the customers/suppliers from one ID to the other (in either order).
--   One: both are that ID. Range: From and To. All: both ''.
-- Run it once (run it again after a change: it replaces the old one).
-- =====================================================================

-- the earlier version had one ID parameter (p_strcsaccountid)
DROP PROCEDURE IF EXISTS dbo.sp_rptcsbeginningbalancelist(character varying, character varying, character varying, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptcsbeginningbalancelist(
    IN p_pstrcoid character varying,
    IN p_rdgcs character varying,
    IN p_strfromid character varying DEFAULT ''::character varying,
    IN p_strtoid character varying DEFAULT ''::character varying,
    INOUT p_result_cursor refcursor DEFAULT 'csbegbal_list_cursor'::refcursor)
LANGUAGE plpgsql
AS $procedure$
BEGIN
    OPEN p_result_cursor FOR
        WITH line AS (
            SELECT
                a.fcsaccountid,
                coalesce(trim(a.fdivid), '') AS fdivid,
                coalesce(a.fcredit, 0) - coalesce(a.fdebit, 0) AS famount
            FROM dbo.tblarap a
            WHERE a.fcoid = p_pstrcoid
              AND a.fdoctype = 'BG'
            UNION ALL
            -- every division of a customer, also one with nothing in it
            SELECT d.fcustomerid, coalesce(trim(d.fdivid), ''), 0
            FROM dbo.tblcustdivision d
            WHERE d.fcoid = p_pstrcoid
        )
        SELECT
            c.fcsaccountid,
            coalesce(c.fcsaccountname, '') AS fcsaccountname,
            coalesce(l.fdivid, '') AS fdivid,
            coalesce(sum(l.famount), 0) AS fbalance
        FROM dbo.tblaccountcs c
        LEFT JOIN line l
          ON l.fcsaccountid = c.fcsaccountid
        WHERE c.fcoid = p_pstrcoid
          AND c.fcs = p_rdgcs
          AND (coalesce(p_strfromid, '') = ''
               OR c.fcsaccountid BETWEEN least(p_strfromid, p_strtoid) AND greatest(p_strfromid, p_strtoid))
        GROUP BY c.fcsaccountid, c.fcsaccountname, coalesce(l.fdivid, '')
        ORDER BY c.fcsaccountid, coalesce(l.fdivid, '');
END;
$procedure$;

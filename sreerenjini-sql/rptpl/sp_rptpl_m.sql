-- ============================================================
-- Profit & Loss report - FOR A MONTH
-- Port of SP_rptPL_M.  (For a Period is dbo.sp_rptpl_p, in sp_rptpl_p.sql.)
-- Run this in pgAdmin on stock_db_new.
--
-- One row per Income / Expense account, with:
--     ffm_drcr : For the Month  - the whole month of p_strasondate
--     fum_drcr : Upto the Month - from the start of the year up to p_strasondate
--
--   - The year is the year of the as-on date (as the old procedure).
--   - Postings are read from the ledger account (fgaccountid), like the Trial Balance and the Balance Sheet.
--   - A posting is added to its account and to every parent of it (levels 3, 2, 1).
--   - Income is shown as a positive figure (the sign is flipped).
--   - Year-close (YC) entries are left out (same as sp_rpttb / sp_rptbs), so a closed year still shows its profit.
--
--   p_rdgbranch       : 0 one branch (p_strbrid),     1 all branches
--   p_rdgcc           : 0 one cost center (p_strccid), 1 all cost centers
--   p_strasondate     : DD/MM/YYYY (the report page sends the last day of the month)
--   p_intaccountlevel : 1 to 4
--   p_cbopoststatus   : 0 not posted, 1 posted, 2 all
--   p_blnprint0bal    : false -> accounts with no figures are left out
--   p_blnprintacgroup : true  -> every level down to p_intaccountlevel;  false -> only p_intaccountlevel
--
-- Call (one transaction): CALL dbo.sp_rptpl_m('01',1,NULL,1,NULL,'31/12/2026',4,2,false,true,'cur_x');
--                         FETCH ALL FROM "cur_x";
-- ============================================================
CREATE OR REPLACE PROCEDURE dbo.sp_rptpl_m(
    IN p_pstrcoid          character varying,
    IN p_rdgbranch         smallint,
    IN p_strbrid           character varying,
    IN p_rdgcc             smallint,
    IN p_strccid           character varying,
    IN p_strasondate       character varying,
    IN p_intaccountlevel   smallint,
    IN p_cbopoststatus     smallint,
    IN p_blnprint0bal      boolean,
    IN p_blnprintacgroup   boolean,
    INOUT p_result_cursor  refcursor DEFAULT 'cur_rptpl_m'::refcursor
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_asondate   date;
    v_monthstart date;
    v_year       varchar(4);
BEGIN
    IF p_strasondate IS NULL THEN
        RAISE EXCEPTION 'date is required';
    END IF;
    IF p_intaccountlevel IS NULL OR p_intaccountlevel NOT BETWEEN 1 AND 4 THEN
        RAISE EXCEPTION 'account level must be from 1 to 4';
    END IF;

    v_asondate   := to_date(p_strasondate, 'DD/MM/YYYY');
    v_monthstart := date_trunc('month', v_asondate)::date;
    v_year       := extract(year FROM v_asondate)::int::varchar;

    OPEN p_result_cursor FOR
    WITH RECURSIVE
    -- every income / expense account with all its parents (the level-1 account is its own parent, so stop at level 1)
    up AS (
        SELECT a.faccountid AS leaf, a.faccountid AS cur, a.faccountlevel AS lvl, a.faccountgroupid AS par
        FROM dbo.tblaccount a
        WHERE a.fcoid = p_pstrcoid
          AND a.faccounttypeid IN ('3', '4')
          AND a.faccountlevel >= 4
        UNION ALL
        SELECT u.leaf, a.faccountid, a.faccountlevel, a.faccountgroupid
        FROM up u
        JOIN dbo.tblaccount a ON a.fcoid = p_pstrcoid AND a.faccountid = u.par
        WHERE u.lvl > 1 AND a.faccountid <> u.cur
    ),
    -- fm = For the Month (the whole month of the date), um = Upto the Month (the start of the year to the date)
    tr AS (
        SELECT f.fgaccountid AS acct,
               SUM(CASE WHEN f.fdate::date >= v_monthstart THEN COALESCE(f.fdebit, 0) - COALESCE(f.fcredit, 0) ELSE 0 END) AS fm,
               SUM(CASE WHEN f.fdate::date <= v_asondate THEN COALESCE(f.fdebit, 0) - COALESCE(f.fcredit, 0) ELSE 0 END) AS um
        FROM dbo.tblfintrans f
        WHERE f.fcoid = p_pstrcoid
          AND f.fyear = v_year
          AND f.fdate::date < v_monthstart + interval '1 month'
          AND f.fdoctype <> 'YC'
          AND (p_rdgbranch <> 0 OR f.fbrid = p_strbrid)
          AND (p_rdgcc <> 0 OR f.fccid = p_strccid)
          AND (
                p_cbopoststatus NOT IN (0, 1)
                OR (p_cbopoststatus = 0 AND f.fpost = false)
                OR (p_cbopoststatus = 1 AND f.fpost = true)
              )
        GROUP BY f.fgaccountid
    ),
    -- each account (and each parent) = the sum of the accounts under it
    node AS (
        SELECT u.cur AS aid,
               SUM(COALESCE(t.fm, 0)) AS fm,
               SUM(COALESCE(t.um, 0)) AS um,
               bool_or(COALESCE(t.fm, 0) <> 0 OR COALESCE(t.um, 0) <> 0) AS used
        FROM up u
        LEFT JOIN tr t ON t.acct = u.leaf
        GROUP BY u.cur
    ),
    -- the path of every account from level 1, to list a parent before its accounts
    tree AS (
        SELECT a.faccountid AS aid, a.faccountlevel AS lvl, ARRAY[a.faccountid::text] AS path
        FROM dbo.tblaccount a
        WHERE a.fcoid = p_pstrcoid
          AND a.faccounttypeid IN ('3', '4')
          AND a.faccountlevel = 1
        UNION ALL
        SELECT a.faccountid, a.faccountlevel, t.path || a.faccountid::text
        FROM tree t
        JOIN dbo.tblaccount a ON a.fcoid = p_pstrcoid AND a.faccountgroupid = t.aid AND a.faccountlevel = t.lvl + 1
    )
    SELECT
        p_pstrcoid                                                           AS fcoid,
        (CASE WHEN a.faccounttypeid = '3' THEN 1 ELSE 2 END)::smallint       AS fgroupby,
        a.faccountid::varchar                                                AS faccountid,
        a.faccountname                                                       AS faccountname,
        a.faccountlevel::smallint                                            AS faccountlevel,
        ((CASE WHEN a.faccounttypeid = '3' THEN -1 ELSE 1 END) * n.fm)::numeric(18,2)          AS ffm_drcr,
        ((CASE WHEN a.faccounttypeid = '3' THEN -1 ELSE 1 END) * n.um)::numeric(18,2)          AS fum_drcr
    FROM tree t
    JOIN node n ON n.aid = t.aid
    JOIN dbo.tblaccount a ON a.fcoid = p_pstrcoid AND a.faccountid = t.aid
    WHERE (p_blnprint0bal OR n.used)
      AND (
            (p_blnprintacgroup AND a.faccountlevel <= p_intaccountlevel)
            OR a.faccountlevel = p_intaccountlevel
          )
    ORDER BY fgroupby, t.path;
END;
$procedure$;

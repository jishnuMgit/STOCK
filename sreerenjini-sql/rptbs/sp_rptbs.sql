-- ============================================================
-- Balance Sheet report
-- Port of SP_rptBS / SP_rptBS_NEW into a Postgres procedure.   Run this in pgAdmin on stock_db_new.
--
-- Assets and Liabilities as on a date, in three columns:
--     fdrcr              : the As On Date
--     fprevdrcr          : the same date ONE year back   (its own financial year)
--     fyearbefprevdrcr   : the same date TWO years back  (its own financial year)
--   (the old procedure mixed the years up - the previous-year column read the year before last and the
--    last column read last year. Here each column reads its own year.)
--
-- One row per account at the requested level (p_intaccountlevel: 2, 3 or 4), with its level-1 group
-- (ASSETS / LIABILITIES) and level-2 sub-group (CURRENT ASSETS ...) so the report can print the headings and totals.
--   - Postings are totalled by their parent at that level, like dbo.getaccountgroupid (a level-5 account goes to its level-4 parent).
--   - Liabilities are shown as positive figures (the sign is flipped in ALL three columns).
--   - The profit of the year (income - expense up to the date) is added to the profit account,
--     the account set as 'P&L' in tblfinsetting. When that account is not in the chart any more,
--     the level-4 account named CURRENT YEAR EARNINGS is used.
--   - Year-close (YC) entries are left out (same as sp_rpttb), so the profit is the same before and after the year is closed.
--
--   p_rdgbranch    : 0 one branch (p_strbrid), 1 all branches
--   p_strasondate  : DD/MM/YYYY
--   p_blnprint0bal : false -> accounts with no figures in any of the three columns are left out
--   p_cbopoststatus: 0 not posted, 1 posted, 2 all
--
-- Call (one transaction): CALL dbo.sp_rptbs('01',1,NULL,'09/12/2026',3,false,2,'cur_x');
--                         FETCH ALL FROM "cur_x";
-- ============================================================
CREATE OR REPLACE PROCEDURE dbo.sp_rptbs(
    IN p_pstrcoid          character varying,
    IN p_rdgbranch         smallint,
    IN p_strbrid           character varying,
    IN p_strasondate       character varying,
    IN p_intaccountlevel   smallint,
    IN p_blnprint0bal      boolean,
    IN p_cbopoststatus     smallint,
    INOUT p_result_cursor  refcursor DEFAULT 'cur_rptbs'::refcursor
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_on    date;
    v_plid  varchar(12);
BEGIN
    IF p_strasondate IS NULL THEN
        RAISE EXCEPTION 'as on date is required';
    END IF;
    IF p_intaccountlevel IS NULL OR p_intaccountlevel NOT BETWEEN 2 AND 4 THEN
        RAISE EXCEPTION 'account level must be from 2 to 4';
    END IF;

    v_on := to_date(p_strasondate, 'DD/MM/YYYY');

    -- the profit account: the P&L setting, or (when it is not in the chart) CURRENT YEAR EARNINGS
    v_plid := dbo.getplaccountid(p_pstrcoid);
    IF NOT EXISTS (SELECT 1 FROM dbo.tblaccount a WHERE a.fcoid = p_pstrcoid AND a.faccountid = v_plid) THEN
        SELECT a.faccountid INTO v_plid
        FROM dbo.tblaccount a
        WHERE a.fcoid = p_pstrcoid
          AND a.faccountlevel = 4
          AND upper(trim(a.faccountname)) = 'CURRENT YEAR EARNINGS'
        ORDER BY a.faccountid
        LIMIT 1;
    END IF;

    IF v_plid IS NULL THEN
        RAISE EXCEPTION 'the profit account was not found (set P&L in Finance Settings)';
    END IF;

    OPEN p_result_cursor FOR
    WITH RECURSIVE
    -- every account with all its parents (the level-1 group repeats itself as its own parent, so stop at level 1)
    up AS (
        SELECT a.faccountid AS leaf, a.faccountid AS cur, a.faccountlevel AS lvl, a.faccountgroupid AS par
        FROM dbo.tblaccount a
        WHERE a.fcoid = p_pstrcoid
        UNION ALL
        SELECT u.leaf, a.faccountid, a.faccountlevel, a.faccountgroupid
        FROM up u
        JOIN dbo.tblaccount a ON a.fcoid = p_pstrcoid AND a.faccountid = u.par
        WHERE u.lvl > 1 AND a.faccountid <> u.cur
    ),
    -- the three dates: j = 0 this year, 1 one year back, 2 two years back (each in its own financial year)
    per AS (
        SELECT j,
               (v_on - make_interval(years => j))::date                          AS d,
               extract(year FROM (v_on - make_interval(years => j)))::int::varchar AS yr
        FROM generate_series(0, 2) AS j
    ),
    -- postings: assets / liabilities as they are; income and expenses go to the profit account
    tr AS (
        SELECT CASE WHEN a.faccounttypeid IN ('3', '4') THEN v_plid ELSE f.fgaccountid END AS acct,
               p.j,
               COALESCE(f.fdebit, 0) - COALESCE(f.fcredit, 0) AS amt
        FROM dbo.tblfintrans f
        JOIN dbo.tblaccount a ON a.fcoid = f.fcoid AND a.faccountid = f.fgaccountid
        JOIN per p ON f.fyear = p.yr AND f.fdate::date <= p.d
        WHERE f.fcoid = p_pstrcoid
          AND f.fdoctype <> 'YC'
          AND a.faccounttypeid IN ('1', '2', '3', '4')
          AND (p_rdgbranch <> 0 OR f.fbrid = p_strbrid)
          AND (
                p_cbopoststatus NOT IN (0, 1)
                OR (p_cbopoststatus = 0 AND f.fpost = false)
                OR (p_cbopoststatus = 1 AND f.fpost = true)
              )
    ),
    agg AS (
        SELECT t.acct,
               SUM(CASE WHEN t.j = 0 THEN t.amt ELSE 0 END) AS a0,
               SUM(CASE WHEN t.j = 1 THEN t.amt ELSE 0 END) AS a1,
               SUM(CASE WHEN t.j = 2 THEN t.amt ELSE 0 END) AS a2
        FROM tr t
        GROUP BY t.acct
    ),
    -- every asset / liability account of the chart (so Print 0 Balance = Yes lists them all), liabilities with the sign flipped
    leafv AS (
        SELECT a.faccountid AS leaf,
               CASE WHEN a.faccounttypeid = '2' THEN -1 ELSE 1 END AS sgn,
               COALESCE(g.a0, 0) AS a0, COALESCE(g.a1, 0) AS a1, COALESCE(g.a2, 0) AS a2
        FROM dbo.tblaccount a
        LEFT JOIN agg g ON g.acct = a.faccountid
        WHERE a.fcoid = p_pstrcoid
          AND a.faccounttypeid IN ('1', '2')
          AND a.faccountlevel >= 4
    ),
    lines AS (
        SELECT l1.cur AS gid, l2.cur AS sid, ln.cur AS aid,
               SUM(v.sgn * v.a0) AS c0,
               SUM(v.sgn * v.a1) AS c1,
               SUM(v.sgn * v.a2) AS c2
        FROM leafv v
        JOIN up ln ON ln.leaf = v.leaf AND ln.lvl = p_intaccountlevel
        JOIN up l2 ON l2.leaf = v.leaf AND l2.lvl = 2
        JOIN up l1 ON l1.leaf = v.leaf AND l1.lvl = 1
        GROUP BY l1.cur, l2.cur, ln.cur
    )
    SELECT
        p_pstrcoid                  AS fcoid,
        s.gid::varchar              AS fgroupid,
        ga.faccountname             AS fgroupname,
        s.sid::varchar              AS fsubgroupid,
        sa.faccountname             AS fsubgroupname,
        s.aid::varchar              AS faccountid,
        aa.faccountname             AS faccountname,
        s.c0::numeric(18,2)         AS fdrcr,
        s.c1::numeric(18,2)         AS fprevdrcr,
        s.c2::numeric(18,2)         AS fyearbefprevdrcr
    FROM lines s
    LEFT JOIN dbo.tblaccount ga ON ga.fcoid = p_pstrcoid AND ga.faccountid = s.gid
    LEFT JOIN dbo.tblaccount sa ON sa.fcoid = p_pstrcoid AND sa.faccountid = s.sid
    LEFT JOIN dbo.tblaccount aa ON aa.fcoid = p_pstrcoid AND aa.faccountid = s.aid
    WHERE p_blnprint0bal OR s.c0 <> 0 OR s.c1 <> 0 OR s.c2 <> 0
    ORDER BY s.gid, s.sid, s.aid;
END;
$procedure$;

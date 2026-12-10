-- ============================================================
-- General Ledger - Group report
-- Port of SP_rptGLGroup (As On Date) + SP_rptGLGroupP (For A Period)
-- into ONE procedure.   Run this in pgAdmin on stock_db_new.
--
--   p_rdgperiod = 0 : As On Date  (p_strfromdate is the date, p_strtodate is ignored)
--                     every posting of the year up to the date, net per child:
--                     net > 0 -> Debit, net < 0 -> Credit  (fopdrcr is 0)
--   p_rdgperiod = 1 : For A Period (both dates, in the SAME year)
--                     fopdrcr = opening (BG / OP entries + everything before the From Date)
--                     fdr / fcr = totals between From and To
--                     fcldrcr = fopdrcr + fdr - fcr
--
--   p_rdgbranch    : 0 one branch (p_strbrid), 1 all branches
--   p_cbopoststatus: 0 not posted, 1 posted, 2 all
--   p_blnprint0bal : false -> children with no figures are left out
--
-- Children = the accounts one level below the selected group
-- (group level 1 -> level 2 groups, level 2 -> level 3 groups, level 3 -> level 4 accounts).
-- Postings are totalled by their parent at that level (dbo.getaccountgroupid);
-- every direct child of the group is listed, even with no postings.
--
-- Same filters as sp_rpttb: year-close (YC) entries are left out.
--
-- Call (one transaction): CALL dbo.sp_rptglgroup('01',1,NULL,'1100000',1,'01/01/2026','31/12/2026',2,true,'cur_x');
--                         FETCH ALL FROM "cur_x";
-- ============================================================
CREATE OR REPLACE PROCEDURE dbo.sp_rptglgroup(
    IN p_pstrcoid          character varying,
    IN p_rdgbranch         smallint,
    IN p_strbrid           character varying,
    IN p_straccountgroupid character varying,
    IN p_rdgperiod         smallint,
    IN p_strfromdate       character varying,
    IN p_strtodate         character varying,
    IN p_cbopoststatus     smallint,
    IN p_blnprint0bal      boolean,
    INOUT p_result_cursor  refcursor DEFAULT 'cur_rptglgroup'::refcursor
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_fromdate date;
    v_todate   date;
    v_year     varchar(4);
    v_level    integer;
    v_child    integer;
BEGIN
    IF p_strfromdate IS NULL THEN
        RAISE EXCEPTION 'date is required';
    END IF;

    v_fromdate := to_date(p_strfromdate, 'DD/MM/YYYY');

    IF p_rdgperiod = 0 THEN
        v_todate := v_fromdate;                       -- As On Date
    ELSE
        IF p_strtodate IS NULL THEN
            RAISE EXCEPTION 'to date is required';
        END IF;
        v_todate := to_date(p_strtodate, 'DD/MM/YYYY');

        IF v_fromdate > v_todate THEN
            RAISE EXCEPTION 'from date cannot be greater than to date';
        END IF;
        IF extract(year FROM v_fromdate) <> extract(year FROM v_todate) THEN
            RAISE EXCEPTION 'the period must be within one year';
        END IF;
    END IF;

    v_year := extract(year FROM v_fromdate)::varchar(4);

    v_level := dbo.getaccountlevel(p_pstrcoid, p_straccountgroupid);

    IF v_level IS NULL THEN
        RAISE EXCEPTION 'account group not found';
    END IF;
    IF v_level NOT IN (1, 2, 3) THEN
        RAISE EXCEPTION 'select an account group of level 1 to 3';
    END IF;

    v_child := v_level + 1;

    OPEN p_result_cursor FOR
    WITH tr AS (
        SELECT
            dbo.getaccountgroupid(f.fcoid, f.fgaccountid, v_child) AS childid,
            COALESCE(f.fdebit, 0)  AS dr,
            COALESCE(f.fcredit, 0) AS cr,
            (f.fdoctype IN ('BG', 'OP')) AS is_open,
            f.fdate::date AS d
        FROM dbo.tblfintrans f
        WHERE f.fcoid = p_pstrcoid
          AND f.fyear = v_year
          AND f.fdoctype <> 'YC'
          AND (p_rdgbranch <> 0 OR f.fbrid = p_strbrid)
          AND (
                p_cbopoststatus NOT IN (0, 1)
                OR (p_cbopoststatus = 0 AND f.fpost = false)
                OR (p_cbopoststatus = 1 AND f.fpost = true)
              )
          AND dbo.getaccountgroupid(f.fcoid, f.fgaccountid, v_level) = p_straccountgroupid
    ),
    agg AS (
        SELECT
            t.childid,
            -- As On Date: the net of everything up to the date (kept in "op" for now)
            -- Period    : the opening = BG / OP entries + everything before the From Date
            SUM(CASE
                    WHEN p_rdgperiod = 0 THEN
                        CASE WHEN t.is_open OR t.d <= v_todate THEN t.dr - t.cr ELSE 0 END
                    ELSE
                        CASE WHEN t.is_open OR t.d < v_fromdate THEN t.dr - t.cr ELSE 0 END
                END) AS op,
            SUM(CASE WHEN p_rdgperiod <> 0 AND NOT t.is_open AND t.d >= v_fromdate AND t.d <= v_todate
                     THEN t.dr ELSE 0 END) AS pdr,
            SUM(CASE WHEN p_rdgperiod <> 0 AND NOT t.is_open AND t.d >= v_fromdate AND t.d <= v_todate
                     THEN t.cr ELSE 0 END) AS pcr
        FROM tr t
        GROUP BY t.childid
    ),
    kids AS (
        SELECT a.faccountid AS childid
        FROM dbo.tblaccount a
        WHERE a.fcoid = p_pstrcoid
          AND a.faccountgroupid = p_straccountgroupid
        UNION
        SELECT g.childid FROM agg g WHERE g.childid IS NOT NULL
    ),
    calc AS (
        SELECT
            k.childid,
            CASE WHEN p_rdgperiod = 0 THEN 0 ELSE COALESCE(g.op, 0) END AS fopdrcr,
            CASE WHEN p_rdgperiod = 0 THEN GREATEST(COALESCE(g.op, 0), 0)
                 ELSE COALESCE(g.pdr, 0) END                              AS fdr,
            CASE WHEN p_rdgperiod = 0 THEN GREATEST(-COALESCE(g.op, 0), 0)
                 ELSE COALESCE(g.pcr, 0) END                              AS fcr,
            CASE WHEN p_rdgperiod = 0 THEN COALESCE(g.op, 0)
                 ELSE COALESCE(g.op, 0) + COALESCE(g.pdr, 0) - COALESCE(g.pcr, 0) END AS fcldrcr
        FROM kids k
        LEFT JOIN agg g ON g.childid = k.childid
    )
    SELECT
        p_pstrcoid                         AS fcoid,
        p_straccountgroupid::varchar       AS fparentaccountid,
        pa.faccountname                    AS parentaccountname,
        c.childid::varchar                 AS fchildaccountid,
        ca.faccountname                    AS childaccountname,
        c.fopdrcr::numeric(18,2)           AS fopdrcr,
        c.fdr::numeric(18,2)               AS fdr,
        c.fcr::numeric(18,2)               AS fcr,
        c.fcldrcr::numeric(18,2)           AS fcldrcr
    FROM calc c
    LEFT JOIN dbo.tblaccount ca ON ca.fcoid = p_pstrcoid AND ca.faccountid = c.childid
    LEFT JOIN dbo.tblaccount pa ON pa.fcoid = p_pstrcoid AND pa.faccountid = p_straccountgroupid
    WHERE c.childid <> p_straccountgroupid
      AND (p_blnprint0bal OR c.fopdrcr <> 0 OR c.fdr <> 0 OR c.fcr <> 0)
    ORDER BY c.childid;
END;
$procedure$;

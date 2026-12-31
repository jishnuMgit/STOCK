-- PROCEDURE: dbo.sp_rptreceivables(character varying, smallint, character varying, smallint, character varying, character varying, character varying, smallint, boolean, boolean, smallint, character varying, character varying, refcursor)
-- Receivables, now with the GL Account filter / grouping (same relationship as Ageing of Receivables):
--   customer (tblaccountcs.fcsaccountid) -> GL account (tblaccountcs.fgaccountid, = tblaccount.faccountid)
--   -> GL account group (tblaccount.faccountgroupid).
-- New parameters: p_rdgaccount (0 = One GL Account, 1 = All GL Accounts), p_strgroupid (GL Account Group ID, optional),
-- p_straccountid (GL Account ID). The rows now also return fgaccountid, fgaccountname, fgroupid, fgroupname.
-- Temporary tables are named with a leading # ("#tblReceivables", "#tblReceivablesSUM"). Opening (fopbal), Debit (fdebit), Credit (fcredit) and
-- Balance (fbalance = opening + debit - credit) are returned for every customer. The calculations (opening balance, debit, credit, closing balance) and the branch / date / post status / zero balance filters are unchanged.

DROP PROCEDURE IF EXISTS dbo.sp_rptreceivables(character varying, smallint, character varying, smallint, character varying, character varying, character varying, smallint, boolean, boolean, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptreceivables(
	IN p_pstrcoid character varying,
	IN p_rdgbranch smallint,
	IN p_strbrid character varying,
	IN p_rdgperiod smallint,
	IN p_strfromdate character varying,
	IN p_strtodate character varying,
	IN p_strasondate character varying,
	IN p_cbopoststatus smallint,
	IN p_blnprint0bal boolean,
	IN p_chkorderbyacname boolean,
	IN p_rdgaccount smallint DEFAULT 1,
	IN p_strgroupid character varying DEFAULT NULL,
	IN p_straccountid character varying DEFAULT NULL,
	INOUT p_result refcursor DEFAULT 'rptreceivables_cursor'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_fromdate date;
    v_todate date;
    v_asondate date;
BEGIN
    v_fromdate := to_date(p_strfromdate, 'DD/MM/YYYY');
    v_todate   := to_date(p_strtodate,   'DD/MM/YYYY');
    v_asondate := to_date(p_strasondate, 'DD/MM/YYYY');

    DROP TABLE IF EXISTS "#tblReceivables";
    DROP TABLE IF EXISTS "#tblReceivablesSUM";

    CREATE TEMP TABLE "#tblReceivables"
    (
        fcoid varchar(3),
        fcsaccountid varchar(12),
        fdebit numeric(18,2) DEFAULT 0,
        fcredit numeric(18,2) DEFAULT 0,
        fopbal numeric(18,2) DEFAULT 0,
        fbalance numeric(18,2) DEFAULT 0,
        fdrcr numeric(18,2) DEFAULT 0,
        fcu_drcr numeric(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    CREATE TEMP TABLE "#tblReceivablesSUM"
    (
        fcoid varchar(3),
        fcsaccountid varchar(12),
        fdebit numeric(18,2) DEFAULT 0,
        fcredit numeric(18,2) DEFAULT 0,
        fopbal numeric(18,2) DEFAULT 0,
        fbalance numeric(18,2) DEFAULT 0,
        fcu_drcr numeric(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    ----------------------------------------------------------------
    -- MODE 0 : RECEIVABLES AS ON DATE
    ----------------------------------------------------------------
    IF p_rdgperiod = 0 THEN

        INSERT INTO "#tblReceivables" (fcoid, fcsaccountid, fdebit, fcredit, fdrcr)
        SELECT f.fcoid, f.fcsaccountid,
               SUM(COALESCE(f.fdebit, 0)),
               SUM(COALESCE(f.fcredit, 0)),
               SUM(COALESCE(f.fdebit, 0) - COALESCE(f.fcredit, 0))
        FROM dbo.tblarap f
        WHERE f.fcoid = p_pstrcoid
          AND dbo.isar(f.fcoid, f.fcsaccountid) = true
          AND (p_rdgbranch <> 0 OR f.fbrid = p_strbrid)
          AND (
                p_cbopoststatus NOT IN (0, 1)
                OR (p_cbopoststatus = 0 AND f.fpost = false)
                OR (p_cbopoststatus = 1 AND f.fpost = true)
              )
          AND f.fdate::date <= v_asondate
        GROUP BY f.fcoid, f.fcsaccountid;

        IF p_blnprint0bal = false THEN
            DELETE FROM "#tblReceivables" WHERE fdrcr = 0;   -- FIX: was fdrc
        END IF;

        UPDATE "#tblReceivables"
        SET fopbal = 0,
            fbalance = fdrcr;

        IF p_rdgaccount = 0 THEN
            DELETE FROM "#tblReceivables" t
             WHERE NOT EXISTS (
                   SELECT 1
                     FROM dbo.tblaccountcs c
                     LEFT JOIN dbo.tblaccount g ON g.fcoid = c.fcoid AND g.faccountid = c.fgaccountid
                    WHERE c.fcoid = t.fcoid
                      AND c.fcsaccountid = t.fcsaccountid
                      AND c.fgaccountid = p_straccountid
                      AND (COALESCE(p_strgroupid, '') = '' OR g.faccountgroupid = p_strgroupid));
        END IF;

        IF p_chkorderbyacname = false THEN
            OPEN p_result FOR
            SELECT a.*, b.fcsaccountname, b.fgaccountid, ga.faccountname AS fgaccountname,
                   ga.faccountgroupid AS fgroupid, gg.faccountname AS fgroupname
            FROM "#tblReceivables" a
            LEFT JOIN dbo.tblaccountcs b
                   ON a.fcoid = b.fcoid AND a.fcsaccountid = b.fcsaccountid
            LEFT JOIN dbo.tblaccount ga ON ga.fcoid = b.fcoid AND ga.faccountid = b.fgaccountid
            LEFT JOIN dbo.tblaccount gg ON gg.fcoid = ga.fcoid AND gg.faccountid = ga.faccountgroupid
            ORDER BY a.fcsaccountid;
        ELSE
            OPEN p_result FOR
            SELECT a.*, b.fcsaccountname, b.fgaccountid, ga.faccountname AS fgaccountname,
                   ga.faccountgroupid AS fgroupid, gg.faccountname AS fgroupname
            FROM "#tblReceivables" a
            LEFT JOIN dbo.tblaccountcs b
                   ON a.fcoid = b.fcoid AND a.fcsaccountid = b.fcsaccountid
            LEFT JOIN dbo.tblaccount ga ON ga.fcoid = b.fcoid AND ga.faccountid = b.fgaccountid
            LEFT JOIN dbo.tblaccount gg ON gg.fcoid = ga.fcoid AND gg.faccountid = ga.faccountgroupid
            ORDER BY b.fcsaccountname;                        -- FIX: was b.faccountname
        END IF;

    ----------------------------------------------------------------
    -- MODE 1 : PERIOD-WISE RECEIVABLES
    ----------------------------------------------------------------
    ELSE

        -- opening balance before from date
        INSERT INTO "#tblReceivables" (fcoid, fcsaccountid, fopbal)
        SELECT f.fcoid, f.fcsaccountid,
               SUM(COALESCE(f.fdebit, 0) - COALESCE(f.fcredit, 0))
        FROM dbo.tblarap f
        WHERE f.fcoid = p_pstrcoid
          AND dbo.isar(f.fcoid, f.fcsaccountid) = true
          AND (p_rdgbranch <> 0 OR f.fbrid = p_strbrid)
          AND (
                p_cbopoststatus NOT IN (0, 1)
                OR (p_cbopoststatus = 0 AND f.fpost = false)
                OR (p_cbopoststatus = 1 AND f.fpost = true)
              )
          AND f.fdate::date < v_fromdate
        GROUP BY f.fcoid, f.fcsaccountid;

        -- current period debit / credit
        INSERT INTO "#tblReceivables" (fcoid, fcsaccountid, fdebit, fcredit, fcu_drcr)
        SELECT f.fcoid, f.fcsaccountid,
               SUM(COALESCE(f.fdebit, 0)),
               SUM(COALESCE(f.fcredit, 0)),
               SUM(COALESCE(f.fdebit, 0) - COALESCE(f.fcredit, 0))
        FROM dbo.tblarap f
        WHERE f.fcoid = p_pstrcoid
          AND dbo.isar(f.fcoid, f.fcsaccountid) = true
          AND (p_rdgbranch <> 0 OR f.fbrid = p_strbrid)
          AND (
                p_cbopoststatus NOT IN (0, 1)
                OR (p_cbopoststatus = 0 AND f.fpost = false)
                OR (p_cbopoststatus = 1 AND f.fpost = true)
              )
          AND f.fdate::date >= v_fromdate
          AND f.fdate::date <= v_todate
        GROUP BY f.fcoid, f.fcsaccountid;

        -- summary
        INSERT INTO "#tblReceivablesSUM" (fcoid, fcsaccountid, fdebit, fcredit, fcu_drcr, fopbal)
        SELECT f.fcoid, f.fcsaccountid,
               SUM(COALESCE(f.fdebit, 0)),
               SUM(COALESCE(f.fcredit, 0)),
               SUM(COALESCE(f.fcu_drcr, 0)),
               SUM(COALESCE(f.fopbal, 0))
        FROM "#tblReceivables" f
        GROUP BY f.fcoid, f.fcsaccountid;

        -- closing balance
        UPDATE "#tblReceivablesSUM"
        SET fbalance = COALESCE(fopbal, 0) + COALESCE(fcu_drcr, 0);

        IF p_blnprint0bal = false THEN
            DELETE FROM "#tblReceivablesSUM" WHERE fbalance = 0;
        END IF;

        IF p_rdgaccount = 0 THEN
            DELETE FROM "#tblReceivablesSUM" t
             WHERE NOT EXISTS (
                   SELECT 1
                     FROM dbo.tblaccountcs c
                     LEFT JOIN dbo.tblaccount g ON g.fcoid = c.fcoid AND g.faccountid = c.fgaccountid
                    WHERE c.fcoid = t.fcoid
                      AND c.fcsaccountid = t.fcsaccountid
                      AND c.fgaccountid = p_straccountid
                      AND (COALESCE(p_strgroupid, '') = '' OR g.faccountgroupid = p_strgroupid));
        END IF;

        IF p_chkorderbyacname = false THEN
            OPEN p_result FOR
            SELECT a.*, b.fcsaccountname, b.fgaccountid, ga.faccountname AS fgaccountname,
                   ga.faccountgroupid AS fgroupid, gg.faccountname AS fgroupname
            FROM "#tblReceivablesSUM" a
            LEFT JOIN dbo.tblaccountcs b
                   ON a.fcoid = b.fcoid AND a.fcsaccountid = b.fcsaccountid
            LEFT JOIN dbo.tblaccount ga ON ga.fcoid = b.fcoid AND ga.faccountid = b.fgaccountid
            LEFT JOIN dbo.tblaccount gg ON gg.fcoid = ga.fcoid AND gg.faccountid = ga.faccountgroupid
            ORDER BY a.fcsaccountid;
        ELSE
            OPEN p_result FOR
            SELECT a.*, b.fcsaccountname, b.fgaccountid, ga.faccountname AS fgaccountname,
                   ga.faccountgroupid AS fgroupid, gg.faccountname AS fgroupname
            FROM "#tblReceivablesSUM" a
            LEFT JOIN dbo.tblaccountcs b
                   ON a.fcoid = b.fcoid AND a.fcsaccountid = b.fcsaccountid
            LEFT JOIN dbo.tblaccount ga ON ga.fcoid = b.fcoid AND ga.faccountid = b.fgaccountid
            LEFT JOIN dbo.tblaccount gg ON gg.fcoid = ga.fcoid AND gg.faccountid = ga.faccountgroupid
            ORDER BY b.fcsaccountname;
        END IF;

    END IF;
END;
$BODY$;
ALTER PROCEDURE dbo.sp_rptreceivables(character varying, smallint, character varying, smallint, character varying, character varying, character varying, smallint, boolean, boolean, smallint, character varying, character varying, refcursor)
    OWNER TO postgres;


CREATE OR REPLACE PROCEDURE dbo.sp_rptsoa(
	IN p_pstrcoid character varying,
	IN p_rdgcs smallint,
	IN p_rdgbranch smallint,
	IN p_strbrid character varying,
	IN p_rdgcsaccount smallint,
	IN p_strcsaccountid character varying,
	IN p_strfromcsaccountid character varying,
	IN p_strtocsaccountid character varying,
	IN p_rdgdivision smallint,
	IN p_strdivid character varying,
	IN p_strfromdate character varying,
	IN p_strtodate character varying,
	IN p_cboageing boolean,
	IN p_strageingmode character varying,
	IN p_cbopoststatus smallint,
	IN p_rdgsoatype smallint,
	IN p_blnprint0bal boolean,
	IN p_pstruserid character varying,
	INOUT p_result_cursor refcursor DEFAULT 'rptsoa_cursor'::refcursor)
LANGUAGE 'plpgsql'
    SET search_path=dbo, public
AS $BODY$
DECLARE
    -- Not in the new signature, so fixed at the SQL Server defaults
    v_strmode  text := 'G';   -- 'GA' returns the account list only
    v_rdgdi    int  := 2;     -- 0 = D, 1 = I, 2 = all

    v_fromdate date := to_date(p_strfromdate, 'DD/MM/YYYY');
    v_todate   date := to_date(p_strtodate,   'DD/MM/YYYY');
    v_post     boolean := CASE p_cbopoststatus WHEN 0 THEN false WHEN 1 THEN true END;
    v_di       text;
    v_div      text;
    v_days     boolean := coalesce(lower(p_strageingmode) = 'days', false);
    v_module   text := CASE WHEN p_rdgcs = 1 THEN 'A/P' ELSE 'A/R' END;  -- supplier / customer
    v_row      record;
    v_from     date;
    v_to       date;
BEGIN
    v_di  := CASE v_rdgdi WHEN 0 THEN 'D' WHEN 1 THEN 'I' END;
    v_div := CASE WHEN p_rdgdivision = 0 THEN p_strdivid END;

    DROP TABLE IF EXISTS pg_temp."#tblStAcMT", pg_temp."#tblStAcM", pg_temp."#tblMatch",
                         pg_temp."#tblStAc", pg_temp."#tblAgeing", pg_temp."#tblBucket";

    CREATE TEMP TABLE "#tblStAcMT" (
        fcoid varchar(3), fyear varchar(4), fbrid varchar(3), fdoctype varchar(5), fdocno varchar(15),fdoctypeno varchar(20),
        fpyear varchar(4), fpbrid varchar(3), fpdoctype varchar(5), fpdocno varchar(15),
        fdivid varchar(20), fdi varchar(1), frefno varchar(20),
        fslno smallint DEFAULT 0, fslnosub smallint DEFAULT 0,
        fdate timestamp, fapplydate timestamp,
        fcsaccountid varchar(12), fdescription varchar(250),
        fdebit numeric(18,2) DEFAULT 0, fcredit numeric(18,2) DEFAULT 0,
        fstatus varchar(1), fmatchapplydate timestamp,
        fpost boolean DEFAULT false, fintpost int DEFAULT 0, ftranstype varchar(5),
        fcuserid varchar(20), fmuserid varchar(20)
    ) ON COMMIT DROP;

    CREATE TEMP TABLE "#tblStAcM" (LIKE pg_temp."#tblStAcMT" INCLUDING DEFAULTS) ON COMMIT DROP;

    CREATE TEMP TABLE "#tblStAc" (
        fcoid varchar(3), fbrid varchar(3), fdoctype varchar(5), fdocno varchar(15),fdoctypeno varchar(20),
        fslno smallint DEFAULT 0, fslnosub smallint DEFAULT 0,
        fdate timestamp, fapplydate timestamp,
        fcsaccountid varchar(12), fdivid varchar(20), fdi varchar(1),
        fdescription varchar(250), frefno varchar(20),
        fdebit numeric(18,2) DEFAULT 0, fcredit numeric(18,2) DEFAULT 0, fdrcr numeric(18,2) DEFAULT 0,
        faccountbrid varchar(3), fcuserid varchar(20), fmuserid varchar(20), fuserid varchar(20)
    ) ON COMMIT DROP;

    -- Documents from tblarap
    INSERT INTO pg_temp."#tblStAcMT"
        (fcoid, fyear, fbrid, fdoctype, fdocno,fdoctypeno, fslno, fslnosub, fdate, fapplydate,
         fcsaccountid, fdivid, fdi, fdescription, fdebit, fcredit, fstatus,
         fmatchapplydate, fpost, fintpost, fpdoctype, fpdocno, fpyear, fpbrid, ftranstype,
         frefno, fcuserid, fmuserid)
    SELECT s.fcoid, s.fyear, s.fbrid, s.fdoctype, s.fdocno,s.fdoctypeno, s.fslno, s.fslnosub, 
           s.fdate, s.fapplydate, s.fcsaccountid, s.fdivid, s.fdi, s.fdescription,
           coalesce(s.fdebit, 0), coalesce(s.fcredit, 0), s.fstatus, s.fmatchapplydate,
           s.fpost::int = 1, coalesce(s.fpost::int, 0),
           s.fpdoctype, s.fpdocno, s.fpyear, s.fpbrid, 'ARAP', s.frefno, s.fcuserid, s.fmuserid
    FROM dbo.tblarap s
    WHERE s.fcoid = p_pstrcoid
      AND (v_post IS NULL OR s.fpost::int = v_post::int)
      AND (p_rdgcsaccount IS DISTINCT FROM 0 OR s.fcsaccountid = p_strcsaccountid)
      AND (p_rdgcsaccount IS DISTINCT FROM 1
           OR s.fcsaccountid BETWEEN p_strfromcsaccountid AND p_strtocsaccountid)
      AND (p_rdgdivision IS DISTINCT FROM 0 OR s.fdivid = v_div)
      AND (v_di IS NULL OR s.fdi = v_di)
      AND (p_rdgcs IS DISTINCT FROM 0 OR dbo.isar(s.fcoid, s.fcsaccountid)::int = 1)
      AND (p_rdgcs IS DISTINCT FROM 1 OR dbo.isap(s.fcoid, s.fcsaccountid)::int = 1)
      AND s.fdate::date <= v_todate;

    -- Matched records
    CREATE TEMP TABLE "#tblMatch" ON COMMIT DROP AS
    SELECT a.fcoid, a.fyear, a.fbrid, a.fdoctype, a.fdocno, a.fdoctypeno,a.fslno, b.fslnosub,
           a.fdate, a.fcsaccountid,
           coalesce(a.fdebit, 0) AS fdebit, coalesce(a.fcredit, 0) AS fcredit,
           a.fpdoctype, a.fpdocno, a.fpyear, a.fpbrid,  a.fmatchdate
    FROM dbo.tblmatchrecords a
    JOIN pg_temp."#tblStAcMT" b
      ON a.fcoid = b.fcoid AND a.fpbrid = b.fbrid AND a.fpdoctype = b.fdoctype
     AND a.fpdocno = b.fdocno AND a.fslno = b.fslno AND a.fcsaccountid = b.fcsaccountid;

    -- Remove ARAP entries whose match effective date is after the to-date
    DELETE FROM pg_temp."#tblStAcMT" t
    USING pg_temp."#tblMatch" m
    WHERE m.fmatchdate::date > v_todate
      AND coalesce(t.fcoid, '')        = coalesce(m.fcoid, '')
      AND coalesce(t.fbrid, '')        = coalesce(m.fbrid, '')
      AND coalesce(t.fdoctype, '')     = coalesce(m.fdoctype, '')
      AND coalesce(t.fdocno, '')       = coalesce(m.fdocno, '')
      AND coalesce(t.fcsaccountid, '') = coalesce(m.fcsaccountid, '')
      AND coalesce(t.fslno, 0)         = coalesce(m.fslno, 0);

    DELETE FROM pg_temp."#tblMatch" m WHERE m.fmatchdate::date > v_todate;

    -- Child documents (INV, RCN etc.)
    INSERT INTO pg_temp."#tblStAcMT"
        (fcoid, fyear, fbrid, fdoctype, fdocno,fdoctypeno, fslno, fslnosub, fdate, fcsaccountid,
         fdebit, fcredit, fmatchapplydate, ftranstype)
    SELECT m.fcoid, m.fpyear, m.fpbrid, m.fpdoctype, m.fpdocno, m.fdoctypeno, m.fslno, m.fslnosub, 
           m.fdate, m.fcsaccountid, m.fdebit, m.fcredit, m.fmatchdate, 'MTCH1'
    FROM pg_temp."#tblMatch" m WHERE m.fmatchdate::date <= v_todate;

    -- Main documents (BR, CR etc.), debit and credit swapped
    INSERT INTO pg_temp."#tblStAcMT"
        (fcoid, fyear, fbrid, fdoctype, fdocno,fdoctypeno, fslno, fslnosub, fdate, fcsaccountid,
         fdebit, fcredit, fmatchapplydate, ftranstype)
    SELECT m.fcoid, m.fyear, m.fbrid, m.fdoctype, m.fdocno,m.fdoctypeno, m.fslno, m.fslnosub, 
           m.fdate, m.fcsaccountid, m.fcredit, m.fdebit, m.fmatchdate, 'MTCH2'
    FROM pg_temp."#tblMatch" m WHERE m.fmatchdate::date <= v_todate;

    -- Document-wise grouping.
    -- fapplydate, fdivid, fdi etc. are carried forward here: the SQL Server source
    -- left them NULL, which makes every later date filter return no rows.
    INSERT INTO pg_temp."#tblStAcM"
        (fcoid, fyear, fbrid, fdoctype, fdocno,fdoctypeno, fslno, fslnosub, fdate, fcsaccountid,
         fdescription, fdebit, fcredit, fstatus, fmatchapplydate, fpost,
         fapplydate, fdivid, fdi, frefno, fcuserid, fmuserid)
    SELECT fcoid, fyear, fbrid, fdoctype, fdocno,fdoctypeno, max(fslno), max(fslnosub),
           coalesce(max(fdate) FILTER (WHERE ftranstype = 'ARAP'), max(fdate)),  -- own date, not the receipt date
           fcsaccountid, max(fdescription), sum(fdebit), sum(fcredit), max(fstatus),
           max(fmatchapplydate), bool_or(fpost),
           max(fapplydate), max(fdivid), max(fdi), max(frefno),
           max(fcuserid), max(fmuserid)
    FROM pg_temp."#tblStAcMT"
    GROUP BY fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fcsaccountid;

    UPDATE pg_temp."#tblStAcM" SET fdebit  = -1 * fcredit, fcredit = 0 WHERE fcredit < 0;
    UPDATE pg_temp."#tblStAcM" SET fcredit = -1 * fdebit,  fdebit  = 0 WHERE fdebit < 0;

    IF p_rdgsoatype = 0 THEN   -- not paid: drop fully paid documents
        DELETE FROM pg_temp."#tblStAcM" WHERE fdebit - fcredit = 0;
    END IF;

    -- Opening balance (company/account/customer filters already applied above)
    INSERT INTO pg_temp."#tblStAc" (fcoid, fdoctype,fdoctypeno, fcsaccountid, fdivid, fdescription, fdrcr)
    SELECT fcoid, 'OP','OP', fcsaccountid, p_strdivid, 'Opening Balance',
           sum(coalesce(fdebit, 0) - coalesce(fcredit, 0))
    FROM pg_temp."#tblStAcM"
    WHERE (v_post IS NULL OR fpost = v_post)
      AND (v_di IS NULL OR fdi = v_di)
      AND fdate::date < v_fromdate
    GROUP BY fcoid, fcsaccountid;

    -- Current period documents
    INSERT INTO pg_temp."#tblStAc"
        (fcoid, fbrid, fcsaccountid, fdivid, fdoctype, fdate, fapplydate, fdocno,fdoctypeno,
         fslno, fslnosub, fdescription, frefno, fdrcr, fcuserid, fmuserid)
    SELECT fcoid, fbrid, fcsaccountid, fdivid, fdoctype, fdate, fapplydate, fdocno,fdoctypeno,
           fslno, fslnosub, fdescription, frefno,
           coalesce(fdebit, 0) - coalesce(fcredit, 0), fcuserid, fmuserid
    FROM pg_temp."#tblStAcM"
    WHERE (v_post IS NULL OR fpost = v_post)
      AND (p_rdgdivision IS DISTINCT FROM 0 OR fdivid = v_div)
      AND (v_di IS NULL OR fdi = v_di)
      AND fdate::date BETWEEN v_fromdate AND v_todate;

    UPDATE pg_temp."#tblStAc"
       SET fdebit  = CASE WHEN fdrcr >= 0 THEN abs(fdrcr) ELSE 0 END,
           fcredit = CASE WHEN fdrcr <  0 THEN abs(fdrcr) ELSE 0 END;

    DELETE FROM pg_temp."#tblStAc" WHERE fdrcr = 0;

    -- Ageing
    CREATE TEMP TABLE "#tblAgeing" (
        fcoid varchar(3), fcsaccountid varchar(12), fbal numeric(18,2),
        fbaldr1 numeric(18,2), fbaldr2 numeric(18,2), fbaldr3 numeric(18,2),
        fbaldr4 numeric(18,2), fbaldr5 numeric(18,2), fbaldr6 numeric(18,2)
    ) ON COMMIT DROP;

    IF p_cboageing THEN
        CREATE TEMP TABLE "#tblBucket" (bno int, dfrom date, dto date) ON COMMIT DROP;

        -- One bucket per row of tblageingperiod. The row with fto = 0 is the open-ended
        -- "Over ..." bucket, whichever line it is on, and keeps its own column number.
        FOR v_row IN
            SELECT p.frptcolumnid, p.ffrom, p.fto
            FROM tblageingperiod p
            WHERE p.fcoid = p_pstrcoid AND p.fmoduleid = v_module
              AND lower(p.fageingtype) = lower(p_strageingmode)
            ORDER BY p.frptcolumnid
        LOOP
            v_to := CASE WHEN v_from IS NULL THEN v_todate ELSE v_from - 1 END;

            IF coalesce(v_row.fto, 0) = 0 THEN
                INSERT INTO pg_temp."#tblBucket" VALUES (v_row.frptcolumnid, '-infinity', v_to);
                EXIT;
            END IF;

            IF v_days THEN
                v_from := v_todate - v_row.fto::int + 1;
            ELSE
                v_from := date_trunc('month', v_to + make_interval(months => 1 - (v_row.fto - v_row.ffrom)::int))::date;
            END IF;
            INSERT INTO pg_temp."#tblBucket" VALUES (v_row.frptcolumnid, v_from, v_to);
        END LOOP;

        WITH bal AS (   -- balance and amount to set off, per account
            SELECT fcoid, fcsaccountid, sum(fdebit - fcredit) AS fbal,
                   abs(CASE WHEN sum(fdebit - fcredit) >= 0
                            THEN sum(fcredit) ELSE sum(fdebit) END) AS totcr
            FROM pg_temp."#tblStAcM"
            WHERE (v_post IS NULL OR fpost = v_post)
              AND (p_rdgdivision IS DISTINCT FROM 0 OR fdivid = v_div)
              AND (v_di IS NULL OR fdi = v_di)
              AND fdate::date <= v_todate
            GROUP BY fcoid, fcsaccountid
        ),
        amt AS (        -- Dr accounts age their debits, Cr accounts their credits
            SELECT bal.fcoid, bal.fcsaccountid, b.bno,
                   abs(sum(CASE WHEN bal.fbal >= 0 THEN s.fdebit ELSE s.fcredit END)) AS amt
            FROM bal
            JOIN pg_temp."#tblStAcM" s USING (fcoid, fcsaccountid)
            JOIN pg_temp."#tblBucket" b ON s.fdate::date BETWEEN b.dfrom AND b.dto
            WHERE (v_post IS NULL OR s.fpost = v_post)
              AND (p_rdgdivision IS DISTINCT FROM 0 OR s.fdivid = v_div)
              AND (v_di IS NULL OR s.fdi = v_di)
            GROUP BY bal.fcoid, bal.fcsaccountid, b.bno
        ),
        pv AS (
            SELECT bal.fcoid, bal.fcsaccountid, bal.fbal, bal.totcr,
                   coalesce(sum(amt.amt) FILTER (WHERE amt.bno = 1), 0) AS d1,
                   coalesce(sum(amt.amt) FILTER (WHERE amt.bno = 2), 0) AS d2,
                   coalesce(sum(amt.amt) FILTER (WHERE amt.bno = 3), 0) AS d3,
                   coalesce(sum(amt.amt) FILTER (WHERE amt.bno = 4), 0) AS d4,
                   coalesce(sum(amt.amt) FILTER (WHERE amt.bno = 5), 0) AS d5,
                   coalesce(sum(amt.amt) FILTER (WHERE amt.bno = 6), 0) AS d6
            FROM bal
            LEFT JOIN amt USING (fcoid, fcsaccountid)
            GROUP BY bal.fcoid, bal.fcsaccountid, bal.fbal, bal.totcr
        )
        -- Set off against the oldest bucket first (replaces the cursor)
        INSERT INTO pg_temp."#tblAgeing"
        SELECT fcoid, fcsaccountid, fbal,
               sg * greatest(d1 - greatest(totcr - (d6 + d5 + d4 + d3 + d2), 0), 0),
               sg * greatest(d2 - greatest(totcr - (d6 + d5 + d4 + d3), 0), 0),
               sg * greatest(d3 - greatest(totcr - (d6 + d5 + d4), 0), 0),
               sg * greatest(d4 - greatest(totcr - (d6 + d5), 0), 0),
               sg * greatest(d5 - greatest(totcr - d6, 0), 0),
               sg * greatest(d6 - totcr, 0)
        FROM (SELECT pv.*, CASE WHEN pv.fbal >= 0 THEN 1 ELSE -1 END AS sg FROM pv) x;
    END IF;

    -- Remove zero balance accounts
    IF NOT p_blnprint0bal THEN
        DELETE FROM pg_temp."#tblStAc"
        WHERE (fcoid, fcsaccountid) IN (
            SELECT fcoid, fcsaccountid FROM pg_temp."#tblStAc"
            GROUP BY fcoid, fcsaccountid HAVING sum(fdebit - fcredit) = 0);
    END IF;

    UPDATE pg_temp."#tblStAc" SET fbrid = '01' WHERE isnullorempty(fbrid)::int = 1;
    UPDATE pg_temp."#tblStAc" SET faccountbrid = getbridfromaccount(fcoid, fcsaccountid);

    IF v_strmode = 'GA' THEN
        OPEN p_result_cursor FOR
        SELECT a.fcoid, a.fcsaccountid, replace(b.fcsaccountname, '/', '') AS faccountname, b.fshortname
        FROM (SELECT DISTINCT fcoid, fcsaccountid FROM pg_temp."#tblStAc"
              WHERE isnullorempty(fcsaccountid)::int <> 1) a
        LEFT JOIN tblaccountcs b ON a.fcoid = b.fcoid AND a.fcsaccountid = b.fcsaccountid
        ORDER BY a.fcsaccountid;
    ELSE
        OPEN p_result_cursor FOR
        SELECT a.fcoid, a.fbrid, a.fdoctype, a.fdocno, a.fdoctypeno, a.fslno, a.fslnosub,
               a.fdate, a.fapplydate, 
               to_char(a.fdate, 'DD-Mon-YY') AS fedate,
               a.fcsaccountid, a.fdivid, a.fdivid || ' - ' || d.fdivname AS fdivname,
               a.fdescription, a.fdebit, a.fcredit, a.fdrcr,
               b.fbal, b.fbaldr1, b.fbaldr2, b.fbaldr3, b.fbaldr4, b.fbaldr5, b.fbaldr6,
               c.fcsaccountname as faccountname,  c.fcreditdays, c.fcreditlimit,
               c.fphone, c.femail, a.frefno,   e.fconame,
        e.fconame_ar,
        f.fbraddress1 AS fcombinedaddress1,
        f.fbraddress2 AS fcombinedaddress2,
        f.fbraddress3 AS fcombinedaddress3,
        f.fbraddress4 AS fcombinedaddress4,
        f.fbraddress1_ar AS fcombinedaddress1_ar,
        f.fbraddress2_ar AS fcombinedaddress2_ar,
        f.fbraddress3_ar AS fcombinedaddress3_ar,
        f.fbraddress4_ar AS fcombinedaddress4_ar, a.fuserid
        FROM pg_temp."#tblStAc" a
        LEFT JOIN pg_temp."#tblAgeing" b ON a.fcoid = b.fcoid AND a.fcsaccountid = b.fcsaccountid
        LEFT JOIN tblaccountcs c      ON a.fcoid = c.fcoid AND a.fcsaccountid = c.fcsaccountid
        LEFT JOIN tblcustdivision d   ON a.fcoid = d.fcoid AND a.fcsaccountid = d.fcustomerid
                                     AND a.fdivid = d.fdivid
        LEFT JOIN tblcompany e        ON a.fcoid = e.fcoid
        LEFT JOIN tblbranch f         ON a.fcoid = f.fcoid AND a.faccountbrid = f.fbrid
        WHERE p_rdgbranch IS DISTINCT FROM 0 OR c.fbrid = p_strbrid
        -- SQL Server sorts NULLs first
        ORDER BY a.fcsaccountid, a.fdate NULLS FIRST,
                 a.fslno NULLS FIRST, a.fslnosub NULLS FIRST;
    END IF;
END;
$BODY$;
ALTER PROCEDURE dbo.sp_rptsoa(character varying, smallint, smallint, character varying, smallint, character varying, character varying, character varying, smallint, character varying, character varying, character varying, boolean, character varying, smallint, smallint, boolean, character varying, refcursor)
    OWNER TO postgres;


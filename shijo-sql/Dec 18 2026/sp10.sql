DROP PROCEDURE IF EXISTS dbo.sp_rptageingdr(character varying, smallint, character varying, smallint, character varying, character varying, character varying, smallint, boolean, smallint, character varying, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptageingdr(
	IN p_gstrcoid character varying,
	IN p_rdgbranch smallint DEFAULT 1,
	IN p_strbrid character varying DEFAULT NULL::character varying,
	IN p_rdgaccount smallint DEFAULT 1,
	IN p_strgaccountid character varying DEFAULT NULL::character varying,
	IN p_strasondate character varying DEFAULT NULL::character varying,
	IN p_strageingmode character varying DEFAULT 'Days'::character varying,
	IN p_cbopoststatus smallint DEFAULT 2,
	IN p_blnprint0bal boolean DEFAULT true,
	IN p_rdgdrorcr smallint DEFAULT 2,
	IN p_gstruserid character varying DEFAULT NULL::character varying,
	INOUT p_cursor refcursor DEFAULT NULL::refcursor)
LANGUAGE 'plpgsql'
    SET search_path=dbo, public
AS $BODY$
#variable_conflict use_column
DECLARE
    v_sql                   TEXT;
    v_balfilter             TEXT;
    v_agfilter              TEXT;
    v_cumonthfilter         TEXT;
    v_agdrfilter            TEXT;
    v_agcrfilter            TEXT;

    v_asondate              DATE;
    v_cuyear                INT;
    v_cumonth               INT;

    v_moduleid              VARCHAR(4) := 'FIN';
    v_period                INT;
    v_from                  DATE;
    v_to                    DATE;
    v_col                   INT;
    v_colname               TEXT;
    v_namecol               TEXT;

    r                       RECORD;
    d                       NUMERIC[];
    v_totcr                 NUMERIC;
    i                       INT;
BEGIN
    v_asondate := to_date(p_strasondate, 'DD/MM/YYYY');
    v_cuyear   := EXTRACT(YEAR  FROM v_asondate);
    v_cumonth  := EXTRACT(MONTH FROM v_asondate);

    -- tblaccountcs has no "faccountname": find the real name column
    SELECT c.column_name INTO v_namecol
    FROM information_schema.columns c
    WHERE c.table_schema = 'dbo' AND c.table_name = 'tblaccountcs'
      AND c.column_name ILIKE '%name%'
    ORDER BY (c.column_name = 'faccountname') DESC, c.ordinal_position
    LIMIT 1;
    v_namecol := COALESCE(v_namecol, 'fcsaccountid');

    ---------------------------------------------------------------------
    -- Temp tables
    ---------------------------------------------------------------------
    DROP TABLE IF EXISTS tmp_arapmt, tmp_arapm, tmp_match, tmp_ageingdrm, tmp_ageingcrm, tmp_ageingt, tmp_ageing;

    CREATE TEMP TABLE tmp_arapmt (
        fcoid VARCHAR(3), fyear VARCHAR(10), fbrid VARCHAR(3), fdoctype VARCHAR(5), fdocno VARCHAR(15),
        fslno SMALLINT DEFAULT 0, fslnosub SMALLINT DEFAULT 0, fintdocno INT DEFAULT 0,
        fdate TIMESTAMP, fapplydate TIMESTAMP,
        fpyear SMALLINT DEFAULT 0, fpbrid VARCHAR(3), fpdoctype VARCHAR(5), fpdocno VARCHAR(15),
        fgaccountid VARCHAR(12), fcsaccountid VARCHAR(12), fdescription VARCHAR(250),
        fdebit NUMERIC(18,2) DEFAULT 0, fcredit NUMERIC(18,2) DEFAULT 0, fdrcr NUMERIC(18,2) DEFAULT 0,
        fstatus VARCHAR(1), fmatchapplydate TIMESTAMP,
        fpost BOOLEAN DEFAULT FALSE, ftranstype VARCHAR(5)
    ) ON COMMIT DROP;

    CREATE TEMP TABLE tmp_match (
        fcoid VARCHAR(3), fyear VARCHAR(10), fbrid VARCHAR(3), fdoctype VARCHAR(5), fdocno VARCHAR(15),
        fslno SMALLINT DEFAULT 0, fslnosub SMALLINT DEFAULT 0, fintdocno BIGINT DEFAULT 0,
        fdate TIMESTAMP, fgaccountid VARCHAR(12), fcsaccountid VARCHAR(12), fdescription VARCHAR(250),
        fdocamt NUMERIC(18,2) DEFAULT 0, fdebit NUMERIC(18,2) DEFAULT 0, fcredit NUMERIC(18,2) DEFAULT 0,
        fdrcr NUMERIC(18,2) DEFAULT 0,
        fmdoctype VARCHAR(5), fmdocno VARCHAR(15), fmyear VARCHAR(10), fmbrid VARCHAR(3), fmslno SMALLINT,
        fefdate TIMESTAMP, fpc VARCHAR(1), fpost BOOLEAN DEFAULT FALSE
    ) ON COMMIT DROP;

    CREATE TEMP TABLE tmp_arapm (LIKE tmp_arapmt INCLUDING DEFAULTS) ON COMMIT DROP;

    CREATE TEMP TABLE tmp_ageingdrm (fcoid VARCHAR(3), fgaccountid VARCHAR(12), fcsaccountid VARCHAR(12)) ON COMMIT DROP;
    CREATE TEMP TABLE tmp_ageingcrm (fcoid VARCHAR(3), fgaccountid VARCHAR(12), fcsaccountid VARCHAR(12)) ON COMMIT DROP;

    CREATE TEMP TABLE tmp_ageingt (
        fcoid VARCHAR(3), fgaccountid VARCHAR(12), fcsaccountid VARCHAR(12),
        fbal NUMERIC(18,2) DEFAULT 0,
        fdr1 NUMERIC(18,2) DEFAULT 0, fdr2 NUMERIC(18,2) DEFAULT 0, fdr3 NUMERIC(18,2) DEFAULT 0,
        fdr4 NUMERIC(18,2) DEFAULT 0, fdr5 NUMERIC(18,2) DEFAULT 0, fdr6 NUMERIC(18,2) DEFAULT 0,
        fdr7 NUMERIC(18,2) DEFAULT 0,
        ftotcr NUMERIC(18,2) DEFAULT 0, fcumonthcollection NUMERIC(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    CREATE TEMP TABLE tmp_ageing (
        fcoid VARCHAR(12), fgaccountid VARCHAR(12), fcsaccountid VARCHAR(12),
        fbal NUMERIC(18,2) DEFAULT 0,
        fdr1 NUMERIC(18,2) DEFAULT 0, fdr2 NUMERIC(18,2) DEFAULT 0, fdr3 NUMERIC(18,2) DEFAULT 0,
        fdr4 NUMERIC(18,2) DEFAULT 0, fdr5 NUMERIC(18,2) DEFAULT 0, fdr6 NUMERIC(18,2) DEFAULT 0,
        fdr7 NUMERIC(18,2) DEFAULT 0,
        ftotcr NUMERIC(18,2) DEFAULT 0, fcumonthcollection NUMERIC(18,2) DEFAULT 0,
        fbaldr1 NUMERIC(18,2) DEFAULT 0, fbaldr2 NUMERIC(18,2) DEFAULT 0, fbaldr3 NUMERIC(18,2) DEFAULT 0,
        fbaldr4 NUMERIC(18,2) DEFAULT 0, fbaldr5 NUMERIC(18,2) DEFAULT 0, fbaldr6 NUMERIC(18,2) DEFAULT 0,
        fbaldr7 NUMERIC(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    ---------------------------------------------------------------------
    -- Filters
    ---------------------------------------------------------------------
    v_balfilter     := format('fcoid = %L', p_gstrcoid);
    v_agfilter      := format('fcoid = %L', p_gstrcoid);
    v_cumonthfilter := format('fcoid = %L', p_gstrcoid);

    IF p_rdgaccount = 0 THEN
        v_balfilter     := v_balfilter     || format(' AND fgaccountid = %L', p_strgaccountid);
        v_agfilter      := v_agfilter      || format(' AND fgaccountid = %L', p_strgaccountid);
        v_cumonthfilter := v_cumonthfilter || format(' AND fgaccountid = %L', p_strgaccountid);
    END IF;

    IF p_cbopoststatus = 0 THEN
        v_balfilter     := v_balfilter     || ' AND fpost = FALSE';
        v_agfilter      := v_agfilter      || ' AND fpost = FALSE';
        v_cumonthfilter := v_cumonthfilter || ' AND fpost = FALSE';
    ELSIF p_cbopoststatus = 1 THEN
        v_balfilter     := v_balfilter     || ' AND fpost = TRUE';
        v_agfilter      := v_agfilter      || ' AND fpost = TRUE';
        v_cumonthfilter := v_cumonthfilter || ' AND fpost = TRUE';
    END IF;

    v_balfilter     := v_balfilter     || format(' AND (isar(%L, fcsaccountid)::text IN (''1'',''true'') OR iscash(%L, fcsaccountid)::text IN (''1'',''true''))', p_gstrcoid, p_gstrcoid);
    v_agfilter      := v_agfilter      || format(' AND (isar(%L, fcsaccountid)::text IN (''1'',''true'') OR iscash(%L, fcsaccountid)::text IN (''1'',''true''))', p_gstrcoid, p_gstrcoid);
    v_cumonthfilter := v_cumonthfilter || format(' AND (isar(%L, fcsaccountid)::text IN (''1'',''true'') OR iscash(%L, fcsaccountid)::text IN (''1'',''true''))', p_gstrcoid, p_gstrcoid);

    v_balfilter     := v_balfilter     || format(' AND fdate::date <= %L::date', v_asondate);
    v_cumonthfilter := v_cumonthfilter || format(' AND EXTRACT(YEAR FROM fapplydate) = %s AND EXTRACT(MONTH FROM fdate) = %s', v_cuyear, v_cumonth);
    v_cumonthfilter := v_cumonthfilter || format(' AND fdate::date <= %L::date', v_asondate);

    v_agdrfilter := v_agfilter || ' AND fcsaccountid IN (SELECT fcsaccountid FROM tmp_ageingdrm)'
                               || ' AND fdoctype NOT IN (''CR'',''BR'',''CP'',''BP'',''JV'',''DN'',''CN'')';
    v_agcrfilter := v_agfilter || ' AND fcsaccountid IN (SELECT fcsaccountid FROM tmp_ageingcrm)'
                               || ' AND fdoctype IN (''CR'',''BR'',''CP'',''BP'',''JV'',''DN'',''CN'')';

    ---------------------------------------------------------------------
    -- Load AR/AP transactions  (tblarap has no fintdocno -> 0)
    ---------------------------------------------------------------------
    v_sql := 'INSERT INTO tmp_arapmt(fcoid,fyear,fbrid,fdoctype,fdocno,fslno,fslnosub,fintdocno,fdate,fapplydate,
                    fgaccountid,fcsaccountid,fdescription,fdebit,fcredit,fstatus,fmatchapplydate,
                    fpdoctype,fpdocno,fpyear,fpbrid,fpost,ftranstype)
              SELECT fcoid,fyear,fbrid,fdoctype,fdocno,fslno,fslnosub,0,fdate,fapplydate,
                    fgaccountid,fcsaccountid,fdescription,COALESCE(fdebit,0),COALESCE(fcredit,0),fstatus,fmatchapplydate,
                    fpdoctype,fpdocno,fpyear,fpbrid,fpost,''ARAP''
              FROM tblarap
              WHERE ' || v_balfilter;
    EXECUTE v_sql;

    ---------------------------------------------------------------------
    -- Matched documents from tblmatchrecords
    -- ASSUMED MAPPING (verify): a = main/receipt side (fdoctype/fdocno),
    -- fp* = the matched invoice side, joined to the invoice row in tmp_arapmt.
    -- fefdate -> a.fdate, fpost/fgaccountid -> from the joined arap row,
    -- fmslno/fslnosub -> 0.
    ---------------------------------------------------------------------
    INSERT INTO tmp_match(fcoid,fyear,fbrid,fdoctype,fdocno,fslno,fslnosub,fintdocno,fdate,fgaccountid,fcsaccountid,
                          fdescription,fdebit,fcredit,fmdoctype,fmdocno,fmyear,fmbrid,fmslno,fefdate,fpc,fpost)
    SELECT DISTINCT
           a.fcoid,a.fyear,a.fbrid,a.fdoctype,a.fdocno,a.fslno,0,0,a.fdate,b.fgaccountid,a.fcsaccountid,
           b.fdescription,COALESCE(a.fdebit,0),COALESCE(a.fcredit,0),
           a.fpdoctype,a.fpdocno,a.fpyear,a.fpbrid,0,
           a.fdate,'C',b.fpost
    FROM tblmatchrecords a
    INNER JOIN tmp_arapmt b ON  a.fcoid        = b.fcoid
                            AND a.fpbrid       = b.fbrid
                            AND a.fpdoctype    = b.fdoctype
                            AND a.fpdocno      = b.fdocno
                            AND a.fcsaccountid = b.fcsaccountid;

    DELETE FROM tmp_arapmt
    WHERE  COALESCE(fcoid,'') || COALESCE(fbrid,'') || COALESCE(fdoctype,'') || COALESCE(fdocno,'')
           || COALESCE(fcsaccountid,'') || COALESCE(fslno::text,'')
           IN (SELECT DISTINCT COALESCE(fcoid,'') || COALESCE(fbrid,'') || COALESCE(fdoctype,'') || COALESCE(fdocno,'')
                      || COALESCE(fcsaccountid,'') || COALESCE(fslno::text,'')
               FROM tmp_match
               WHERE fefdate::date > v_asondate);

    DELETE FROM tmp_match WHERE fefdate::date > v_asondate;

    -- Child documents (INV etc.)
    INSERT INTO tmp_arapmt(fcoid,fyear,fbrid,fdoctype,fdocno,fslno,fslnosub,fintdocno,fdate,fgaccountid,fcsaccountid,
                           fdebit,fcredit,fmatchapplydate,ftranstype,fpost)
    SELECT fcoid,fmyear,fmbrid,fmdoctype,fmdocno,fmslno,fslnosub,fintdocno,fdate,fgaccountid,fcsaccountid,
           fdebit,fcredit,fefdate,'MTCH1',fpost
    FROM tmp_match
    WHERE fefdate::date <= v_asondate;

    -- Main documents (BR, CR etc.) - debit/credit swapped
    INSERT INTO tmp_arapmt(fcoid,fyear,fbrid,fdoctype,fdocno,fslno,fslnosub,fintdocno,fdate,fgaccountid,fcsaccountid,
                           fdebit,fcredit,fmatchapplydate,ftranstype,fpost)
    SELECT fcoid,fyear,fbrid,fdoctype,fdocno,fslno,fslnosub,fintdocno,fdate,fgaccountid,fcsaccountid,
           fcredit,fdebit,fefdate,'MTCH2',fpost
    FROM tmp_match
    WHERE fefdate::date <= v_asondate;

    -- Group by document (fapplydate carried over, falling back to fdate)
    INSERT INTO tmp_arapm(fcoid,fyear,fbrid,fdoctype,fdocno,fslno,fslnosub,fintdocno,fdate,fapplydate,fgaccountid,fcsaccountid,
                          fdescription,fdebit,fcredit,fstatus,fmatchapplydate,fpost)
    SELECT fcoid,fyear,fbrid,fdoctype,fdocno,MAX(fslno),MAX(fslnosub),MAX(fintdocno),MAX(fdate),
           MAX(COALESCE(fapplydate,fdate)),fgaccountid,fcsaccountid,
           MAX(fdescription),SUM(fdebit),SUM(fcredit),MAX(fstatus),MAX(fmatchapplydate),fpost
    FROM tmp_arapmt
    GROUP BY fcoid,fyear,fbrid,fdoctype,fdocno,fgaccountid,fcsaccountid,fpost;

    UPDATE tmp_arapm SET fdebit  = -1*fcredit, fcredit = 0 WHERE fcredit < 0;
    UPDATE tmp_arapm SET fcredit = -1*fdebit,  fdebit  = 0 WHERE fdebit  < 0;

    DELETE FROM tmp_arapm WHERE (fdebit - fcredit) = 0;

    ---------------------------------------------------------------------
    -- Debit / Credit balance customers
    ---------------------------------------------------------------------
    v_sql := 'INSERT INTO tmp_ageingdrm(fcoid,fcsaccountid)
              SELECT fcoid,fcsaccountid FROM tmp_arapm
              WHERE ' || v_balfilter || '
              GROUP BY fcoid,fcsaccountid
              HAVING SUM(fdebit-fcredit) >= 0';
    EXECUTE v_sql;

    v_sql := 'INSERT INTO tmp_ageingcrm(fcoid,fcsaccountid)
              SELECT fcoid,fcsaccountid FROM tmp_arapm
              WHERE ' || v_balfilter || '
              GROUP BY fcoid,fcsaccountid
              HAVING SUM(fdebit-fcredit) < 0';
    EXECUTE v_sql;

    v_sql := 'INSERT INTO tmp_ageingt(fcoid,fcsaccountid,fbal)
              SELECT fcoid,fcsaccountid,SUM(COALESCE(fdebit,0)-COALESCE(fcredit,0))
              FROM tblarap
              WHERE ' || v_balfilter || ' AND fcsaccountid IN (SELECT fcsaccountid FROM tmp_ageingcrm)
              GROUP BY fcoid,fcsaccountid';
    EXECUTE v_sql;

    v_sql := 'INSERT INTO tmp_ageingt(fcoid,fcsaccountid,ftotcr)
              SELECT fcoid,fcsaccountid,SUM(COALESCE(fdebit,0)-COALESCE(fcredit,0))
              FROM tmp_arapm
              WHERE ' || v_balfilter || ' AND fcsaccountid IN (SELECT fcsaccountid FROM tmp_ageingcrm)
                AND fdoctype NOT IN (''CR'',''CP'',''BR'',''BP'',''JV'',''DN'',''CN'')
              GROUP BY fcoid,fcsaccountid';
    EXECUTE v_sql;

    v_sql := 'INSERT INTO tmp_ageingt(fcoid,fcsaccountid,fbal)
              SELECT fcoid,fcsaccountid,SUM(fdebit-fcredit)
              FROM tmp_arapm
              WHERE ' || v_balfilter || ' AND fcsaccountid IN (SELECT fcsaccountid FROM tmp_ageingdrm)
              GROUP BY fcoid,fcsaccountid';
    EXECUTE v_sql;

    v_sql := 'INSERT INTO tmp_ageingt(fcoid,fcsaccountid,ftotcr)
              SELECT fcoid,fcsaccountid,-1*SUM(fdebit-fcredit)
              FROM tmp_arapm
              WHERE ' || v_balfilter || ' AND fcsaccountid IN (SELECT fcsaccountid FROM tmp_ageingdrm)
                AND fdoctype IN (''CR'',''CP'',''BR'',''BP'',''JV'',''DN'',''CN'')
              GROUP BY fcoid,fcsaccountid';
    EXECUTE v_sql;

    v_sql := 'INSERT INTO tmp_ageingt(fcoid,fcsaccountid,fcumonthcollection)
              SELECT fcoid,fcsaccountid,-1*SUM(fdebit-fcredit)
              FROM tblarap
              WHERE ' || v_cumonthfilter || ' AND fdoctype IN (''CR'',''CP'',''BR'',''BP'',''JV'',''DN'',''CN'')
              GROUP BY fcoid,fcsaccountid';
    EXECUTE v_sql;

    ---------------------------------------------------------------------
    -- Ageing buckets 1..6 (bucket 7 = everything older)
    ---------------------------------------------------------------------
    FOR v_col IN 1..6 LOOP
        v_colname := 'fdr' || v_col;

        IF p_strageingmode = 'Days' THEN
            SELECT fto INTO v_period
            FROM tblageingperiod
            WHERE fcoid = p_gstrcoid AND fmoduleid = v_moduleid
              AND fageingtype = p_strageingmode AND frptcolumnid = v_col;

            IF v_col = 1 THEN
                v_to := v_asondate;
            ELSE
                v_to := v_from - 1;
            END IF;
            v_from := v_asondate - v_period;
        ELSE
            SELECT fto - ffrom INTO v_period
            FROM tblageingperiod
            WHERE fcoid = p_gstrcoid AND fmoduleid = v_moduleid
              AND fageingtype = p_strageingmode AND frptcolumnid = v_col;

            v_period := (v_period - 1) * -1;

            IF v_col = 1 THEN
                v_to   := v_asondate;
                v_from := date_trunc('month', v_asondate + make_interval(months => v_period))::date;
            ELSE
                v_to   := v_from - 1;
                v_from := date_trunc('month', v_to + make_interval(months => v_period))::date;
            END IF;
        END IF;

        v_sql := format('INSERT INTO tmp_ageingt(fcoid,fcsaccountid,%s)
                         SELECT fcoid,fcsaccountid,SUM(fdebit-fcredit)
                         FROM tmp_arapm
                         WHERE %s AND fapplydate::date BETWEEN %L::date AND %L::date
                         GROUP BY fcoid,fcsaccountid', v_colname, v_agdrfilter, v_from, v_to);
        EXECUTE v_sql;

        v_sql := format('INSERT INTO tmp_ageingt(fcoid,fcsaccountid,%s)
                         SELECT fcoid,fcsaccountid,-1*SUM(fdebit-fcredit)
                         FROM tmp_arapm
                         WHERE %s AND fapplydate::date BETWEEN %L::date AND %L::date
                         GROUP BY fcoid,fcsaccountid', v_colname, v_agcrfilter, v_from, v_to);
        EXECUTE v_sql;
    END LOOP;

    v_to := v_from - 1;

    v_sql := format('INSERT INTO tmp_ageingt(fcoid,fcsaccountid,fdr7)
                     SELECT fcoid,fcsaccountid,SUM(fdebit-fcredit)
                     FROM tmp_arapm
                     WHERE %s AND fapplydate::date <= %L::date
                     GROUP BY fcoid,fcsaccountid', v_agdrfilter, v_to);
    EXECUTE v_sql;

    v_sql := format('INSERT INTO tmp_ageingt(fcoid,fcsaccountid,fdr7)
                     SELECT fcoid,fcsaccountid,-1*SUM(fdebit-fcredit)
                     FROM tmp_arapm
                     WHERE %s AND fapplydate::date <= %L::date
                     GROUP BY fcoid,fcsaccountid', v_agcrfilter, v_to);
    EXECUTE v_sql;

    ---------------------------------------------------------------------
    -- Group and append
    ---------------------------------------------------------------------
    INSERT INTO tmp_ageing(fcoid,fcsaccountid,fbal,fdr1,fdr2,fdr3,fdr4,fdr5,fdr6,fdr7,ftotcr,fcumonthcollection)
    SELECT fcoid,fcsaccountid,SUM(fbal),SUM(fdr1),SUM(fdr2),SUM(fdr3),SUM(fdr4),SUM(fdr5),SUM(fdr6),SUM(fdr7),
           SUM(ftotcr),SUM(fcumonthcollection)
    FROM tmp_ageingt
    GROUP BY fcoid,fcsaccountid;

    IF NOT p_blnprint0bal THEN
        DELETE FROM tmp_ageing WHERE fbal = 0;
    END IF;

    IF p_rdgdrorcr = 0 THEN
        DELETE FROM tmp_ageing WHERE fbal < 0;
    ELSIF p_rdgdrorcr = 1 THEN
        DELETE FROM tmp_ageing WHERE fbal > 0;
    END IF;

    ---------------------------------------------------------------------
    -- Cut from the oldest Dr
    ---------------------------------------------------------------------
    FOR r IN
        SELECT a.fcsaccountid, a.fbal, a.fdr1, a.fdr2, a.fdr3, a.fdr4, a.fdr5, a.fdr6, a.fdr7, a.ftotcr
        FROM tmp_ageing a
        ORDER BY a.fcsaccountid
    LOOP
        d := ARRAY[r.fdr1, r.fdr2, r.fdr3, r.fdr4, r.fdr5, r.fdr6, r.fdr7];
        v_totcr := r.ftotcr;

        FOR i IN REVERSE 7..1 LOOP
            IF v_totcr > d[i] THEN
                v_totcr := v_totcr - d[i];
                d[i] := 0;
            ELSIF d[i] <> 0 THEN
                d[i] := d[i] - v_totcr;
                v_totcr := 0;
            END IF;
        END LOOP;

        IF v_totcr <> 0 THEN
            d[1] := -1 * v_totcr;
            v_totcr := 0;
        END IF;

        IF r.fbal >= 0 THEN
            UPDATE tmp_ageing
            SET fbaldr1 = d[1], fbaldr2 = d[2], fbaldr3 = d[3], fbaldr4 = d[4],
                fbaldr5 = d[5], fbaldr6 = d[6], fbaldr7 = d[7]
            WHERE tmp_ageing.fcsaccountid = r.fcsaccountid;
        ELSE
            UPDATE tmp_ageing
            SET fbaldr1 = -1*d[1], fbaldr2 = -1*d[2], fbaldr3 = -1*d[3], fbaldr4 = -1*d[4],
                fbaldr5 = -1*d[5], fbaldr6 = -1*d[6], fbaldr7 = -1*d[7]
            WHERE tmp_ageing.fcsaccountid = r.fcsaccountid;
        END IF;
    END LOOP;

    ---------------------------------------------------------------------
    -- Result set -> refcursor (columns aliased explicitly, because the
    -- cursor exposes column NAMES to Node)
    ---------------------------------------------------------------------
    v_sql := format(
        'SELECT a.fcsaccountid::varchar        AS fcsaccountid,
                a.fbal::numeric                AS fbal,
                a.fbaldr1::numeric             AS fbaldr1,
                a.fbaldr2::numeric             AS fbaldr2,
                a.fbaldr3::numeric             AS fbaldr3,
                a.fbaldr4::numeric             AS fbaldr4,
                a.fbaldr5::numeric             AS fbaldr5,
                a.fbaldr6::numeric             AS fbaldr6,
                a.fbaldr7::numeric             AS fbaldr7,
                a.fcumonthcollection::numeric  AS fcumonthcollection,
                b.fcsaccountname::varchar      AS fcsaccountname,
                b.fcreditlimit::numeric        AS fcreditlimit,
                b.fcreditdays::integer         AS fcreditdays
         FROM tmp_ageing a
         LEFT JOIN tblaccountcs b ON a.fcoid = b.fcoid AND a.fcsaccountid = b.fcsaccountid',
        v_namecol);

    IF p_rdgbranch = 0 THEN
        v_sql := v_sql || format(' WHERE b.fbrid = %L', p_strbrid);
    END IF;

    v_sql := v_sql || ' ORDER BY a.fcsaccountid';

    OPEN p_cursor FOR EXECUTE v_sql;
END;
$BODY$;
ALTER PROCEDURE dbo.sp_rptageingdr(character varying, smallint, character varying, smallint, character varying, character varying, character varying, smallint, boolean, smallint, character varying, refcursor)
    OWNER TO postgres;


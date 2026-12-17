 DROP PROCEDURE IF EXISTS dbo.sp_rptbs(character varying, smallint, character varying, character varying, smallint, boolean, smallint, boolean, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptbs(
	IN p_pstrcoid character varying,
	IN p_rdgbranch smallint,
	IN p_strbrid character varying,
	IN p_strasondate character varying,
	IN p_intaccountlevel smallint,
	IN p_blnprint0bal boolean,
	IN p_cbopoststatus smallint,
	IN p_blnprintacgroup boolean,
	INOUT p_result_cursor refcursor DEFAULT 'cur_rptbs'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_strsql           text;
    v_strtransfilter   text;
    v_strplaccountid   varchar(12);
    v_strprofitfilter  text;
    v_numprofit        numeric(18,2);
    v_stryear          varchar(4);
    v_asondate         date;
BEGIN
    -- CALL dbo.sp_rptbs('01',1::smallint,'01','31/12/2007',4::smallint,false,0::smallint,false,'cur_rptbs');

    DROP TABLE IF EXISTS "#tblbst";
    DROP TABLE IF EXISTS "#tblbs";
    DROP TABLE IF EXISTS "#tblprofit";

    CREATE TEMP TABLE "#tblbst"
    (
        fcoid        varchar(3),
        faccountid1  varchar(12),
        faccountid2  varchar(12),
        faccountid3  varchar(12),
        faccountid4  varchar(12),
        fdrcr        numeric(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    CREATE TEMP TABLE "#tblbs"
    (
        fcoid          varchar(3),
        faccountid     varchar(12),
        faccountname   varchar(120),
        faccountlevel  smallint DEFAULT 0,
        fdrcr          numeric(18,2) DEFAULT 0,
        fdr            numeric(18,2) DEFAULT 0,
        fcr            numeric(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    -- Set dateformat dmy
    v_asondate := to_date(p_strasondate, 'DD/MM/YYYY');

    -- 21030003 is the P & L Current Year
    v_strplaccountid := dbo.getplaccountid(p_pstrcoid);

    v_stryear := extract(year FROM v_asondate)::varchar;

    v_strtransfilter := 'fCoID=''' || p_pstrcoid || ''' and fYear = ''' || v_stryear || ''' And fDate::date <= ''' || to_char(v_asondate, 'YYYY-MM-DD') || '''';
    v_strtransfilter := v_strtransfilter || ' And (dbo.IsAsset(''' || p_pstrcoid || ''',fgAccountID)=true or dbo.IsLiability(''' || p_pstrcoid || ''',fgAccountID)=true)';

    v_strprofitfilter := 'fCoID=''' || p_pstrcoid || ''' and fYear = ''' || v_stryear || ''' And fDate::date <= ''' || to_char(v_asondate, 'YYYY-MM-DD') || '''';
    v_strprofitfilter := v_strprofitfilter || ' And (dbo.IsIncome(''' || p_pstrcoid || ''',fgAccountID)=true or dbo.IsExpense(''' || p_pstrcoid || ''',fgAccountID)=true)';

    IF p_rdgbranch = 0 THEN
        v_strtransfilter  := v_strtransfilter  || ' And fBrID=''' || p_strbrid || '''';
        v_strprofitfilter := v_strprofitfilter || ' And fBrID=''' || p_strbrid || '''';
    END IF;

    IF p_cbopoststatus = 0 THEN  -- Non Posted
        v_strtransfilter  := v_strtransfilter  || ' and fPost = false';
        v_strprofitfilter := v_strprofitfilter || ' and fPost = false';
    ELSIF p_cbopoststatus = 1 THEN  -- Posted
        v_strtransfilter  := v_strtransfilter  || ' and fPost = true';
        v_strprofitfilter := v_strprofitfilter || ' and fPost = true';
    END IF;

    ------------------------------------------------------------------
    -- Append Chart of Accounts
    v_strsql := 'INSERT INTO "#tblbst"(fCoID,fAccountID4) Select fCoID,fAccountID from dbo.tblAccount where fCoID=''' || p_pstrcoid || ''' and fAccountLevel=4 and (dbo.IsAsset(''' || p_pstrcoid || ''',fAccountID)=true or dbo.IsLiability(''' || p_pstrcoid || ''',fAccountID)=true)';
    EXECUTE v_strsql;
    ------------------------------------------------------------------
    -- Append Trans
    v_strsql := 'INSERT INTO "#tblbst"(fCoID,fAccountID4,fDrCr) Select fCoID,fgAccountID,sum(coalesce(fDebit,0)-coalesce(fCredit,0)) FROM dbo.tblFinTrans where ' || v_strtransfilter || ' group by fCoID,fgAccountID';
    EXECUTE v_strsql;

    CREATE TEMP TABLE "#tblprofit"
    (
        fprofit numeric(18,2)
    ) ON COMMIT DROP;

    RAISE NOTICE '%', v_strprofitfilter;   -- Print @@strProfitFilter

    v_strsql := 'Insert into "#tblprofit"(fProfit) Select sum(coalesce(fDebit,0)-coalesce(fCredit,0)) from dbo.tblFinTrans where ' || v_strprofitfilter;
    EXECUTE v_strsql;

    -- Append Profit as on date
    SELECT fprofit INTO v_numprofit FROM "#tblprofit";

    IF v_numprofit <> 0 THEN
        INSERT INTO "#tblbst"(fcoid, faccountid4, fdrcr) VALUES (p_pstrcoid, v_strplaccountid, v_numprofit);
    END IF;

    UPDATE "#tblbst" SET faccountid1 = dbo.getaccountgroupid(p_pstrcoid, faccountid4, 1);
    UPDATE "#tblbst" SET faccountid2 = dbo.getaccountgroupid(p_pstrcoid, faccountid4, 2);
    UPDATE "#tblbst" SET faccountid3 = dbo.getaccountgroupid(p_pstrcoid, faccountid4, 3);

    -- Append Level 4
    INSERT INTO "#tblbs"(fcoid, faccountid, fdrcr) SELECT fcoid, faccountid4, SUM(fdrcr) FROM "#tblbst" GROUP BY fcoid, faccountid4;
    -- For Level 3
    INSERT INTO "#tblbs"(fcoid, faccountid, fdrcr) SELECT fcoid, faccountid3, SUM(fdrcr) FROM "#tblbst" GROUP BY fcoid, faccountid3;
    -- For Level 2
    INSERT INTO "#tblbs"(fcoid, faccountid, fdrcr) SELECT fcoid, faccountid2, SUM(fdrcr) FROM "#tblbst" GROUP BY fcoid, faccountid2;
    -- For Level 1
    INSERT INTO "#tblbs"(fcoid, faccountid, fdrcr) SELECT fcoid, faccountid1, SUM(fdrcr) FROM "#tblbst" GROUP BY fcoid, faccountid1;

    -- Update DrCr to Dr and Cr
    UPDATE "#tblbs" SET fdr = fdrcr WHERE fdrcr >= 0;
    UPDATE "#tblbs" SET fcr = ABS(fdrcr) WHERE fdrcr < 0;

    IF p_blnprint0bal = false THEN
        DELETE FROM "#tblbs" WHERE fdrcr = 0;
    END IF;

    -- Update fAccountName and fAccountLevel from tblAccount
    UPDATE "#tblbs" b
    SET faccountname  = a.faccountname,
        faccountlevel = a.faccountlevel
    FROM dbo.tblaccount a
    WHERE b.fcoid = a.fcoid
      AND b.faccountid = a.faccountid;

    IF p_blnprintacgroup = false THEN
        OPEN p_result_cursor FOR
            SELECT * FROM "#tblbs"
            WHERE faccountlevel = p_intaccountlevel
            ORDER BY faccountid;
    ELSE
        UPDATE "#tblbs" SET faccountname = '    '         || faccountname WHERE faccountlevel = 2;
        UPDATE "#tblbs" SET faccountname = '        '     || faccountname WHERE faccountlevel = 3;
        UPDATE "#tblbs" SET faccountname = '            ' || faccountname WHERE faccountlevel = 4;

        OPEN p_result_cursor FOR
            SELECT * FROM "#tblbs"
            WHERE faccountlevel <= p_intaccountlevel
            ORDER BY faccountid;
    END IF;
END;
$BODY$;
ALTER PROCEDURE dbo.sp_rptbs(character varying, smallint, character varying, character varying, smallint, boolean, smallint, boolean, refcursor)
    OWNER TO postgres;


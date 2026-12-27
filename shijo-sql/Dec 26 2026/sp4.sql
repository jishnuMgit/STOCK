-- dbo.sp_rptzatcadoxstatus : ZATCA document status report, now with INV / INVR (dbo.tblinvoice)
--   * finance SI rows are listed (the old block asked for SI and DN at the same time, so it gave nothing)
--   * finance SI / DN / CN amounts are the sum of the document lines
--   * customer name falls back to tblaccountcs
--   * returns fdoctypeno, shown as "Doc. No."

CREATE OR REPLACE PROCEDURE dbo.sp_rptzatcadoxstatus(
	IN p_pstrcoid character varying,
	IN p_rdgbranch smallint,
	IN p_strbrid character varying DEFAULT NULL::character varying,
	IN p_rdgcleartype smallint DEFAULT 0,
	IN p_strfromdate character varying DEFAULT NULL::character varying,
	IN p_strtodate character varying DEFAULT NULL::character varying,
	IN p_rdgdate smallint DEFAULT 1,
	IN p_blnexcludeintercompany boolean DEFAULT true,
	INOUT p_result refcursor DEFAULT 'zatcadoxstatus_cursor'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_fromdate date;
    v_todate date;
BEGIN
    v_fromdate := to_date(p_strfromdate, 'DD/MM/YYYY');
    v_todate   := to_date(p_strtodate, 'DD/MM/YYYY');

    DROP TABLE IF EXISTS tmp_tbltktsalest;
    DROP TABLE IF EXISTS tmp_tbltktsales;

    CREATE TEMP TABLE tmp_tbltktsalest
    (
        fcoid varchar(3) NOT NULL,
        fdoctype varchar(5),
        fslno smallint DEFAULT 0,
        fbrid varchar(3),
        fdocno varchar(17),
        fdoctypeno varchar(20),
        fyear varchar(4) DEFAULT '0',
        fdate timestamp,
        fcustomerid varchar(12),
        fcustomername varchar(100),
        fiorr varchar(1),
        forigdoctype varchar(5),
        fbillingamtwovat numeric(18,2) DEFAULT 0,
        fscvatamt numeric(18,2) DEFAULT 0,
        fbillingamt numeric(18,2) DEFAULT 0,
        fdebit numeric(18,2) DEFAULT 0,
        fcredit numeric(18,2) DEFAULT 0,
        finvtype varchar(5),
        finvno varchar(15),
        fintinvno integer DEFAULT 0,
        finvdate timestamp,
        finvfromdate timestamp,
        finvtodate timestamp,
        finvdatetime timestamp,
        fcashsales boolean DEFAULT false,
        fsubmitdate timestamp,
        fzatcacleared boolean DEFAULT false
    ) ON COMMIT DROP;

    CREATE TEMP TABLE tmp_tbltktsales
    (
        fcoid varchar(3) NOT NULL,
        fdoctype varchar(5),
        fbrid varchar(3),
        fdocno varchar(17),
        fdoctypeno varchar(20),
        fyear varchar(4) DEFAULT '0',
        fdate timestamp,
        ftraveldate timestamp,
        fcustomerid varchar(12),
        fcustomername varchar(100),
        fiorr varchar(1),
        fbillingamtwovat numeric(18,2) DEFAULT 0,
        fscvatamt numeric(18,2) DEFAULT 0,
        fbillingamt numeric(18,2) DEFAULT 0,
        fdebit numeric(18,2) DEFAULT 0,
        fcredit numeric(18,2) DEFAULT 0,
        finvoiced boolean DEFAULT false,
        finvtype varchar(5),
        finvno varchar(15),
        fintinvno integer,
        finvdate timestamp,
        finvfromdate timestamp,
        finvtodate timestamp,
        finvdatetime timestamp,
        fcashsales boolean DEFAULT false,
        fsubmitdate timestamp,
        fzatcacleared boolean DEFAULT false
    ) ON COMMIT DROP;

    ------------------------------------------------------------------
    -- 1. SALES INVOICES (SI)
    ------------------------------------------------------------------
    INSERT INTO tmp_tbltktsalest
    (
        fcoid, fdoctype, fbrid, fdocno, fdoctypeno, fyear, fdate,
        fiorr, fcustomerid, fcustomername,
        fbillingamtwovat, fscvatamt, fbillingamt,
        finvtype, finvno, finvdate, finvdatetime,
        finvfromdate, finvtodate, fzatcacleared, fsubmitdate
    )
    SELECT
        a.fcoid, a.fdoctype, a.fbrid, a.fdocno, a.fdoctypeno, a.fyear,
        a.fdate, 'I', a.fcsaccountid, b.faccountname,
        a.fnetdocamtwovat, a.fvatamt, a.fnetdocamt,
        a.fdoctype, a.fdocno, a.fdate, a.finvdatetime,
        a.fdate, a.fdate, COALESCE(a.fzatcacleared, false),
        c.fuserdate
    FROM dbo.tblstocktrans a
    LEFT JOIN dbo.tblaccount b
        ON a.fcoid = b.fcoid
       AND a.fcsaccountid = b.faccountid
    LEFT JOIN dbo.tblzatcafilehistory c
        ON a.fcoid = c.fcoid
       AND a.fyear = c.fyear
       AND a.fbrid = c.fbrid
       AND a.fdoctype = c.fdoctype
       AND a.fdocno = c.fdocno
       AND c.fintsequenceno <> 0
    WHERE a.fcoid = p_pstrcoid
      AND (p_rdgbranch <> 0 OR a.fbrid = p_strbrid)
      AND (p_rdgcleartype NOT IN (0, 1)
           OR COALESCE(a.fzatcacleared, false) = (p_rdgcleartype = 0))
      AND (CASE p_rdgdate WHEN 0 THEN c.fuserdate WHEN 1 THEN a.finvdatetime ELSE a.fdate END) >= v_fromdate
      AND (CASE p_rdgdate WHEN 0 THEN c.fuserdate WHEN 1 THEN a.finvdatetime ELSE a.fdate END) < v_todate + INTERVAL '1 day'
      AND a.fdoctype = 'SI';

    ------------------------------------------------------------------
    -- 2. SALES REFUNDS (SR)
    ------------------------------------------------------------------
    INSERT INTO tmp_tbltktsalest
    (
        fcoid, fdoctype, fbrid, fdocno, fdoctypeno, fyear, fdate,
        fiorr, fcustomerid, fcustomername,
        fbillingamtwovat, fscvatamt, fbillingamt,
        finvtype, finvno, finvdate, finvdatetime,
        finvfromdate, finvtodate, fzatcacleared, fsubmitdate
    )
    SELECT
        a.fcoid, a.fdoctype, a.fbrid, a.fdocno, a.fdoctypeno, a.fyear,
        a.fdate, 'R', a.fcsaccountid, b.faccountname,
        a.fnetdocamtwovat, a.fvatamt, a.fnetdocamt,
        a.fdoctype, a.fdocno, a.fdate, a.finvdatetime,
        a.fdate, a.fdate, COALESCE(a.fzatcacleared, false),
        c.fuserdate
    FROM dbo.tblstocktrans a
    LEFT JOIN dbo.tblaccount b
        ON a.fcoid = b.fcoid
       AND a.fcsaccountid = b.faccountid
    LEFT JOIN dbo.tblzatcafilehistory c
        ON a.fcoid = c.fcoid
       AND a.fyear = c.fyear
       AND a.fbrid = c.fbrid
       AND a.fdoctype = c.fdoctype
       AND a.fdocno = c.fdocno
       AND c.fintsequenceno <> 0
    WHERE a.fcoid = p_pstrcoid
      AND (p_rdgbranch <> 0 OR a.fbrid = p_strbrid)
      AND (p_rdgcleartype NOT IN (0, 1)
           OR COALESCE(a.fzatcacleared, false) = (p_rdgcleartype = 0))
      AND (CASE p_rdgdate WHEN 0 THEN c.fuserdate WHEN 1 THEN a.finvdatetime ELSE a.fdate END) >= v_fromdate
      AND (CASE p_rdgdate WHEN 0 THEN c.fuserdate WHEN 1 THEN a.finvdatetime ELSE a.fdate END) < v_todate + INTERVAL '1 day'
      AND a.fdoctype = 'SR';

    ------------------------------------------------------------------
    -- 3. FINANCIAL SALES INVOICE / DEBIT NOTE / CREDIT NOTE
    ------------------------------------------------------------------
    INSERT INTO tmp_tbltktsalest
    (
        fcoid, fdoctype, fbrid, fdocno, fdoctypeno, fyear, fdate,
        finvdate, fcustomerid, fbillingamtwovat, fscvatamt,
        fdebit, fcredit, finvtype, finvno, finvdatetime,
        fzatcacleared, fsubmitdate
    )
    SELECT
        a.fcoid, a.fdoctype, a.fbrid, a.fdocno, MAX(a.fdoctypeno), a.fyear,
        MAX(a.fdate), MAX(a.fdate), MAX(a.faccountid), SUM(a.ftaxableamt),
        SUM(COALESCE(a.fvatamt, 0)), SUM(a.fdebit), SUM(a.fcredit),
        a.fdoctype, a.fdocno, MAX(a.fcuserdate),
        COALESCE(a.fzatcacleared, false), c.fuserdate
    FROM dbo.tblfintrans a
    LEFT JOIN dbo.tblzatcafilehistory c
        ON a.fcoid = c.fcoid
       AND a.fyear = c.fyear
       AND a.fbrid = c.fbrid
       AND a.fdoctype = c.fdoctype
       AND a.fdocno = c.fdocno
       AND c.fintsequenceno <> 0
    WHERE a.fcoid = p_pstrcoid
      AND (p_rdgbranch <> 0 OR a.fbrid = p_strbrid)
      AND (p_rdgcleartype NOT IN (0, 1)
           OR COALESCE(a.fzatcacleared, false) = (p_rdgcleartype = 0))
      AND (CASE p_rdgdate WHEN 0 THEN c.fuserdate WHEN 1 THEN a.fcuserdate ELSE a.fdate END) >= v_fromdate
      AND (CASE p_rdgdate WHEN 0 THEN c.fuserdate WHEN 1 THEN a.fcuserdate ELSE a.fdate END) < v_todate + INTERVAL '1 day'
      AND a.fdoctype IN ('SI', 'DN', 'CN')
      AND a.forigin = 'UI'
    GROUP BY
        a.fcoid, a.fdoctype, a.fbrid, a.fdocno, a.fyear,
        COALESCE(a.fzatcacleared, false), c.fuserdate;

    ------------------------------------------------------------------
    -- 4. INVOICE (INV) AND REFUND CREDIT NOTE (INVR)
    -- tblinvoice has one row per line with the document totals repeated
    ------------------------------------------------------------------
    INSERT INTO tmp_tbltktsalest
    (
        fcoid, fdoctype, fbrid, fdocno, fdoctypeno, fyear, fdate,
        finvdate, fcustomerid, fbillingamtwovat, fscvatamt,
        fbillingamt, finvtype, finvno, finvdatetime,
        fzatcacleared, fsubmitdate
    )
    SELECT
        a.fcoid, a.fdoctype, a.fbrid, a.fdocno, MAX(a.fdoctypeno), a.fyear,
        MAX(a.fdate), MAX(a.fdate), MAX(a.fcustomerid),
        MAX(COALESCE(a.ftotamtexvat, 0) - COALESCE(a.fdiscamtexvat, 0)), MAX(a.ftotvatamt - COALESCE(a.fdiscamtvat, 0)), MAX(a.ftotamtinvat - COALESCE(a.fdiscamt, 0)),
        a.fdoctype, a.fdocno, MAX(a.fcuserdate),
        COALESCE(a.fzatcacleared, false), c.fuserdate
    FROM dbo.tblinvoice a
    LEFT JOIN dbo.tblzatcafilehistory c
        ON a.fcoid = c.fcoid
       AND a.fyear::varchar = c.fyear::varchar
       AND a.fbrid = c.fbrid
       AND a.fdoctype = c.fdoctype
       AND a.fdocno = c.fdocno
       AND c.fintsequenceno <> 0
    WHERE a.fcoid = p_pstrcoid
      AND (p_rdgbranch <> 0 OR a.fbrid = p_strbrid)
      AND (p_rdgcleartype NOT IN (0, 1)
           OR COALESCE(a.fzatcacleared, false) = (p_rdgcleartype = 0))
      AND (CASE p_rdgdate WHEN 0 THEN c.fuserdate WHEN 1 THEN a.fcuserdate ELSE a.fdate END) >= v_fromdate
      AND (CASE p_rdgdate WHEN 0 THEN c.fuserdate WHEN 1 THEN a.fcuserdate ELSE a.fdate END) < v_todate + INTERVAL '1 day'
      AND a.fdoctype IN ('INV', 'INVR')
    GROUP BY
        a.fcoid, a.fdoctype, a.fbrid, a.fdocno, a.fyear,
        COALESCE(a.fzatcacleared, false), c.fuserdate;

    ------------------------------------------------------------------
    -- 4b. EXCLUDE INTER COMPANY
    -- TODO: the column that marks an inter-company customer/account is
    -- not known here. Example once it is known (tblaccount.<column>):
    --   IF p_blnexcludeintercompany THEN
    --       DELETE FROM tmp_tbltktsalest t
    --       USING dbo.tblaccount b
    --       WHERE b.fcoid = t.fcoid AND b.faccountid = t.fcustomerid
    --         AND COALESCE(b.<intercompany column>, false) = true;
    --   END IF;
    ------------------------------------------------------------------

    ------------------------------------------------------------------
    -- 5. BILLING AMOUNT CALCULATION
    ------------------------------------------------------------------
    UPDATE tmp_tbltktsalest
    SET fbillingamt = fdebit
    WHERE fdoctype = 'DN'
       OR (fdoctype = 'SI' AND fiorr IS NULL); -- finance SI (stock SI has fiorr 'I')

    UPDATE tmp_tbltktsalest
    SET fbillingamt = fcredit
    WHERE fdoctype = 'CN';

    UPDATE tmp_tbltktsalest
    SET fcashsales = true
    WHERE fdoctype IN ('SIC', 'SRC');

    ------------------------------------------------------------------
    -- 6. GROUP SALES / REFUND / FINANCIAL DOCUMENTS
    ------------------------------------------------------------------
    INSERT INTO tmp_tbltktsales
    (
        fcoid, fbrid, fcustomerid, finvtype, finvno,
        fintinvno, finvdate, fsubmitdate, finvdatetime,
        fbillingamtwovat, fscvatamt, fbillingamt,
        fcustomername, fcashsales, fzatcacleared, fdoctypeno
    )
    SELECT
        fcoid, fbrid, fcustomerid, finvtype, finvno,
        fintinvno, finvdate, fsubmitdate, MAX(finvdatetime),
        MAX(fbillingamtwovat), MAX(fscvatamt),
        MAX(fbillingamt), MAX(fcustomername),
        fcashsales, fzatcacleared, MAX(fdoctypeno)
    FROM tmp_tbltktsalest
    GROUP BY
        fcoid, fbrid, fcustomerid, finvtype, finvno,
        fintinvno, finvdate, fcashsales, fzatcacleared,
        fsubmitdate;

    ------------------------------------------------------------------
    -- 7. RETURN RESULT
    ------------------------------------------------------------------
    OPEN p_result FOR
    SELECT
        a.fcoid,
        a.fbrid,
        a.finvtype,
        a.finvno,
        a.fdoctypeno,
        a.finvdate,
        a.fcustomerid,
        a.fsubmitdate,
        a.finvdatetime,
        CASE
            WHEN a.fcashsales = false THEN COALESCE(NULLIF(b.faccountname, ''), cs.fcsaccountname)
            ELSE a.fcustomername
        END AS fcustomername,
        a.fbillingamtwovat,
        a.fscvatamt,
        a.fbillingamt,
        a.fzatcacleared
    FROM tmp_tbltktsales a
    LEFT JOIN dbo.tblaccount b
        ON a.fcoid = b.fcoid
       AND a.fcustomerid = b.faccountid
    LEFT JOIN dbo.tblaccountcs cs
        ON a.fcoid = cs.fcoid
       AND a.fcustomerid = cs.fcsaccountid
    ORDER BY a.finvdate, a.finvtype DESC, a.fintinvno;

END;
$BODY$;

ALTER PROCEDURE dbo.sp_rptzatcadoxstatus(character varying, smallint, character varying, smallint, character varying, character varying, smallint, boolean, refcursor)
    OWNER TO postgres;

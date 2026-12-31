-- ============================================================
-- Debit Note (DN): dbo.sp_pagedn  (VB clsDN / frmDN)
--
-- Why the converted procedure had to change (it could not run at all):
--   * GHD / GTL : SELECT with no destination  -> now returned through p_result (refcursor)
--   * tblfintrans.fyear is varchar            -> compared as text
--   * ftypeid, fuserid, fsuserid(date)        -> not in tblfintrans (fcuserid / fcuserdate are)
--   * fdncndocno, finvrcnno, finvrcndate      -> missing in tblfintrans, added below
--   * fpost / fyearclose are boolean          -> false, not 0
--   * havecc / isnullorempty return boolean; isarapgroup is dbo.isarap
--   * VAT account functions take (coid, brid) / (coid)
--   * customers / suppliers (tblaccountcs) need fcsaccountid + fgaccountid,
--     as the other postings write them
-- Amounts, signs, line numbers (1.., 1000+, 2000+) and origins (UI / G) are unchanged.
-- Run the whole script once.
-- ============================================================
BEGIN;

ALTER TABLE dbo.tblfintrans
    ADD COLUMN IF NOT EXISTS finvrcnno   varchar(15),
    ADD COLUMN IF NOT EXISTS finvrcndate timestamp,
    ADD COLUMN IF NOT EXISTS fdncndocno  varchar(15);

-- remove the old mixed-case procedure (its name needs quotes to be found)
DROP PROCEDURE IF EXISTS dbo."sp_pageDN";

CREATE OR REPLACE PROCEDURE dbo.sp_pagedn
(
    IN p_strmode              VARCHAR(5),
    IN p_gstrcoid             VARCHAR(3),
    IN p_gintyear             SMALLINT,
    IN p_strbrid              VARCHAR(3),
    IN p_strdoctype           VARCHAR(5),
    IN p_strdocno             VARCHAR(15),
    IN p_intmslno             SMALLINT DEFAULT 0,
    IN p_intdocno             INT DEFAULT 0,
    IN p_dtpdate              VARCHAR(10) DEFAULT NULL,
    IN p_strcustomerid        VARCHAR(12) DEFAULT NULL,
    IN p_straccountid         VARCHAR(12) DEFAULT NULL,
    IN p_strtypeid            VARCHAR(1) DEFAULT NULL,
    IN p_strccid              VARCHAR(8) DEFAULT NULL,
    IN p_numtaxableamt        NUMERIC(18,2) DEFAULT 0,
    IN p_intvatper            INT DEFAULT 0,
    IN p_numvatamt            NUMERIC(18,2) DEFAULT 0,
    IN p_numamountinclvat     NUMERIC(18,2) DEFAULT 0,
    IN p_strdescription       VARCHAR(250) DEFAULT NULL,
    IN p_strnote              VARCHAR(800) DEFAULT NULL,
    IN p_strinvrcntype        VARCHAR(5) DEFAULT NULL,
    IN p_strinvrcnno          VARCHAR(15) DEFAULT NULL,
    IN p_strtktvoucherno      VARCHAR(15) DEFAULT NULL,
    IN p_dtpinvrcndate        VARCHAR(10) DEFAULT NULL,
    IN p_dtpinvdate           VARCHAR(10) DEFAULT NULL,
    IN p_gstruserid           VARCHAR(20) DEFAULT NULL,
    IN p_strcreateduserid     VARCHAR(20) DEFAULT NULL,
    IN p_dtpcreateduserdate   VARCHAR(30) DEFAULT NULL,
    IN p_strdoctypeno         VARCHAR(20) DEFAULT NULL,   -- built by the frontend (getDocTypeNo)
    INOUT p_result            REFCURSOR DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_intgslno          CONSTANT SMALLINT := 1000;
    v_intgvatslno       CONSTANT SMALLINT := 2000;
    v_intslno           SMALLINT;
    v_year              VARCHAR(4) := p_gintyear::varchar;

    v_accountid         VARCHAR(12);
    v_ccid              VARCHAR(8);

    /* customer / supplier (tblaccountcs) columns of the two accounts */
    v_cust_cs           VARCHAR(12);
    v_cust_g            VARCHAR(12);
    v_acc_cs            VARCHAR(12);
    v_acc_g             VARCHAR(12);

    v_cuserid           VARCHAR(30);
    v_cuserdate         TIMESTAMP;
    v_muserid           VARCHAR(30);
    v_muserdate         TIMESTAMP;

    v_date              DATE;
    v_invrcndate        DATE;
BEGIN

    ------------------------------------------------------------------
    -- GET HEADER
    ------------------------------------------------------------------
    IF p_strmode = 'GHD' THEN

        p_result := 'cur_debitnote';
        OPEN p_result FOR
        SELECT fbrid, fdocno, fdate, faccountid, fdivid,
               fcbaccountid, fcbccid_ AS fcbccid, fnote,
               finvrcntype, finvrcnno, finvrcndate,
               fpost, fzatcacleared,
               fcuserid, fcuserdate, fmuserid, fmuserdate
          FROM (
                SELECT h.*,
                       /* the C.C. of the credit account is on the reverse entry */
                       (SELECT r.fccid FROM dbo.tblfintrans r
                         WHERE r.fcoid = h.fcoid AND r.fyear = h.fyear AND r.fbrid = h.fbrid
                           AND r.fdoctype = h.fdoctype AND r.fdocno = h.fdocno
                           AND r.fslno = v_intgslno + h.fslno) AS fcbccid_
                  FROM dbo.tblfintrans h
                 WHERE h.fcoid = p_gstrcoid AND h.fyear = v_year AND h.fbrid = p_strbrid
                   AND h.fdoctype = p_strdoctype AND h.fdocno = p_strdocno
                   AND h.forigin = 'UI'
                 ORDER BY h.fslno
                 LIMIT 1
               ) x;
        RETURN;

    END IF;

    ------------------------------------------------------------------
    -- GET TRANSACTION LINES
    ------------------------------------------------------------------
    IF p_strmode = 'GTL' THEN

        p_result := 'cur_debitnote';
        OPEN p_result FOR
        SELECT fslno AS forgslno, fslno, fdebit, fdescription,
               ftaxableamt, fvatamt, fvatper, fdncndocno
          FROM dbo.tblfintrans
         WHERE fcoid = p_gstrcoid AND fyear = v_year AND fbrid = p_strbrid
           AND fdoctype = p_strdoctype AND fdocno = p_strdocno
           AND forigin = 'UI'
         ORDER BY fslno;
        RETURN;

    END IF;

    ------------------------------------------------------------------
    -- DELETE
    ------------------------------------------------------------------
    IF p_strmode = 'D' THEN

        DELETE FROM dbo.tblfintrans
         WHERE fcoid = p_gstrcoid AND fyear = v_year AND fbrid = p_strbrid
           AND fdoctype = p_strdoctype AND fdocno = p_strdocno;

        DELETE FROM dbo.tblarap
         WHERE fcoid = p_gstrcoid AND fyear = v_year AND fbrid = p_strbrid
           AND fdoctype = p_strdoctype AND fdocno = p_strdocno;
        RETURN;

    END IF;

    IF p_strmode <> 'S' THEN
        RAISE EXCEPTION 'sp_pagedn: invalid mode %', p_strmode;
    END IF;

    ------------------------------------------------------------------
    -- SAVE (one line per call)
    ------------------------------------------------------------------
    v_date := to_date(NULLIF(p_dtpdate, ''), 'DD/MM/YYYY');
    v_invrcndate := to_date(NULLIF(p_dtpinvrcndate, ''), 'DD/MM/YYYY');

    /* C.C. only when the credit account needs one */
    SELECT CASE WHEN fhavecc THEN COALESCE(p_strccid, '') ELSE '' END
      INTO v_ccid
      FROM dbo.tblaccount
     WHERE fcoid = p_gstrcoid AND faccountid = p_straccountid;
    v_ccid := COALESCE(v_ccid, '');

    SELECT fcsaccountid, fgaccountid INTO v_cust_cs, v_cust_g
      FROM dbo.tblaccountcs
     WHERE fcoid = p_gstrcoid AND fcsaccountid = p_strcustomerid;

    SELECT fcsaccountid, fgaccountid INTO v_acc_cs, v_acc_g
      FROM dbo.tblaccountcs
     WHERE fcoid = p_gstrcoid AND fcsaccountid = p_straccountid;

    IF NULLIF(p_strcreateduserid, '') IS NULL THEN
        v_cuserid   := p_gstruserid;
        v_cuserdate := clock_timestamp();
        v_muserid   := NULL;
        v_muserdate := NULL;
    ELSE
        v_cuserid   := p_strcreateduserid;
        v_cuserdate := COALESCE(NULLIF(p_dtpcreateduserdate, '')::timestamp, clock_timestamp());
        v_muserid   := p_gstruserid;
        v_muserdate := clock_timestamp();
    END IF;

    -- MAIN ENTRY
    INSERT INTO dbo.tblfintrans
    (
        fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdoctypeno, fdate,
        faccountid, fcsaccountid, fgaccountid, fccid, fcbaccountid,
        fdescription, fcredit, fdebit, ftaxableamt, fvatper, fvatamt,
        fnote, forigin, fpost, finvrcntype, finvrcnno, finvrcndate, fdncndocno,
        fyearclose, fcuserid, fcuserdate, fmuserid, fmuserdate
    )
    VALUES
    (
        p_gstrcoid, v_year, p_strbrid, p_strdoctype, p_strdocno, p_intmslno, p_strdoctypeno, v_date,
        p_strcustomerid, v_cust_cs, v_cust_g, '', p_straccountid,
        p_strdescription, 0, COALESCE(p_numamountinclvat, 0),
        COALESCE(p_numtaxableamt, 0), COALESCE(p_intvatper, 0), COALESCE(p_numvatamt, 0),
        p_strnote, 'UI', false, p_strinvrcntype, p_strinvrcnno, v_invrcndate, p_strtktvoucherno,
        false, v_cuserid, v_cuserdate, v_muserid, v_muserdate
    );

    -- REVERSE ENTRY
    INSERT INTO dbo.tblfintrans
    (
        fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdoctypeno, fdate,
        faccountid, fcsaccountid, fgaccountid, fccid, fcbaccountid,
        fdescription, fcredit, fdebit, ftaxableamt, fvatper, fvatamt,
        fnote, forigin, fpost, finvrcntype, finvrcnno, finvrcndate, fdncndocno,
        fyearclose, fcuserid, fcuserdate, fmuserid, fmuserdate
    )
    VALUES
    (
        p_gstrcoid, v_year, p_strbrid, p_strdoctype, p_strdocno, v_intgslno + p_intmslno, p_strdoctypeno, v_date,
        p_straccountid, v_acc_cs, v_acc_g, v_ccid, p_strcustomerid,
        p_strdescription, COALESCE(p_numtaxableamt, 0), 0,
        COALESCE(p_numtaxableamt, 0), COALESCE(p_intvatper, 0), COALESCE(p_numvatamt, 0),
        p_strnote, 'G', false, p_strinvrcntype, p_strinvrcnno, v_invrcndate, p_strtktvoucherno,
        false, v_cuserid, v_cuserdate, v_muserid, v_muserdate
    );

    -- VAT ENTRY
    IF COALESCE(p_numvatamt, 0) <> 0 THEN

        IF p_strtypeid = 'S' THEN
            v_accountid := dbo.getsalesvataccountid(p_gstrcoid, p_strbrid);
        ELSE
            v_accountid := dbo.getpurchasevataccountid(p_gstrcoid);
        END IF;

        IF NULLIF(v_accountid, '') IS NULL THEN
            RAISE EXCEPTION 'VAT posting account is not set for branch %', p_strbrid;
        END IF;

        INSERT INTO dbo.tblfintrans
        (
            fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdoctypeno, fdate,
            faccountid, fccid, fcbaccountid,
            fdescription, fcredit, fdebit, ftaxableamt, fvatper, fvatamt,
            fnote, forigin, fpost, finvrcntype, finvrcnno, finvrcndate, fdncndocno,
            fyearclose, fcuserid, fcuserdate, fmuserid, fmuserdate
        )
        VALUES
        (
            p_gstrcoid, v_year, p_strbrid, p_strdoctype, p_strdocno, v_intgvatslno + p_intmslno, p_strdoctypeno, v_date,
            v_accountid, '', v_accountid,
            p_strdescription, COALESCE(p_numvatamt, 0), 0, 0, COALESCE(p_intvatper, 0), 0,
            p_strnote, 'G', false, p_strinvrcntype, p_strinvrcnno, v_invrcndate, p_strtktvoucherno,
            false, v_cuserid, v_cuserdate, v_muserid, v_muserdate
        );

    END IF;

    -- CUSTOMER AR/AP ENTRY
    IF dbo.isarap(p_gstrcoid, p_strcustomerid) THEN

        SELECT COALESCE(MAX(fslno), 0) + 1 INTO v_intslno
          FROM dbo.tblarap
         WHERE fcoid = p_gstrcoid AND fyear = v_year AND fbrid = p_strbrid
           AND fdoctype = p_strdoctype AND fdocno = p_strdocno;

        INSERT INTO dbo.tblarap
        (
            fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdoctypeno, fdate,
            faccountid, fcsaccountid, fgaccountid, fccid, fdescription,
            fdocamt, fdebit, fcredit, fstatus, fpost,
            fuserid, fuserdate, fcuserid, fcuserdate, fmuserid, fmuserdate
        )
        VALUES
        (
            p_gstrcoid, v_year, p_strbrid, p_strdoctype, p_strdocno, v_intslno, p_strdoctypeno, v_date,
            p_strcustomerid, v_cust_cs, v_cust_g, '', p_strdescription,
            COALESCE(p_numamountinclvat, 0), COALESCE(p_numamountinclvat, 0), 0, 'N', false,
            p_gstruserid, CURRENT_TIMESTAMP, v_cuserid, v_cuserdate, v_muserid, v_muserdate
        );

    END IF;

    -- ACCOUNT AR/AP ENTRY
    IF dbo.isarap(p_gstrcoid, p_straccountid) THEN

        SELECT COALESCE(MAX(fslno), 0) + 1 INTO v_intslno
          FROM dbo.tblarap
         WHERE fcoid = p_gstrcoid AND fyear = v_year AND fbrid = p_strbrid
           AND fdoctype = p_strdoctype AND fdocno = p_strdocno;

        INSERT INTO dbo.tblarap
        (
            fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdoctypeno, fdate,
            faccountid, fcsaccountid, fgaccountid, fccid, fdescription,
            fdocamt, fdebit, fcredit, fstatus, fpost,
            fuserid, fuserdate, fcuserid, fcuserdate, fmuserid, fmuserdate
        )
        VALUES
        (
            p_gstrcoid, v_year, p_strbrid, p_strdoctype, p_strdocno, v_intslno, p_strdoctypeno, v_date,
            p_straccountid, v_acc_cs, v_acc_g, '', p_strdescription,
            -COALESCE(p_numtaxableamt, 0), 0, COALESCE(p_numtaxableamt, 0), 'N', false,
            p_gstruserid, CURRENT_TIMESTAMP, v_cuserid, v_cuserdate, v_muserid, v_muserdate
        );

    END IF;

END;
$$;

COMMIT;

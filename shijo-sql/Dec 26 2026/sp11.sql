-- After sp10.sql: invoice print without the removed columns, and INVR numbering.
-- Copied from ramees-sql/26-12-2026/tblinvoice_boss_structure.sql
BEGIN;

/* ---------- 4. invoice print procedure ---------- */

CREATE OR REPLACE PROCEDURE dbo.sp_rpttaxinvprint(IN p_strfilter character varying, INOUT p_cursor refcursor DEFAULT 'rpt_cursor'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_strsql TEXT;
BEGIN

    DROP TABLE IF EXISTS "#tblinvprint";
    DROP TABLE IF EXISTS "#tblrptqrdetails";

    CREATE TEMP TABLE "#tblinvprint"
    (
        fCoID VARCHAR(3) NOT NULL,
        fYear VARCHAR(4) NOT NULL,
        fBrID VARCHAR(3) NOT NULL,
        fDocType VARCHAR(5) NOT NULL,
        fDocNo VARCHAR(14) NOT NULL,
        fSlNo SMALLINT NOT NULL,
        fDate TIMESTAMP,
        fCustomerID VARCHAR(12),
        fReference VARCHAR(40),
        fPaymentTerms VARCHAR(100),
        fDescription VARCHAR(500),
        fUnit VARCHAR(8),
        fVATPer NUMERIC(18,2) DEFAULT 0,
        fVATAmt NUMERIC(18,2) DEFAULT 0,
        fAmtExVAT NUMERIC(18,2),
        fAmtInVAT NUMERIC(18,2) DEFAULT 0,
        fTotAmtExVAT NUMERIC(18,2) DEFAULT 0,
        fTotVATAmt NUMERIC(18,2) DEFAULT 0,
        fTotAmtInVAT NUMERIC(18,2) DEFAULT 0,
        fDiscAmt NUMERIC(18,2) DEFAULT 0,
        fNetAmtExVAT NUMERIC(18,2) DEFAULT 0,
        fNetAmtInVAT NUMERIC(18,2) DEFAULT 0,
        fNote VARCHAR(300),
        fCUserID VARCHAR(30),
        fInvDateTime TIMESTAMP,
        fTotBillingAmt NUMERIC(18,2) DEFAULT 0,
        fTotSCVATAmt NUMERIC(18,2) DEFAULT 0,
        fTaxableAmt0Per NUMERIC(18,2) DEFAULT 0,
        fTaxableAmt15Per NUMERIC(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    -- Insert invoice details
    v_strsql := '
        INSERT INTO "#tblinvprint"
        (
            fCoID, fYear, fBrID, fDocType, fDocNo, fSlNo, fDate,
            fCustomerID, fReference, fPaymentTerms, fDescription, fUnit,
            fVATPer, fVATAmt, fAmtExVAT, fAmtInVAT,
            fTotAmtExVAT, fTotVATAmt, fTotAmtInVAT, fDiscAmt,
            fNetAmtExVAT, fNetAmtInVAT, fNote, fCUserID
        )
        SELECT
            fCoID, fYear, fBrID, fDocType, fDocNo, fSlNo, fDate,
            fCustomerID, fReference, fPaymentTerms, fDescription, fUnit,
            fVATPer, fVATAmt, fAmtExVAT, fAmtInVAT,
            fTotAmtExVAT, fTotVATAmt, fTotAmtInVAT, fDiscAmt,
            COALESCE(fTotAmtExVAT, 0) - COALESCE(fDiscAmt, 0),
            COALESCE(fTotAmtInVAT, 0) - COALESCE(fDiscAmt, 0),
            fNote, fCUserID
        FROM dbo.tblinvoice
        WHERE ' || p_strfilter;

    EXECUTE v_strsql;

    -- Taxable amount split by VAT rate
    UPDATE "#tblinvprint"
    SET fTaxableAmt0Per = COALESCE(fAmtExVAT, 0)
    WHERE COALESCE(fVATPer, 0) = 0;

    UPDATE "#tblinvprint"
    SET fTaxableAmt15Per = COALESCE(fAmtExVAT, 0)
    WHERE fVATPer = 15;

    -- QR details temporary table
    CREATE TEMP TABLE "#tblrptqrdetails"
    (
        fCoID VARCHAR(3) NOT NULL,
        fDocNo VARCHAR(14),
        fInvDateTime TIMESTAMP,
        fVATAmt NUMERIC(18,2) DEFAULT 0,
        fBillingAmt NUMERIC(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    INSERT INTO "#tblrptqrdetails"
        (fCoID, fDocNo, fInvDateTime, fVATAmt, fBillingAmt)
    SELECT
        fCoID,
        fDocNo,
        MAX(fDate),
        MAX(fTotVATAmt),
        MAX(fNetAmtInVAT)
    FROM "#tblinvprint"
    GROUP BY fCoID, fDocNo;

    UPDATE "#tblinvprint" a
    SET
        fTotBillingAmt = q.fBillingAmt,
        fTotSCVATAmt = q.fVATAmt,
        fInvDateTime = q.fInvDateTime
    FROM "#tblrptqrdetails" q
    WHERE a.fCoID = q.fCoID
      AND a.fDocNo = q.fDocNo;

    -- Final invoice result
    OPEN p_cursor FOR

    SELECT
        a.fcoid,
        a.fyear,
        a.fbrid,
        a.fdoctype,
        a.fdocno,
        a.fslno,

        NULL::INTEGER AS fintdocno,

        TO_CHAR(a.fdate, 'YYYY-MM-DD') AS fdate,

        TO_CHAR(a.finvdatetime, 'YYYY-MM-DD HH24:MI:SS') AS finvdatetime,

        -- Hijri date and date-time
        dbo.fn_gregorian_to_hijri(a.fdate) AS fdate_ar,

        dbo.fn_gregorian_to_hijri(a.finvdatetime) || ' ' ||
        TO_CHAR(a.finvdatetime, 'HH24:MI:SS') AS finvdatetime_ar,

        a.fpaymentterms,
        a.freference,

        NULL::VARCHAR(15) AS fqtnno,

        a.fdescription AS fitemdescription,
        a.funit,

        NULL::NUMERIC(18,0) AS fqty,

        a.fvatper,
        a.fvatamt AS fitemvatamt,

        NULL::NUMERIC(18,2) AS funitprice,

        a.famtexvat AS ftotalprice,
        a.fvatamt,
        a.ftotvatamt,

        a.ftotamtexvat AS fsubtotamt,
        a.fnetamtexvat AS fnetdocamtwovat,
        a.famtinvat AS finvamtinclvat,
        a.fnetamtinvat AS fnetamt,
        a.fnetamtinvat,
        a.fnote,

        -- Invoice created user
        a.fcuserid,

        -- Customer details
        -- the name comes from tblaccount, else from the customer master (tblaccountcs) - the address below already does
        COALESCE(NULLIF(b.faccountname, ''), cs.fcsaccountname) AS faccountname,
        COALESCE(NULLIF(b.faccountname_ar, ''), cs.faccountname_ar) AS faccountname_a,

        COALESCE(cs.fbuildingno, '') || ' , ' ||
        COALESCE(cs.fstreetname, '') AS faddress1,

        cs.fvatno AS fvatno,
        cs.fcrno AS fpino,

        cs.fbuildingno AS fcustbuildingno,
        cs.fstreetname AS fcuststreetname,
        cs.fdistrict AS fcustdistrict,
        cs.fcity AS fcustcity,
        cs.fpostalcode AS fcustpostalcode,
        cs.fadditionalno AS fcustadditionalno,
        cs.fcrno AS fcustcrno,

        NULL::VARCHAR(15) AS fpono,

        cs.fbuildingno_ar AS fcustbuildingno_a,
        cs.fstreetname_ar AS fcuststreetname_a,
        cs.fdistrict_ar AS fcustdistrict_a,
        cs.fcity_ar AS fcustcity_a,
        cs.fpostalcode_ar AS fcustpostalcode_a,
        cs.fadditionalno_ar AS fcustadditionalno_a,
        cs.fcrno_ar AS fcustcrno_a,

        a.famtexvat AS finvamtexclvat,

        -- Company details
        e.fconame,
        e.fconame_ar AS fconame_a,

        c.fbuildingno,
        c.fstreetname,
        c.fdistrict,
        c.fcity,
        c.fpostalcode,
        c.fadditionalno,
        c.fcrno,

        c.fbuildingno_ar AS fbuildingno_a,
        c.fstreetname_ar AS fstreetname_a,
        c.fdistrict_ar AS fdistrict_a,
        c.fcity_ar AS fcity_a,
        c.fpostalcode_ar AS fpostalcode_a,
        c.fadditionalno_ar AS fadditionalno_a,
        c.fcrno_ar AS fcrno_a,

        e.fcovatno,
        e.fcovatno_ar AS fcovatno_a,

        c.fbrname,
        c.fcountry,
        c.fcountry_ar AS fcountry_a,

        -- Company bank details
        cb.fbankname AS fbankname,
        cb.fbankbranch AS fbankbranch,
        cb.fbankaccountno AS fbankaccountno,
        cb.fbankiban AS fibanno,
        cb.fbankswiftcode AS fswiftcode,
        cb.fbankaccountname AS fbeneficiaryname,

        c.fbraddress1 AS fcoaddress1,
        c.fbraddress1_ar AS fcoaddress1_a,

        -- Customer country details
        cs.fcountryid AS fcustcountryid,
        cn.fcountryname AS fcustcountryname,
        cn.fcountryname_a AS fcustcountryname_a,

        -- VAT taxable amounts
        a.famtexvat AS ftaxableamt,
        a.ftaxableamt0per,
        a.ftaxableamt15per,

        -- Tourism license details
        c.flicenseno AS ftourismlicenseno,
        c.flicenseno_ar AS ftourismlicenseno_a,
        c.flicensecategory AS fcategory,
        c.flicensecategory_ar AS fcategory_a,

        -- English company address
        COALESCE(c.fbuildingno,'') || ' , ' ||
        COALESCE(c.fstreetname,'') AS fcombinedaddress1,

        'Postal Code : ' || COALESCE(c.fpostalcode,'') || ' , ' ||
        COALESCE(c.fdistrict,'') || ' , ' ||
        COALESCE(c.fcity,'') AS fcombinedaddress2,

        'VAT Number : ' || COALESCE(e.fcovatno,'') AS fcombinedaddress3,

        COALESCE(c.fcountry,'') || ' - CR No. : ' ||
        COALESCE(c.fcrno,'') AS fcombinedaddress4,

        -- Arabic company address
        COALESCE(c.fbuildingno_ar,'') || ' , ' ||
        COALESCE(c.fstreetname_ar,'') AS fcombinedaddress1_a,

        COALESCE(c.fcity_ar,'') || ' , ' ||
        COALESCE(c.fdistrict_ar,'') ||
        ' ,  رمز بريدي : ' ||
        COALESCE(c.fpostalcode_ar,'') AS fcombinedaddress2_a,

        COALESCE(e.fcovatno_ar, e.fcovatno, '') ||
        ' : رقم الضريبة' AS fcombinedaddress3_a,

        COALESCE(c.fcountry_ar,'') ||
        ' - سجل تجاري  : ' ||
        COALESCE(c.fcrno_ar,'') AS fcombinedaddress4_a,

        -- QR details
        dbo.getqrdetails(
            a.fcoid,
            COALESCE(e.fconame_qr, e.fconame),
            e.fcovatno,
            TO_CHAR(a.finvdatetime, 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
            a.ftotbillingamt,
            a.ftotscvatamt
        ) AS finvqrdetails

    FROM "#tblinvprint" a

    -- Account details
    LEFT JOIN dbo.tblaccount b
        ON a.fcoid = b.fcoid
       AND a.fcustomerid = b.faccountid

    -- Customer address and VAT details
    LEFT JOIN dbo.tblaccountcs cs
        ON a.fcoid = cs.fcoid
       AND a.fcustomerid = cs.fcsaccountid

    -- Customer country
    LEFT JOIN dbo.tblcustsupcountry cn
        ON cs.fcountryid = cn.fcountryid

    -- Branch details
    LEFT JOIN dbo.tblbranch c
        ON a.fcoid = c.fcoid
       AND a.fbrid = c.fbrid

    -- Company details
    LEFT JOIN dbo.tblcompany e
        ON a.fcoid = e.fcoid

    -- Bank details: one bank only, so invoice lines are not repeated
    LEFT JOIN LATERAL (
        SELECT x.*
        FROM dbo.tblcompanybank x
        WHERE x.fcoid = a.fcoid
        ORDER BY x.fbankiban
        LIMIT 1
    ) cb ON TRUE

    ORDER BY
        a.fslno,
        a.fdocno;

END;
$procedure$;

/* ---------- 5. Credit Note numbering and document type ---------- */

CREATE OR REPLACE FUNCTION dbo.getnextdocno(p_strcoid character varying, p_stryear character varying, p_strbrid character varying, p_strdoctype character varying)
 RETURNS TABLE(fdocno character varying, fdocnolen smallint)
 LANGUAGE plpgsql
AS $function$
DECLARE
    v_last_doc_no   VARCHAR(14);
    v_next_doc_no   VARCHAR(14);
    v_doc_no_prefix VARCHAR(8);
    v_seq_no_len    SMALLINT;
    v_start_seq_no  VARCHAR(10);
    v_next_seq_no   BIGINT;
BEGIN

    ------------------------------------------------------------
    -- GET LAST DOCUMENT NUMBER
    ------------------------------------------------------------

    IF p_strdoctype IN
       ('BR', 'CR', 'BP', 'CP', 'JV', 'DN', 'CN', 'SINV', 'SCN')
    THEN

        SELECT MAX(t.fdocno)
        INTO v_last_doc_no
        FROM dbo.tblfintrans t
        WHERE t.fcoid = p_strcoid
          AND t.fyear = p_stryear
          AND t.fbrid = p_strbrid
          AND t.fdoctype = p_strdoctype;

	 ELSIF p_strdoctype IN
          ('INV', 'INVR')
    THEN

        SELECT MAX(t.fdocno)
        INTO v_last_doc_no
        FROM dbo.tblinvoice t
        WHERE t.fcoid = p_strcoid
          AND t.fyear = p_stryear
          AND t.fbrid = p_strbrid
          AND t.fdoctype = p_strdoctype;

    

    ELSIF p_strdoctype IN
          ('PI', 'PR', 'SI', 'SR', 'ST', 'ADJ')
    THEN

        SELECT MAX(t.fdocno)
        INTO v_last_doc_no
        FROM dbo.tblstocktrans t
        WHERE t.fcoid = p_strcoid
          AND t.fyear = p_stryear
          AND t.fbrid = p_strbrid
          AND t.fdoctype = p_strdoctype;

    ELSE

        RAISE EXCEPTION
            'Invalid document type: %',
            p_strdoctype;

    END IF;

    ------------------------------------------------------------
    -- GET DOCUMENT NUMBER SETTINGS
    ------------------------------------------------------------

    SELECT
        d.fdocnoprefix,
        d.fseqnolen,
        d.fstartseqno
    INTO
        v_doc_no_prefix,
        v_seq_no_len,
        v_start_seq_no
    FROM dbo.tbldocumentno d
    WHERE d.fcoid = p_strcoid
      AND d.fyear = p_stryear
      AND d.fbrid = p_strbrid
      AND d.fdoctype = p_strdoctype
    LIMIT 1;

    ------------------------------------------------------------
    -- VALIDATE DOCUMENT CONFIGURATION
    ------------------------------------------------------------

    IF NOT FOUND
       OR v_doc_no_prefix IS NULL
       OR v_seq_no_len IS NULL
       OR v_start_seq_no IS NULL
    THEN

        RAISE EXCEPTION
            'Document configuration not found or incomplete. Company: %, Year: %, Branch: %, Type: %',
            p_strcoid,
            p_stryear,
            p_strbrid,
            p_strdoctype;

    END IF;

    ------------------------------------------------------------
    -- GENERATE FIRST DOCUMENT NUMBER
    ------------------------------------------------------------

    IF v_last_doc_no IS NULL THEN

        v_next_doc_no :=
            v_doc_no_prefix ||
            LPAD(
                TRIM(v_start_seq_no),
                v_seq_no_len,
                '0'
            );

    ------------------------------------------------------------
    -- GENERATE NEXT DOCUMENT NUMBER
    ------------------------------------------------------------

    ELSE

        IF v_last_doc_no NOT LIKE v_doc_no_prefix || '%' THEN

            RAISE EXCEPTION
                'Invalid document number %. Expected prefix %',
                v_last_doc_no,
                v_doc_no_prefix;

        END IF;

        v_next_seq_no :=
            SUBSTRING(
                v_last_doc_no
                FROM LENGTH(v_doc_no_prefix) + 1
            )::BIGINT + 1;

        v_next_doc_no :=
            v_doc_no_prefix ||
            LPAD(
                v_next_seq_no::VARCHAR,
                v_seq_no_len,
                '0'
            );

    END IF;

    ------------------------------------------------------------
    -- RETURN DOCUMENT NUMBER AND ACTUAL LENGTH
    ------------------------------------------------------------

    fdocno := v_next_doc_no;
    fdocnolen := LENGTH(v_next_doc_no);

    RETURN NEXT;

END;
$function$;


COMMIT;

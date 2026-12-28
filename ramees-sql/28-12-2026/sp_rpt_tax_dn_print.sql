-- PROCEDURE: dbo.sp_rpt_tax_dn_print  (Debit Note print, old rptTaxDNPrint)
--
-- CALL it in a transaction, then FETCH ALL from the cursor named in p_result.
-- p_str_filter is concatenated into the query: build it on the server only, from validated values.
--
-- The converted procedure could not run on this database (tbl_fin_trans / f_co_id style
-- names do not exist). Parameters, temp-table flow and output are the same; corrected:
--   tbl_fin_trans -> dbo.tblfintrans, f_xxx_yyy -> fxxxyyy, f_s_user_date -> fcuserdate
--   buyer        : the debit account, from tblaccountcs (else tblaccount)
--   country      : tblcustsupcountry
--   seller       : name / VAT No. from tblcompany, address / licence / category from tblbranch
--   QR           : the stored ZATCA QR, else dbo.getqrdetails
--   Hijri dates  : dbo.fn_gregorian_to_hijri

CREATE OR REPLACE PROCEDURE dbo.sp_rpt_tax_dn_print
(
    IN p_str_doc_type VARCHAR(5),
    IN p_str_filter TEXT,
    INOUT p_result REFCURSOR DEFAULT 'rpt_tax_dn_print_cursor'
)
LANGUAGE plpgsql
AS $$
BEGIN

    DROP TABLE IF EXISTS "#tblfintrans";
    DROP TABLE IF EXISTS "#tblrptqrdetails";

    CREATE TEMP TABLE "#tblfintrans"
    (
        fcoid VARCHAR(3),
        fyear VARCHAR(4),
        fbrid VARCHAR(3),
        fdoctype VARCHAR(5),
        fdocno VARCHAR(15),
        fslno SMALLINT,
        fdate TIMESTAMP,
        faccountid VARCHAR(12),
        ftaxableamt NUMERIC(18,2),
        fvatper NUMERIC(18,2),
        fvatamt NUMERIC(18,2),
        fdebit NUMERIC(18,2),
        fdescription VARCHAR(100),
        fnote VARCHAR(800),
        fcuserid VARCHAR(30),
        fsuserdate TIMESTAMP,
        fqrtotbillingamt NUMERIC(18,2) DEFAULT 0,
        fqrtotscvatamt NUMERIC(18,2) DEFAULT 0,
        ftaxableamt0per NUMERIC(18,2) DEFAULT 0,
        ftaxableamt15per NUMERIC(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    CREATE TEMP TABLE "#tblrptqrdetails"
    (
        fcoid VARCHAR(3) NOT NULL,
        fdocno VARCHAR(15),
        fvatamt NUMERIC(18,2) DEFAULT 0,
        fdebit NUMERIC(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    EXECUTE
        'INSERT INTO "#tblfintrans"
        (
            fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdate, faccountid,
            ftaxableamt, fvatper, fvatamt, fdebit, fdescription, fnote,
            fcuserid, fsuserdate
        )
        SELECT
            fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdate, faccountid,
            COALESCE(ftaxableamt, 0),
            COALESCE(fvatper, 0),
            COALESCE(fvatamt, 0),
            COALESCE(fdebit, 0),
            fdescription, fnote, fcuserid, fcuserdate
        FROM dbo.tblfintrans
        WHERE ' || p_str_filter;

    -- VAT percentage-wise taxable amounts
    UPDATE "#tblfintrans" SET ftaxableamt0per = ftaxableamt WHERE fvatper = 0;
    UPDATE "#tblfintrans" SET ftaxableamt15per = ftaxableamt WHERE fvatper = 15;

    -- QR code totals
    INSERT INTO "#tblrptqrdetails" (fcoid, fdocno, fvatamt, fdebit)
    SELECT fcoid, fdocno, SUM(fvatamt), SUM(fdebit)
      FROM "#tblfintrans"
     GROUP BY fcoid, fdocno;

    UPDATE "#tblfintrans" a
       SET fqrtotbillingamt = q.fdebit,
           fqrtotscvatamt = q.fvatamt
      FROM "#tblrptqrdetails" q
     WHERE a.fcoid = q.fcoid
       AND a.fdocno = q.fdocno;

    OPEN p_result FOR

    SELECT
        a.fcoid,
        a.fbrid,
        d.fbrname,
        a.fdocno,
        a.fslno,
        a.faccountid,
        a.fdescription,
        a.fnote,
        a.fcuserid AS fsuserid,
        a.ftaxableamt,
        a.ftaxableamt0per,
        a.ftaxableamt15per,
        a.fvatper,
        a.fvatamt,
        a.fdebit,

        TO_CHAR(a.fdate, 'YYYY-MM-DD') AS fdate,
        TO_CHAR(a.fsuserdate, 'YYYY-MM-DD HH24:MI:SS') AS fsuserdate,
        dbo.fn_gregorian_to_hijri(a.fdate) AS fdate_h,
        dbo.fn_gregorian_to_hijri(a.fsuserdate) || ' ' ||
            TO_CHAR(a.fsuserdate, 'HH24:MI:SS') AS fsuserdate_h,

        -- buyer
        COALESCE(NULLIF(cs.fcsaccountname, ''), b.faccountname) AS faccountname,
        COALESCE(NULLIF(cs.faccountname_ar, ''), b.faccountname_ar) AS faccountname_a,
        cs.fbuildingno AS fcustbuildingno,
        cs.fstreetname AS fcuststreetname,
        cs.fdistrict AS fcustdistrict,
        cs.fcity AS fcustcity,
        cs.fpostalcode AS fcustpostalcode,
        cs.fadditionalno AS fcustadditionalno,
        cs.fcrno AS fcustcrno,
        cs.fstreetname_ar AS fcuststreetname_a,
        cs.fdistrict_ar AS fcustdistrict_a,
        cs.fcity_ar AS fcustcity_a,
        cn.fcountryname AS fcustcountryname,
        cn.fcountryname_a AS fcustcountryname_a,
        cs.fvatno,

        -- seller
        e.fconame,
        e.fconame_ar AS fconame_a,
        e.fcovatno,
        d.fbuildingno,
        d.fstreetname,
        d.fdistrict,
        d.fcity,
        d.fcountry,
        d.fpostalcode,
        d.fadditionalno,
        d.fcrno,
        d.fbuildingno_ar AS fbuildingno_a,
        d.fstreetname_ar AS fstreetname_a,
        d.fdistrict_ar AS fdistrict_a,
        d.fcity_ar AS fcity_a,
        d.fcountry_ar AS fcountry_a,
        d.fpostalcode_ar AS fpostalcode_a,
        d.fadditionalno_ar AS fadditionalno_a,
        d.fcrno_ar AS fcrno_a,
        e.fcovatno_ar AS fcovatno_a,
        d.fbrphone,
        d.flicenseno AS ftourismlicenseno,
        d.flicenseno_ar AS ftourismlicenseno_a,
        d.flicensecategory AS fcategory,
        d.flicensecategory_ar AS fcategory_a,

        CASE
            WHEN COALESCE(g.fqrcode, '') <> '' THEN g.fqrcode
            ELSE dbo.getqrdetails(
                a.fcoid,
                COALESCE(NULLIF(e.fconame_qr, ''), e.fconame),
                e.fcovatno,
                TO_CHAR(a.fsuserdate, 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                a.fqrtotbillingamt,
                a.fqrtotscvatamt
            )
        END AS fqrdetails

    FROM "#tblfintrans" a

    LEFT JOIN dbo.tblaccount b
        ON a.fcoid = b.fcoid
       AND a.faccountid = b.faccountid

    LEFT JOIN dbo.tblaccountcs cs
        ON a.fcoid = cs.fcoid
       AND a.faccountid = cs.fcsaccountid

    LEFT JOIN dbo.tblbranch d
        ON a.fcoid = d.fcoid
       AND a.fbrid = d.fbrid

    LEFT JOIN dbo.tblcompany e
        ON a.fcoid = e.fcoid

    LEFT JOIN dbo.tblcustsupcountry cn
        ON cs.fcoid = cn.fcoid
       AND cs.fcountryid = cn.fcountryid

    -- one QR row only, so a document with several history rows does not repeat its lines
    LEFT JOIN LATERAL
    (
        SELECT z.fqrcode
          FROM dbo.tblzatcafilehistory z
         WHERE z.fcoid = a.fcoid
           AND z.fyear::text = a.fyear
           AND z.fbrid = a.fbrid
           AND z.fdoctype = a.fdoctype
           AND z.fdocno = a.fdocno
           AND z.fintsequenceno <> 0
         ORDER BY z.fintsequenceno DESC
         LIMIT 1
    ) g ON TRUE

    ORDER BY a.fslno;

END;
$$;

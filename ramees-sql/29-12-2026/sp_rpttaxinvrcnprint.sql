-- Invoice and Credit Note print: Invoice Issue Time showed 00:00:00.
-- Cause: finvdatetime was MAX(fdate), and tblinvoice.fdate is a "date" (no time).
-- Fix: fdate + time of fcuserdate (when the document was first saved), as used for ZATCA.
-- Documents saved while fcuserdate was still a "date" keep 00:00:00: their time was never stored.
-- Needs 28-12-2026/tblinvoice_audit_timestamp.sql first. Run the whole file. Safe to run again.

CREATE OR REPLACE PROCEDURE dbo.sp_rpttaxinvrcnprint(IN p_strfilter character varying, INOUT p_cursor refcursor DEFAULT 'rpt_cursor'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    DROP TABLE IF EXISTS "#tblinvrcnprint";

    -- p_strfilter is concatenated into the SQL: build it in trusted application code only
    EXECUTE '
        CREATE TEMP TABLE "#tblinvrcnprint" ON COMMIT DROP AS
        SELECT
            fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdate,
            fcustomerid, freference, fpaymentterms, fdescription, funit,
            fvatper, fvatamt, famtexvat, famtinvat,
            ftotamtexvat, ftotvatamt, fnote, fcuserid, fbussinesstype,
            fcuserdate,
            COALESCE(ftotamtexvat, 0) - COALESCE(fdiscamt, 0) AS fnetamtexvat,
            COALESCE(ftotamtinvat, 0) - COALESCE(fdiscamt, 0) AS fnetamtinvat
        FROM dbo.tblinvoice
        WHERE ' || p_strfilter;

    OPEN p_cursor FOR

    WITH inv AS (
        SELECT
            t.*,
            -- document totals for the QR code
            -- issue time: document date + the time the document was first saved
            t.fdate + COALESCE((MIN(t.fcuserdate) OVER w)::time, TIME '00:00') AS finvdatetime,
            MAX(t.ftotvatamt)   OVER w AS ftotscvatamt,
            MAX(t.fnetamtinvat) OVER w AS ftotbillingamt
        FROM "#tblinvrcnprint" t
        WINDOW w AS (PARTITION BY t.fcoid, t.fdocno)
    )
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
        a.ftotamtexvat AS fsubtotamt,
        a.fnetamtexvat AS fnetdocamtwovat,
        a.famtinvat AS finvamtinclvat,
        a.fnetamtinvat AS fnetamt,
        a.fnote,

        -- Customer details
        COALESCE(NULLIF(b.faccountname, ''), cs.fcsaccountname) AS faccountname,
        COALESCE(NULLIF(b.faccountname_ar, ''), cs.faccountname_ar) AS faccountname_a,
        -- Business type (B2B / B2C) as saved on the invoice
        a.fbussinesstype,

        COALESCE(cs.fbuildingno, '') || ' , ' || COALESCE(cs.fstreetname, '') AS faddress1,
        cs.fvatno,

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

        -- Company and branch details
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

        -- Bank details
        cb.fbankname,
        cb.fbankbranch,
        cb.fbankaccountno,
        cb.fbankiban AS fibanno,
        cb.fbankswiftcode AS fswiftcode,
        cb.fbankaccountname AS fbeneficiaryname,

        c.fbraddress1 AS fcoaddress1,
        c.fbraddress1_ar AS fcoaddress1_a,

        cs.fcountryid AS fcustcountryid,
        cn.fcountryname AS fcustcountryname,
        cn.fcountryname_a AS fcustcountryname_a,

        a.famtexvat AS ftaxableamt,

        c.flicenseno AS ftourismlicenseno,
        c.flicenseno_ar AS ftourismlicenseno_a,
        c.flicensecategory AS fcategory,
        c.flicensecategory_ar AS fcategory_a,

        -- Header address lines
        COALESCE(c.fbuildingno,'') || ' , ' || COALESCE(c.fstreetname,'') AS fcombinedaddress1,
        'Postal Code : ' || COALESCE(c.fpostalcode,'') || ' , ' ||
            COALESCE(c.fdistrict,'') || ' , ' || COALESCE(c.fcity,'') AS fcombinedaddress2,
        'VAT Number : ' || COALESCE(e.fcovatno,'') AS fcombinedaddress3,
        COALESCE(c.fcountry,'') || ' - CR No. : ' || COALESCE(c.fcrno,'') AS fcombinedaddress4,
        COALESCE(c.fbuildingno_ar,'') || ' , ' || COALESCE(c.fstreetname_ar,'') AS fcombinedaddress1_a,
        COALESCE(c.fcity_ar,'') || ' , ' || COALESCE(c.fdistrict_ar,'') ||
            ' ,  رمز بريدي : ' || COALESCE(c.fpostalcode_ar,'') AS fcombinedaddress2_a,
        COALESCE(e.fcovatno_ar, e.fcovatno, '') || ' : رقم الضريبة' AS fcombinedaddress3_a,
        COALESCE(c.fcountry_ar,'') || ' - سجل تجاري  : ' || COALESCE(c.fcrno_ar,'') AS fcombinedaddress4_a,

        -- Other columns the invoice print returns
        dbo.fn_gregorian_to_hijri(a.fdate) AS fdate_ar,
        dbo.fn_gregorian_to_hijri(a.finvdatetime) || ' ' ||
            TO_CHAR(a.finvdatetime, 'HH24:MI:SS') AS finvdatetime_ar,
        a.fcuserid,
        a.fnetamtinvat,
        CASE WHEN COALESCE(a.fvatper, 0) = 0 THEN COALESCE(a.famtexvat, 0) ELSE 0 END AS ftaxableamt0per,
        CASE WHEN a.fvatper = 15 THEN COALESCE(a.famtexvat, 0) ELSE 0 END AS ftaxableamt15per,

        -- QR: use the stored ZATCA QR if there is one, else generate it
        COALESCE(
            NULLIF(z.fqrcode, ''),
            dbo.getqrdetails(
                a.fcoid,
                COALESCE(e.fconame_qr, e.fconame),
                e.fcovatno,
                TO_CHAR(a.finvdatetime, 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                a.ftotbillingamt,
                a.ftotscvatamt
            )
        ) AS finvqrdetails

    FROM inv a

    LEFT JOIN dbo.tblaccount b
        ON a.fcoid = b.fcoid
       AND a.fcustomerid = b.faccountid

    LEFT JOIN dbo.tblaccountcs cs
        ON a.fcoid = cs.fcoid
       AND a.fcustomerid = cs.fcsaccountid

    LEFT JOIN dbo.tblcustsupcountry cn
        ON cs.fcountryid = cn.fcountryid

    LEFT JOIN dbo.tblbranch c
        ON a.fcoid = c.fcoid
       AND a.fbrid = c.fbrid

    LEFT JOIN dbo.tblcompany e
        ON a.fcoid = e.fcoid

    -- one bank only, so invoice lines are not repeated
    LEFT JOIN LATERAL (
        SELECT x.*
        FROM dbo.tblcompanybank x
        WHERE x.fcoid = a.fcoid
        ORDER BY x.fbankiban
        LIMIT 1
    ) cb ON TRUE

    -- latest ZATCA history row only, so invoice lines are not repeated
    LEFT JOIN LATERAL (
        SELECT h.fqrcode
        FROM dbo.tblzatcafilehistory h
        WHERE h.fcoid = a.fcoid
          AND h.fyear::TEXT = a.fyear::TEXT
          AND h.fdoctype = a.fdoctype
          AND h.fdocno = a.fdocno
          AND h.fintsequenceno <> 0
        ORDER BY h.fintsequenceno DESC
        LIMIT 1
    ) z ON TRUE

    ORDER BY
        a.fdocno,
        a.fslno;

END;
$procedure$;

ALTER PROCEDURE dbo.sp_rpttaxinvrcnprint(character varying, refcursor)
    OWNER TO postgres;

/* Test (run all together in one transaction). Use fdoctype = 'INVR' for a credit note.
BEGIN;
CALL dbo.sp_rpttaxinvrcnprint('fcoid=''01'' AND fbrid=''01'' AND fdoctype=''INV'' AND fdocno=''22-2''');
FETCH ALL FROM rpt_cursor;
COMMIT;
*/

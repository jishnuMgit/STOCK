-- ZATCA data procedures for INV (finance invoice) and INVR (refund credit note), both in dbo.tblinvoice.
-- Web versions of SP_frmZATCAINV / SP_frmZATCARCN; the column names are the ones the VB code reads.
-- tblinvoice has no quantity column: every line is 1 PCE at its amount excluding VAT.

ALTER TABLE dbo.tblinvoice ADD COLUMN IF NOT EXISTS fzatcacleared boolean DEFAULT false;

-- Both signatures are dropped first: a second overload would make the backend CALL ambiguous.
DROP PROCEDURE IF EXISTS dbo.sp_pagezatcainv(character varying, character varying, character varying, character varying, character varying, refcursor);
DROP PROCEDURE IF EXISTS dbo.sp_pagezatcainv(character varying, smallint, character varying, character varying, character varying, refcursor);
DROP PROCEDURE IF EXISTS dbo.sp_pagezatcarcn(character varying, character varying, character varying, character varying, character varying, refcursor);
DROP PROCEDURE IF EXISTS dbo.sp_pagezatcarcn(character varying, smallint, character varying, character varying, character varying, refcursor);

-- =====================================================================
-- INV
-- =====================================================================
CREATE OR REPLACE PROCEDURE dbo.sp_pagezatcainv(
    IN p_gstrcoid character varying,
    IN p_gintyear smallint,
    IN p_strbrid character varying,
    IN p_strinvtype character varying,
    IN p_strinvno character varying,
    INOUT p_result refcursor DEFAULT 'zatcainv_cursor'::refcursor)
LANGUAGE plpgsql
AS $BODY$
BEGIN

    -- the stored VAT is not recalculated after a discount, so ZATCA would get wrong totals
    IF EXISTS (
        SELECT 1 FROM dbo.tblinvoice
        WHERE fcoid = p_gstrcoid AND fyear::varchar = p_gintyear::varchar AND fbrid = p_strbrid
          AND fdoctype = p_strinvtype AND fdocno = p_strinvno
          AND COALESCE(fdiscamt, 0) <> 0
    ) THEN
        RAISE EXCEPTION 'Invoice % has a document discount, which is not supported for ZATCA yet', p_strinvno;
    END IF;

    OPEN p_result FOR
    WITH l AS (
        SELECT
            a.fcoid, a.fbrid, a.fdocno, a.fslno, a.fdate, a.fcuserdate, a.fcustomerid,
            COALESCE(a.famtexvat, 0) AS excl,
            COALESCE(a.fvatamt, 0) AS vat,
            COALESCE(a.fvatper, 0) AS vatper
        FROM dbo.tblinvoice a
        WHERE a.fcoid = p_gstrcoid
          AND a.fyear::varchar = p_gintyear::varchar
          AND a.fbrid = p_strbrid
          AND a.fdoctype = p_strinvtype
          AND a.fdocno = p_strinvno
          AND COALESCE(a.fzatcacleared, false) = false
    ),
    d AS (
        SELECT
            l.*,
            SUM(excl) OVER () AS totexcl,
            SUM(vat) OVER () AS totvat,
            SUM(excl) FILTER (WHERE vat <> 0) OVER () AS stdamt,
            SUM(excl) FILTER (WHERE vat = 0) OVER () AS zeroamt
        FROM l
    )
    SELECT
        d.fdocno AS finvno,
        d.fslno AS finvslno,
        TO_CHAR(d.fdate, 'YYYY-MM-DD') AS finvdate,
        TO_CHAR(d.fcuserdate, 'HH24:MI:SS') AS finvtime,

        'reporting:1.0' AS fprofileid,
        '388' AS finvtypecode,
        CASE WHEN dbo.getbusinesstype(d.fcoid, d.fcustomerid) = 'B2C'
             THEN '0200000' ELSE '0100000' END AS finvtypecodename,
        'SAR' AS fcurrency,

        -- seller
        e.fconame,
        e.fcovatno,
        c.fcrno,
        c.fstreetname,
        c.fbuildingno,
        c.fdistrict,
        c.fcity,
        c.fpostalcode,
        c.fcountry,

        -- buyer
        cs.fcsaccountname AS fcustomername,
        cs.fvatno,
        cs.fstreetname AS fcuststreetname,
        cs.fbuildingno AS fcustbuildingno,
        cs.fdistrict AS fcustdistrict,
        cs.fcity AS fcustcity,
        cs.fpostalcode AS fcustpostalcode,
        cn.fcountryname AS fcustcountryname,

        30 AS fpaymentmeanscode,

        -- document level discount and charge (none)
        0 AS fchgindicator,
        '95' AS fdiscchgreasoncode,
        'Discount' AS fdiscchgreason,
        0 AS fdiscamt,
        0 AS fallowancechgindicator,
        'ADK' AS fallowancechgreasoncode,
        'Service Charge' AS fallowancechgreason,
        0 AS fchargetotalamount,
        'S' AS fallowancechargeid,
        15 AS fvatper,
        'VAT' AS ftaxschemeid,

        -- totals
        d.totexcl AS ftotlineextensionamount,
        d.totexcl AS ftotbillingamtwovat,
        d.totexcl + d.totvat AS ftotbillingamt,
        0 AS fallowancetotalamount,
        0 AS fprepaidamount,
        d.totvat AS ftotscvatamt,
        COALESCE(d.stdamt, 0) AS ftaxableamt,
        COALESCE(d.zeroamt, 0) AS fzeroratedamt,
        0 AS fzeroratedtax,
        0 AS fzeroratedvatper,
        'VATEX-SA-34-2' AS ftaxexemptioncode,
        'International transport of passengers' AS ftaxexemptionreason,

        -- line
        'PCE' AS funitcode,
        1 AS finvoicedqty,
        d.excl AS fbillingamtwovat,
        d.vat AS finvlinetaxamt,
        d.excl + d.vat AS finvlineroundingamt,
        CASE WHEN d.vat = 0 THEN 'Z' ELSE 'S' END AS fclassifiedtaxcategory,
        CASE WHEN d.vat = 0 THEN 0 ELSE 15 END AS fclassifiedvatper,

        dbo.getqrdetails(
            d.fcoid,
            COALESCE(e.fconame_qr, e.fconame),
            e.fcovatno,
            TO_CHAR(d.fdate, 'YYYY-MM-DD') || 'T' || TO_CHAR(d.fcuserdate, 'HH24:MI:SS') || 'Z',
            d.totexcl + d.totvat,
            d.totvat
        ) AS finvqrdetails

    FROM d
    LEFT JOIN dbo.tblaccountcs cs
        ON d.fcoid = cs.fcoid AND d.fcustomerid = cs.fcsaccountid
    LEFT JOIN dbo.tblcustsupcountry cn
        ON cs.fcoid = cn.fcoid AND cs.fcountryid = cn.fcountryid
    LEFT JOIN dbo.tblbranch c
        ON d.fcoid = c.fcoid AND d.fbrid = c.fbrid
    LEFT JOIN dbo.tblcompany e
        ON d.fcoid = e.fcoid
    ORDER BY d.fslno;

END;
$BODY$;

-- =====================================================================
-- INVR (refund credit note)
-- =====================================================================
CREATE OR REPLACE PROCEDURE dbo.sp_pagezatcarcn(
    IN p_gstrcoid character varying,
    IN p_gintyear smallint,
    IN p_strbrid character varying,
    IN p_strrcntype character varying,
    IN p_strrcnno character varying,
    INOUT p_result refcursor DEFAULT 'zatcarcn_cursor'::refcursor)
LANGUAGE plpgsql
AS $BODY$
BEGIN

    IF EXISTS (
        SELECT 1 FROM dbo.tblinvoice
        WHERE fcoid = p_gstrcoid AND fyear::varchar = p_gintyear::varchar AND fbrid = p_strbrid
          AND fdoctype = p_strrcntype AND fdocno = p_strrcnno
          AND COALESCE(fdiscamt, 0) <> 0
    ) THEN
        RAISE EXCEPTION 'Refund credit note % has a document discount, which is not supported for ZATCA yet', p_strrcnno;
    END IF;

    -- ZATCA needs the number of the invoice being refunded
    IF EXISTS (
        SELECT 1 FROM dbo.tblinvoice
        WHERE fcoid = p_gstrcoid AND fyear::varchar = p_gintyear::varchar AND fbrid = p_strbrid
          AND fdoctype = p_strrcntype AND fdocno = p_strrcnno
    ) AND NOT EXISTS (
        SELECT 1 FROM dbo.tblinvoice
        WHERE fcoid = p_gstrcoid AND fyear::varchar = p_gintyear::varchar AND fbrid = p_strbrid
          AND fdoctype = p_strrcntype AND fdocno = p_strrcnno
          AND NULLIF(TRIM(freference), '') IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Refund credit note % has no Reference (original invoice no.)', p_strrcnno;
    END IF;

    OPEN p_result FOR
    WITH l AS (
        SELECT
            a.fcoid, a.fbrid, a.fdocno, a.fslno, a.fdate, a.fcuserdate, a.fcustomerid,
            a.freference,
            COALESCE(a.famtexvat, 0) AS excl,
            COALESCE(a.fvatamt, 0) AS vat,
            COALESCE(a.fvatper, 0) AS vatper
        FROM dbo.tblinvoice a
        WHERE a.fcoid = p_gstrcoid
          AND a.fyear::varchar = p_gintyear::varchar
          AND a.fbrid = p_strbrid
          AND a.fdoctype = p_strrcntype
          AND a.fdocno = p_strrcnno
          AND COALESCE(a.fzatcacleared, false) = false
    ),
    d AS (
        SELECT
            l.*,
            MAX(NULLIF(TRIM(freference), '')) OVER () AS refno,
            SUM(excl) OVER () AS totexcl,
            SUM(vat) OVER () AS totvat,
            SUM(excl) FILTER (WHERE vat <> 0) OVER () AS stdamt,
            SUM(excl) FILTER (WHERE vat = 0) OVER () AS zeroamt
        FROM l
    )
    SELECT
        d.fdocno AS frcnno,
        d.fslno AS frcnslno,
        TO_CHAR(d.fdate, 'YYYY-MM-DD') AS frcndate,
        TO_CHAR(d.fcuserdate, 'HH24:MI:SS') AS frcntime,
        d.refno AS frefno,

        'reporting:1.0' AS fprofileid,
        '381' AS finvtypecode,
        CASE WHEN dbo.getbusinesstype(d.fcoid, d.fcustomerid) = 'B2C'
             THEN '0200000' ELSE '0100000' END AS finvtypecodename,
        'SAR' AS fcurrency,

        -- seller
        e.fconame,
        e.fcovatno,
        c.fcrno,
        c.fstreetname,
        c.fbuildingno,
        c.fdistrict,
        c.fcity,
        c.fpostalcode,
        c.fcountry,

        -- buyer
        cs.fcsaccountname AS fcustomername,
        cs.fvatno,
        cs.fstreetname AS fcuststreetname,
        cs.fbuildingno AS fcustbuildingno,
        cs.fdistrict AS fcustdistrict,
        cs.fcity AS fcustcity,
        cs.fpostalcode AS fcustpostalcode,
        cn.fcountryname AS fcustcountryname,

        30 AS fpaymentmeanscode,
        'CANCELLATION_OR_TERMINATION' AS finstructionnote,

        -- document level discount and charge (none)
        0 AS fchgindicator,
        '95' AS fdiscchgreasoncode,
        'Airline Cancellation Charge' AS fdiscchgreason,
        0 AS fdiscamt,
        'Z' AS fdiscchgreasonid,
        0 AS fdiscchgvatper,
        0 AS fallowancechgindicator,
        'ADK' AS fallowancechgreasoncode,
        'Service Charge' AS fallowancechgreason,
        0 AS fchargetotalamount,
        'S' AS fallowancechargeid,
        15 AS fvatper,
        'VAT' AS ftaxschemeid,

        -- totals
        d.totexcl AS ftotlineextensionamt,
        d.totexcl AS ftottaxexclusionamt,
        d.totexcl + d.totvat AS ftotbillingamt,
        0 AS fallowancetotalamount,
        0 AS fprepaidamount,
        d.totvat AS ftotscvatamt,
        COALESCE(d.stdamt, 0) AS ftaxableamt,
        COALESCE(d.zeroamt, 0) AS fzeroratedamt,
        0 AS fzeroratedtax,
        0 AS fzeroratedvatper,
        'VATEX-SA-34-2' AS ftaxexemptioncode,
        'International transport of passengers' AS ftaxexemptionreason,

        -- line
        'PCE' AS funitcode,
        1 AS finvoicedqty,
        d.excl AS fbillingamtwovat,
        d.vat AS finvlinetaxamt,
        d.excl + d.vat AS finvlineroundingamt,
        CASE WHEN d.vat = 0 THEN 'Z' ELSE 'S' END AS fclassifiedtaxcategory,
        CASE WHEN d.vat = 0 THEN 0 ELSE 15 END AS fclassifiedvatper,

        dbo.getqrdetails(
            d.fcoid,
            COALESCE(e.fconame_qr, e.fconame),
            e.fcovatno,
            TO_CHAR(d.fdate, 'YYYY-MM-DD') || 'T' || TO_CHAR(d.fcuserdate, 'HH24:MI:SS') || 'Z',
            d.totexcl + d.totvat,
            d.totvat
        ) AS frcnqrdetails

    FROM d
    LEFT JOIN dbo.tblaccountcs cs
        ON d.fcoid = cs.fcoid AND d.fcustomerid = cs.fcsaccountid
    LEFT JOIN dbo.tblcustsupcountry cn
        ON cs.fcoid = cn.fcoid AND cs.fcountryid = cn.fcountryid
    LEFT JOIN dbo.tblbranch c
        ON d.fcoid = c.fcoid AND d.fbrid = c.fbrid
    LEFT JOIN dbo.tblcompany e
        ON d.fcoid = e.fcoid
    ORDER BY d.fslno;

END;
$BODY$;

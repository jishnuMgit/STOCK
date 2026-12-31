-- INVR XML: the Billing Reference is the Sales Invoice being refunded (tblinvoice.fsino), not the free-text Reference.
CREATE OR REPLACE PROCEDURE dbo.sp_pagezatcarcn(IN p_gstrcoid character varying, IN p_gintyear smallint, IN p_strbrid character varying, IN p_strrcntype character varying, IN p_strrcnno character varying, INOUT p_result refcursor DEFAULT 'zatcarcn_cursor'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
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
          AND NULLIF(TRIM(fsino), '') IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Refund credit note % has no Sales Invoice No.', p_strrcnno;
    END IF;

    OPEN p_result FOR
    WITH l AS (
        SELECT
            a.fcoid, a.fbrid, a.fdocno, a.fslno, a.fdate, a.fcuserdate, a.fcustomerid,
            a.fsino,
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
            MAX(NULLIF(TRIM(fsino), '')) OVER () AS refno,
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
$procedure$;

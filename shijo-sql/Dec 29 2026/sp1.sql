-- dbo.sp_pagezatcadncn (DN / CN data for the ZATCA XML), corrected to the columns of
-- tblaccountcs, tblbranch, tblcompany and tblfintrans.
CREATE OR REPLACE PROCEDURE dbo.sp_pagezatcadncn(IN p_pstrcoid character varying, IN p_pstryear character varying, IN p_strbrid character varying, IN p_strdoctype character varying, IN p_strdocno character varying, INOUT p_result refcursor DEFAULT 'zatcadncn_cursor'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    DROP TABLE IF EXISTS pg_temp.tblrptsales;
    DROP TABLE IF EXISTS pg_temp.tblrptqrdetails;

    CREATE TEMP TABLE tblrptsales
    (
        fcoid varchar(3),
        fdoctype varchar(3),
        fdocno varchar(15),
        fslno smallint DEFAULT 0,
        fbrid varchar(3),
        fyear varchar(4),
        fdate timestamp,
        fpax varchar(500),
        finvrcndi varchar(1),
        fcustomerid varchar(12),
        fcustomertypeid varchar(4),
        ftranstype varchar(3),
        fagencycharge numeric(18,2) DEFAULT 0,
        fh_agencycharge numeric(18,2) DEFAULT 0,
        fbillingamt numeric(18,2) DEFAULT 0,
        fbillingamt_i numeric(18,2) DEFAULT 0,
        fagencycharge_i numeric(18,2) DEFAULT 0,
        fscvatamt_i numeric(18,2) DEFAULT 0,
        fbillingamtwovat numeric(18,2) DEFAULT 0,
        fscvatamt numeric(18,2) DEFAULT 0,
        fh_scvatamt numeric(18,2) DEFAULT 0,
        fvatper numeric(18,2) DEFAULT 0,
        fnontaxableamt numeric(18,2) DEFAULT 0,
        f_totnontaxableamt numeric(18,2) DEFAULT 0,
        ftotnontaxableamt numeric(18,2) DEFAULT 0,
        ftottaxableamt numeric(18,2) DEFAULT 0,
        ftotbillingamt numeric(18,2) DEFAULT 0,
        ftotagencycharge numeric(18,2) DEFAULT 0,
        ftotscvatamt numeric(18,2) DEFAULT 0,
        fchgindicator boolean DEFAULT false,
        fallowancechgindicator boolean DEFAULT false,
        fprofileid varchar(20),
        fublversionid varchar(20),
        finvtypecode varchar(20),
        finvtypecodename varchar(20),
        fallowancechgreasoncode varchar(5),
        fallowancechgreason varchar(50),
        fzeroratedvatper numeric(18,2) DEFAULT 0,
        fzeroratedtax numeric(18,2) DEFAULT 0,
        fzeroratedamt numeric(18,2) DEFAULT 0,
        fchargetotalamount numeric(18,2) DEFAULT 0,
        finvlinetaxamt numeric(18,2) DEFAULT 0,
        finvlineroundingamt numeric(18,2) DEFAULT 0,
        fdebit numeric(18,2) DEFAULT 0,
        fcredit numeric(18,2) DEFAULT 0,
        fzeroratedtaxcategory varchar(1),
        finstructionnote varchar(800),
        ftaxexemptioncode varchar(20),
        ftaxexemptionreason varchar(100),
        ftotbillingamtwovat numeric(18,2) DEFAULT 0,       
        fdiscamt numeric(18,2) DEFAULT 0,
        fdiscchgreason varchar(50),
        fdiscchgreasoncode varchar(5),
        fbillingrefid varchar(15),
        fallowancechargeid varchar(5),
        ftaxschemeid varchar(5),
        fcurrency varchar(5),
        funit varchar(5),
        finvoicedqty integer DEFAULT 0,
        fclassifiedtaxcategory varchar(5),
        fclassifiedvatper numeric(18,2) DEFAULT 0,
        fsalesinvoiceno varchar(15),
        finvrcntype varchar(5),
        finvrcnno varchar(15),
        finvrcndate timestamp,
        fcuserdate timestamp,
        fnote varchar(800),
        ftotbillingamt_i numeric(18,2) DEFAULT 0,
        ftotagencycharge_i numeric(18,2) DEFAULT 0,
        ftotscvatamt_i numeric(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    INSERT INTO tblrptsales
    (
        fcoid,
        fdoctype,
        fdocno,
        fslno,
        fbrid,
        fyear,
        fdate,
        fpax,
        fcustomerid,
        fbillingamtwovat,
        fdebit,
        fcredit,
        fscvatamt,
        fvatper,
        finvrcntype,
        finvrcnno,
        finvrcndate,
        fcuserdate,
        fnote,
        finvrcndi
    )
    SELECT
        fcoid,
        fdoctype,
        fdocno,
        fslno,
        fbrid,
        fyear,
        fdate,
        fdescription,
        faccountid,
        COALESCE(ftaxableamt, 0),
        fdebit,
        fcredit,
        COALESCE(fvatamt, 0),
        fvatper,
        finvrcntype,
        finvrcnno,
        finvrcndate,
        fcuserdate,
        fnote,
        'D'
    FROM dbo.tblfintrans
    WHERE fcoid = p_pstrcoid
      AND fyear = p_pstryear
      AND fbrid = p_strbrid
      AND fdoctype = p_strdoctype
      AND fdocno = p_strdocno
      AND COALESCE(fzatcacleared, false) = false
      AND forigin = 'UI';

    UPDATE tblrptsales
    SET fvatper = 15
    WHERE COALESCE(fvatper, 0) = 0;

    UPDATE tblrptsales
    SET fbillingamt = fdebit
    WHERE fdoctype = 'DN';

    UPDATE tblrptsales
    SET fbillingamt = fcredit
    WHERE fdoctype = 'CN';

    UPDATE tblrptsales
    SET fcustomertypeid = dbo.getbusinesstype(fcoid, fcustomerid);

    UPDATE tblrptsales
    SET
        fbillingamt_i = 0,
        fagencycharge_i = 0,
        fscvatamt_i = 0;

    UPDATE tblrptsales
    SET
        fbillingamt_i = fbillingamt,
        fagencycharge_i = fagencycharge,
        fscvatamt_i = fscvatamt
    WHERE finvrcndi = 'I';

    -- QR code summary

    CREATE TEMP TABLE tblrptqrdetails
    (
        fcoid varchar(3),
        fdocno varchar(15),
        fcuserdate timestamp,
        fbillingamt_i numeric(18,2) DEFAULT 0,
        fagencycharge_i numeric(18,2) DEFAULT 0,
        fscvatamt_i numeric(18,2) DEFAULT 0,
        fscvatamt numeric(18,2) DEFAULT 0,
        fbillingamt numeric(18,2) DEFAULT 0,
        fbillingamtwovat numeric(18,2) DEFAULT 0,
        fchargetotalamount numeric(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    INSERT INTO tblrptqrdetails
    (
        fcoid,
        fdocno,
        fcuserdate,
        fscvatamt,
        fbillingamt,
        fbillingamtwovat,
        fchargetotalamount,
        fagencycharge_i,
        fscvatamt_i,
        fbillingamt_i
    )
    SELECT
        fcoid,
        fdocno,
        MAX(fcuserdate),
        SUM(fscvatamt),
        SUM(fbillingamt),
        SUM(fbillingamt) - SUM(fscvatamt),
        SUM(fagencycharge),
        SUM(fagencycharge_i),
        SUM(fscvatamt_i),
        SUM(fbillingamt_i)
    FROM tblrptsales
    GROUP BY fcoid, fdocno;

    UPDATE tblrptsales a
    SET
        ftotbillingamt = q.fbillingamt,
        ftotscvatamt = q.fscvatamt,
        ftotbillingamtwovat = q.fbillingamtwovat,
        fchargetotalamount = q.fchargetotalamount,
        ftotagencycharge = q.fchargetotalamount,
        ftottaxableamt = q.fbillingamtwovat,
        ftotagencycharge_i = q.fagencycharge_i,
        ftotscvatamt_i = q.fscvatamt_i,
        ftotbillingamt_i = q.fbillingamt_i
    FROM tblrptqrdetails q
    WHERE a.fcoid = q.fcoid
      AND a.fdocno = q.fdocno;

    -- ZATCA invoice information

    UPDATE tblrptsales SET fprofileid = 'reporting:1.0';
    UPDATE tblrptsales SET fublversionid = '2.1';

    UPDATE tblrptsales
    SET finvtypecode = '381'
    WHERE fdoctype = 'CN';

    UPDATE tblrptsales
    SET finvtypecode = '383'
    WHERE fdoctype = 'DN';

    UPDATE tblrptsales
    SET finvtypecodename = '0100000'
    WHERE fcustomertypeid = 'B2B';

    UPDATE tblrptsales
    SET finvtypecodename = '0200000'
    WHERE fcustomertypeid = 'B2C';

    UPDATE tblrptsales SET fchgindicator = false;

    UPDATE tblrptsales
    SET fallowancechgindicator = true
    WHERE finvrcndi = 'I';

    UPDATE tblrptsales
    SET fallowancechgindicator = false
    WHERE finvrcndi = 'D';

    UPDATE tblrptsales
    SET
        ftaxexemptioncode = 'VATEX-SA-34-2',
        ftaxexemptionreason = 'International transport of passengers',
        fzeroratedvatper = 0,
        fzeroratedtax = 0,
        fzeroratedtaxcategory = 'Z'
    WHERE finvrcndi = 'I';

    UPDATE tblrptsales
    SET
        fallowancechgreasoncode = 'ADK',
        fallowancechgreason = 'Service Charge',
        fdiscchgreasoncode = '95',
        fdiscchgreason = 'Discount',
        fallowancechargeid = 'S',
        ftaxschemeid = 'VAT',
        fcurrency = 'SAR',
        funit = 'PCE',
        finvoicedqty = 1,
        fbillingrefid = '12',
        finstructionnote = CASE WHEN fdoctype = 'DN' THEN 'DEBIT NOTE' ELSE 'CREDIT NOTE' END;

    UPDATE tblrptsales
    SET fclassifiedtaxcategory = 'S'
    WHERE finvrcndi = 'D';

    UPDATE tblrptsales
    SET fclassifiedtaxcategory = 'Z'
    WHERE finvrcndi = 'I';

    UPDATE tblrptsales
    SET fclassifiedvatper = 15
    WHERE finvrcndi = 'D';

    UPDATE tblrptsales
    SET fclassifiedvatper = 0
    WHERE finvrcndi = 'I';

    UPDATE tblrptsales
    SET finvlineroundingamt =
        fbillingamt - fagencycharge - COALESCE(fscvatamt, 0)
    WHERE finvrcndi = 'I';

    UPDATE tblrptsales
    SET finvlineroundingamt = fbillingamt
    WHERE finvrcndi = 'D';

    UPDATE tblrptsales
    SET fzeroratedamt = 0
    WHERE finvrcndi = 'D';

    UPDATE tblrptsales
    SET fzeroratedamt =
        ftotbillingamt_i - ftotagencycharge_i - ftotscvatamt_i;

    UPDATE tblrptsales
    SET finvlinetaxamt = fscvatamt
    WHERE finvrcndi = 'D';

    -- Final result

    OPEN p_result FOR
    SELECT
        a.fcoid,
        a.fdoctype,
        a.fdocno,
        a.fslno,
        a.fbrid,
        a.finvrcndi,
        a.fyear,
        a.fpax,
        e.fcovatno,
        b.fvatno,
        a.finvrcntype,
        a.fcustomerid,
        a.fcustomertypeid,
        a.ftranstype,
        a.fagencycharge,
        a.fbillingamt,
        a.fbillingamtwovat,
        a.fscvatamt,
        a.fvatper,
        a.fnontaxableamt,
        a.ftotnontaxableamt,
        a.ftottaxableamt,

        TO_CHAR(a.fdate, 'YYYY-MM-DD') AS fdate,
        TO_CHAR(a.fcuserdate, 'YYYY-MM-DD') AS fsuserdate,
        TO_CHAR(a.fcuserdate, 'HH24:MI:SS') AS fsuserdatetime,

        b.fcsaccountname,
        b.faccountname_ar,
   

        b.fbuildingno AS fcustbuildingno,
        b.fstreetname AS fcuststreetname,
        b.fdistrict AS fcustdistrict,
        b.fcity AS fcustcity,
        b.fpostalcode AS fcustpostalcode,
        b.fadditionalno AS fcustadditionalno,
        b.fcrno AS fcustcrno,

        b.fpostalcode_ar AS fcustpostalcode_a,
        b.fadditionalno_ar AS fcustadditionalno_a,
        b.fcrno_ar AS fcustcrno_a,

        e.fconame,
        e.fconame_ar, 
        e.fcovatno_ar,

        c.fbrname,

        -- seller address and CR number (the branch of the document)
        c.fcrno,
        c.fstreetname,
        c.fbuildingno,
        c.fdistrict,
        c.fcity,
        c.fpostalcode,
        c.fcountry,

        dbo.getqrdetails(
            a.fcoid,
            COALESCE(NULLIF(e.fconame_qr, ''), e.fconame),
            e.fcovatno,
            TO_CHAR(a.fcuserdate, 'YYYY-MM-DD HH24:MI:SS'),
            a.ftotbillingamt,
            a.ftotscvatamt
        ) AS fqrdetails,

        a.fprofileid,
        a.fublversionid,
        a.finvtypecode,
        a.finvtypecodename,
        a.finvtypecodename AS finvtypecodename2,

        CASE WHEN a.fchgindicator = false THEN 0 ELSE 1 END AS fchgindicator,

        a.ftaxexemptioncode,
        a.ftaxexemptionreason,
        a.fzeroratedvatper,

        CASE WHEN a.fallowancechgindicator = false THEN 0 ELSE 1 END AS fallowancechgindicator,

        a.fzeroratedtax,
        a.fzeroratedtaxcategory,
        a.fallowancechgreasoncode,
        a.fallowancechgreason,
        a.finvlineroundingamt,
        a.fdiscamt,
        a.fdiscchgreason,
        a.fdiscchgreasoncode,
        a.fallowancechargeid,
        a.ftaxschemeid,
        a.fcurrency,
        a.finvoicedqty,
        a.funit,
        a.finvlinetaxamt,

        -- tblaccountcs has no additional street name
        NULL::varchar AS fcustadditionalstreetname,
        NULL::varchar AS fcustadditionalstreetname_a,

        f.fcountryname_a as fcustcountryname_a,
        f.fcountryname as fcustcountryname,
        b.fcsaccountname AS fcustomername,

        10 AS fpaymentmeanscode,
  
        a.ftotbillingamtwovat,
        a.ftotscvatamt,
        a.ftotbillingamt,

        0 AS fallowancetotalamount,
        0 AS fprepaidamount,

        a.ftaxexemptioncode,
        a.ftaxexemptionreason,
        a.fchargetotalamount,

        a.ftotbillingamt - a.ftotscvatamt - a.fchargetotalamount
            AS flineextensionamount,

        a.fclassifiedtaxcategory,
        a.fclassifiedvatper,
        a.fzeroratedamt,
        a.finstructionnote,
        a.finvrcnno,

        CASE
            WHEN COALESCE(NULLIF(TRIM(b.fstreetname_ar), ''), '') <> ''
                THEN b.fstreetname_ar
            ELSE 'NOT SPECIFIED'
        END AS fcuststreetname_a,

        CASE
            WHEN COALESCE(NULLIF(TRIM(b.fbuildingno_ar), ''), '') <> ''
                THEN b.fbuildingno_ar
            ELSE '0000'
        END AS fcustbuildingno_a,

        CASE
            WHEN COALESCE(NULLIF(TRIM(b.fcity_ar), ''), '') <> ''
                THEN b.fcity_ar
            ELSE 'NOT SPECIFIED'
        END AS fcustcity_a,

        CASE
            WHEN COALESCE(NULLIF(TRIM(b.fdistrict_ar), ''), '') <> ''
                THEN b.fdistrict_ar
            ELSE 'NOT SPECIFIED'
        END AS fcustdistrict_a

    FROM tblrptsales a
    LEFT JOIN dbo.tblaccountcs b
        ON a.fcoid = b.fcoid
       AND a.fcustomerid = b.fcsaccountid	

    LEFT JOIN dbo.tblbranch c
        ON a.fcoid = c.fcoid
       AND a.fbrid = c.fbrid

    LEFT JOIN dbo.tblcompany e
        ON a.fcoid = e.fcoid

    LEFT JOIN dbo.tblcustsupcountry f
        ON a.fcoid = f.fcoid     
      AND b.fcountryid = f.fcountryid

    ORDER BY a.fslno;

END;
$procedure$;

ALTER PROCEDURE dbo.sp_pagezatcadncn(character varying, character varying, character varying, character varying, character varying, refcursor)
    OWNER TO postgres;

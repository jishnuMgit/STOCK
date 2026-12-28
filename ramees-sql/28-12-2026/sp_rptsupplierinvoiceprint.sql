-- PROCEDURE: dbo.sp_rptsupplierinvoiceprint  (Supplier Invoice print, old rptSupplierInvoicePrint)
--
-- CALL it in a transaction, then FETCH ALL from the cursor named in p_result.
-- It was a function before; that one is dropped first (a CALL could otherwise resolve to it).
--
-- The first version used column / table names that do not exist, so it failed with
-- "column a.fdebitaccountid does not exist". Signature, cursor name and output names are
-- unchanged; only the sources are corrected:
--   tblsupplierinvoice
--     fdebitaccountid -> fcreditdebitaccountid     famountexclvat  -> famtexvat
--     famountinclvat  -> famtinvat                 finvdescription -> fnote
--     fsupplierdate   -> fsupplierinvdate          fnetdocamtwovat -> ftotamtexvat
--     fnetvatamt      -> ftotvatamt                fnetdocamt      -> ftotamtinamt
--     fcashsupplierid -> fmisccsaccountid          fmiscsupplier   -> fmisccs
--     fsuserid/fsuserdate -> fcuserid/fcuserdate   ftype: from fmisccs (C / R)
--   misc. supplier : tblaccountmisccs (the table the screen saves from)
--   supplier name  : tblaccountcs.fcsaccountname
--   branch         : the *_a columns are *_ar, ftelephone -> fbrphone,
--                    ftourismlicenseno -> flicenseno, fcategory -> flicensecategory
--   company        : fconame_ar, fcovatno_ar
--   tbltlparam does not exist: ftypename is returned empty (the report does not print it)
--
-- Added: fslno, so that two identical lines are not merged by DISTINCT, and ORDER BY it.

DROP FUNCTION IF EXISTS dbo.sp_rptsupplierinvoiceprint(VARCHAR, SMALLINT, VARCHAR, VARCHAR, VARCHAR);

CREATE OR REPLACE PROCEDURE dbo.sp_rptsupplierinvoiceprint
(
    p_gstr_co_id    VARCHAR(3),
    p_gint_year     SMALLINT,
    p_str_br_id     VARCHAR(3),
    p_str_doc_type  VARCHAR(5),
    p_str_entry_no  VARCHAR(15),
    INOUT p_result  REFCURSOR DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
BEGIN

    p_result := 'cur_supplier_invoice_print';

    OPEN p_result FOR

    SELECT
        a.fslno,
        a.fbrid,
        a.fdocno,
        a.fdate,
        CASE WHEN a.fmisccs THEN 'C' ELSE 'R' END AS ftype,
        NULL::VARCHAR AS ftypename,
        a.fsupplierid,
        c.fcsaccountname AS faccountname,
        e.fmisccsaccountname AS fsuppliername,
        a.fsupplierinvno,
        a.fmisccsaccountid AS fcashsupplierid,
        e.fmisccsaccountname AS fcashsuppliername,
        a.fsupplierinvdate AS fsupplierdate,
        a.fmisccs AS fmiscsupplier,
        a.fnote AS finvdescription,
        a.famtexvat AS famountexclvat,
        a.fvatper,
        a.fvatamt,
        a.famtinvat AS famountinclvat,
        a.fcreditdebitaccountid AS fdebitaccountid,
        d.faccountname AS fdebitaccountname,
        a.fccid,
        b.fbrname,
        a.ftotamtexvat AS fnetdocamtwovat,
        a.ftotvatamt AS fnetvatamt,
        a.ftotamtinamt AS fnetdocamt,
        a.fgldescription,
        a.fcuserid AS fuserid,
        a.fcuserdate AS fuserdate,

        CASE
            WHEN a.fmisccs THEN e.fmisccsvatno
            ELSE c.fvatno
        END AS fsuppliervatno,

        h.fconame,
        h.fconame_ar AS fconame_a,

        concat(b.fbuildingno, ' , ', b.fstreetname) AS fcombinedaddress1,
        concat('Postal Code : ', b.fpostalcode, ' , ', b.fdistrict, ' , ', b.fcity) AS fcombinedaddress2,
        concat('VAT Number : ', h.fcovatno) AS fcombinedaddress3,
        concat(b.fcountry, ' - CR No. : ', b.fcrno) AS fcombinedaddress4,
        concat('License No. : ', b.flicenseno) AS fcombinedlicenseno,
        concat(b.flicenseno_ar, ' : رقم الترخيص') AS fcombinedlicenseno_a,
        concat('Category : ', b.flicensecategory) AS fcombinedcategory,
        concat('  فئة  :', b.flicensecategory_ar) AS fcombinedcategory_a,
        concat('Telephone : ', b.fbrphone) AS fcombinedtelephone,
        concat(b.fbrphone, ' : هاتف') AS fcombinedtelephone_a,
        concat(b.fbuildingno_ar, ' , ', b.fstreetname_ar) AS fcombinedaddress1_a,
        concat(b.fcity_ar, ' , ', b.fdistrict_ar, ' ,  رمز بريدي : ', b.fpostalcode_ar) AS fcombinedaddress2_a,
        concat(h.fcovatno_ar, ' : رقم الضريبة') AS fcombinedaddress3_a,
        concat(b.fcountry_ar, ' - سجل تجاري  : ', b.fcrno_ar) AS fcombinedaddress4_a

    FROM dbo.tblsupplierinvoice a

    LEFT JOIN dbo.tblbranch b
        ON a.fcoid = b.fcoid
       AND a.fbrid = b.fbrid

    LEFT JOIN dbo.tblaccountcs c
        ON a.fcoid = c.fcoid
       AND a.fsupplierid = c.fcsaccountid

    LEFT JOIN dbo.tblaccount d
        ON a.fcoid = d.fcoid
       AND a.fcreditdebitaccountid = d.faccountid

    LEFT JOIN dbo.tblaccountmisccs e
        ON a.fcoid = e.fcoid
       AND a.fmisccsaccountid = e.fmisccsaccountid

    LEFT JOIN dbo.tblcompany h
        ON a.fcoid = h.fcoid

    WHERE a.fcoid = p_gstr_co_id
      AND a.fyear = p_gint_year::TEXT
      AND a.fbrid = p_str_br_id
      AND a.fdoctype = p_str_doc_type
      AND a.fdocno = p_str_entry_no

    ORDER BY a.fslno;

END;
$$;

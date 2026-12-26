-- dbo.tblinvoice -> boss SQL Server structure. ONE file: run all of it in pgAdmin (safe to run again).
-- It is one transaction: if anything fails, nothing is changed.
--
-- PERMANENTLY LOST when it runs:
--   fsinvno (Sales Invoice No. of a credit note), fbussinesstype, fnetamtexvat, fnetamtinvat (= total - discount),
--   fdivid (kept only where the invoice has ledger rows), the time of day in fcuserdate / fmuserdate.
-- Keep a copy first: run this query and save the result
--   SELECT * FROM dbo.tblinvoice ORDER BY fcoid, fyear, fbrid, fdoctype, fdocno, fslno;
--
-- Restart the backend afterwards; the app code changed with this file.

BEGIN;

/* ---------- 1. table ---------- */

ALTER TABLE dbo.tblinvoice
    ADD COLUMN IF NOT EXISTS ftotntamt     numeric(18,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS ftotzamt      numeric(18,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS ftotsamt      numeric(18,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS fdiscamtexvat numeric(18,2),
    ADD COLUMN IF NOT EXISTS fdiscamtvat   numeric(18,2),
    ALTER COLUMN ftotamtexvat DROP DEFAULT,
    ALTER COLUMN ftotvatamt   DROP DEFAULT,
    ALTER COLUMN ftotamtinvat DROP DEFAULT,
    ALTER COLUMN fdate      TYPE date USING fdate::date,
    ALTER COLUMN fcuserdate TYPE date USING fcuserdate::date,
    ALTER COLUMN fmuserdate TYPE date USING fmuserdate::date,
    DROP COLUMN IF EXISTS fnetamtexvat,
    DROP COLUMN IF EXISTS fnetamtinvat,
    DROP COLUMN IF EXISTS fbussinesstype,
    DROP COLUMN IF EXISTS fdivid,
    DROP COLUMN IF EXISTS fsinvno;

/* ---------- 2. Invoice procedure ---------- */

CREATE OR REPLACE PROCEDURE dbo.sp_pageinvoice(IN p_strmode character varying, IN p_pstrcoid character varying, IN p_pstryear character varying, IN p_strbrid character varying, IN p_strinvno character varying, IN p_strdoctype character varying, IN p_intinvno integer DEFAULT 0, IN p_dtpdate timestamp without time zone DEFAULT NULL::timestamp without time zone, IN p_strpono character varying DEFAULT NULL::character varying, IN p_strcustomerid character varying DEFAULT NULL::character varying, IN p_strrefno character varying DEFAULT NULL::character varying, IN p_strpaymentterms character varying DEFAULT NULL::character varying, IN p_strnote character varying DEFAULT NULL::character varying, IN p_strpino character varying DEFAULT NULL::character varying, IN p_intslno smallint DEFAULT 0, IN p_stritemdescription character varying DEFAULT NULL::character varying, IN p_strunit character varying DEFAULT NULL::character varying, IN p_strdescription character varying DEFAULT NULL::character varying, IN p_numqty numeric DEFAULT 0, IN p_numunitprice numeric DEFAULT 0, IN p_numitemvatper numeric DEFAULT 0, IN p_numitemvatamt numeric DEFAULT 0, IN p_numinvamt numeric DEFAULT 0, IN p_numinvamtexclvat numeric DEFAULT 0, IN p_numvatper numeric DEFAULT 0, IN p_numvatamt numeric DEFAULT 0, IN p_numinvamtinclvat numeric DEFAULT 0, IN p_numnetdocamtwovat numeric DEFAULT 0, IN p_numnetamt numeric DEFAULT 0, IN p_original_fslno smallint DEFAULT 0, IN p_dtpcreatedinvuserdata character varying DEFAULT NULL::character varying, IN p_strvatslab character varying DEFAULT NULL::character varying, IN p_pstruserid character varying DEFAULT NULL::character varying, IN p_strmenuname character varying DEFAULT NULL::character varying, INOUT p_result_cursor refcursor DEFAULT 'cur_pageinvoice'::refcursor, IN p_strdoctypeno character varying DEFAULT NULL::character varying, IN p_strbusinesstype character varying DEFAULT NULL::character varying, IN p_strdivid character varying DEFAULT NULL::character varying)
 LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_straccountid varchar(12);
    v_strdivid varchar(4);
    v_strsiaccountid varchar(12);
    v_strsalesvataccountid varchar(12);
    v_description varchar(100);
    v_origin varchar(3) := 'GS';
    v_intslno smallint := 0;
    v_accountname varchar(100);
BEGIN

    CASE UPPER(p_strmode)

        ---------------------------------------------------------
        -- GET HEADER
        ---------------------------------------------------------
        WHEN 'GHD' THEN

            OPEN p_result_cursor FOR
            SELECT DISTINCT
                fdocno,
                fdate,
                fcustomerid,
                (SELECT f.fdivid FROM dbo.tblfintrans f
                  WHERE f.fcoid = p_pstrcoid AND f.fyear = p_pstryear AND f.fbrid = p_strbrid
                    AND f.fdoctype = p_strdoctype AND f.fdocno = p_strinvno AND f.fdivid IS NOT NULL
                  LIMIT 1) AS fdivid,
                freference,
                fpaymentterms,
                fnote,
                ftotamtexvat,
                ftotvatamt,
                ftotamtinvat,
                fdiscamt
            FROM dbo.tblinvoice
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND fdocno = p_strinvno;

        ---------------------------------------------------------
        -- GET LINES
        ---------------------------------------------------------
        WHEN 'GTL' THEN

            OPEN p_result_cursor FOR
            SELECT
                fslno,
                fdescription,
                funit,
                famtexvat,
                fvatslab,
                fvatper,
                fvatamt,
                famtinvat
            FROM dbo.tblinvoice
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND fdocno = p_strinvno
            ORDER BY fslno;

        ---------------------------------------------------------
        -- INSERT A LINE (header values repeated on every line)
        ---------------------------------------------------------
        WHEN 'S' THEN

            INSERT INTO dbo.tblinvoice
            (
                fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno,
                fdate, fcustomerid, freference, fpaymentterms, fnote,
                fdescription, funit,
                famtexvat, fvatslab, fvatper, fvatamt, famtinvat,
                ftotamtexvat, ftotvatamt, ftotamtinvat,
                fdiscamt,
                fcuserid, fcuserdate
            )
            VALUES
            (
                p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strinvno, NULLIF(TRIM(p_strdoctypeno), ''), p_intslno,
                p_dtpdate, p_strcustomerid, p_strrefno, p_strpaymentterms, p_strnote,
                p_stritemdescription, p_strunit,
                p_numinvamtexclvat, p_strvatslab, p_numvatper, p_numitemvatamt, p_numinvamtinclvat,
                p_numnetdocamtwovat, p_numvatamt, p_numnetamt,
                0,
                p_pstruserid, CURRENT_TIMESTAMP
            );

        ---------------------------------------------------------
        -- MODIFY HEADER (on every line; the line columns are left alone)
        ---------------------------------------------------------
        WHEN 'M' THEN

            UPDATE dbo.tblinvoice
            SET
                fdoctypeno = COALESCE(NULLIF(TRIM(p_strdoctypeno), ''), fdoctypeno),
                fdate = p_dtpdate,
                fcustomerid = p_strcustomerid,
                freference = p_strrefno,
                fpaymentterms = p_strpaymentterms,
                fnote = p_strnote,
                ftotamtexvat = p_numnetdocamtwovat,
                ftotvatamt = p_numvatamt,
                ftotamtinvat = p_numnetamt,
                fmuserid = p_pstruserid,
                fmuserdate = CURRENT_TIMESTAMP
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND fdocno = p_strinvno;

        ---------------------------------------------------------
        -- MODIFY A LINE
        ---------------------------------------------------------
        WHEN 'M1' THEN

            UPDATE dbo.tblinvoice
            SET
                fslno = p_intslno,
                fdescription = p_stritemdescription,
                funit = p_strunit,
                famtexvat = p_numinvamtexclvat,
                fvatslab = p_strvatslab,
                fvatper = p_numitemvatper,
                fvatamt = p_numitemvatamt,
                famtinvat = p_numinvamtinclvat,
                fmuserid = p_pstruserid,
                fmuserdate = CURRENT_TIMESTAMP
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND fdocno = p_strinvno
              AND fslno = p_original_fslno;

        ---------------------------------------------------------
        -- DELETE A LINE
        ---------------------------------------------------------
        WHEN 'D1' THEN

            DELETE FROM dbo.tblinvoice
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND fdocno = p_strinvno
              AND fslno = p_original_fslno;

        ---------------------------------------------------------
        -- DELETE THE INVOICE
        ---------------------------------------------------------
        WHEN 'D' THEN

            DELETE FROM dbo.tblfintrans
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND fdocno = p_strinvno;

            DELETE FROM dbo.tblarap
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND fdocno = p_strinvno;

            DELETE FROM dbo.tblinvoice
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND fdocno = p_strinvno;

        ---------------------------------------------------------
        -- POST THE FINANCIAL ENTRIES
        ---------------------------------------------------------
        WHEN 'SF' THEN

            IF NULLIF(TRIM(p_strdoctypeno), '') IS NULL THEN
                RAISE EXCEPTION 'sp_pageinvoice SF: p_strdoctypeno is required';
            END IF;

            -- Div. ID is kept on the ledger rows only: when the caller sends none (line delete), keep the posted one
            v_strdivid := NULLIF(TRIM(p_strdivid), '');
            IF p_strdivid IS NULL THEN
                SELECT fdivid INTO v_strdivid
                FROM dbo.tblfintrans
                WHERE fcoid = p_pstrcoid AND fyear = p_pstryear AND fbrid = p_strbrid
                  AND fdoctype = p_strdoctype AND fdocno = p_strinvno AND fdivid IS NOT NULL
                LIMIT 1;
            END IF;

            DELETE FROM dbo.tblfintrans
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND fdocno = p_strinvno;

            DELETE FROM dbo.tblarap
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND fdocno = p_strinvno;

            IF COALESCE(p_numnetamt, 0) <> 0 THEN

                -- the customer as saved on the invoice ('S' / 'M' ran just before 'SF')
                SELECT fcustomerid
                INTO v_straccountid
                FROM dbo.tblinvoice
                WHERE fcoid = p_pstrcoid
                  AND fyear = p_pstryear
                  AND fbrid = p_strbrid
                  AND fdoctype = p_strdoctype
                  AND fdocno = p_strinvno
                LIMIT 1;

                SELECT COALESCE(faccountname, '')
                INTO v_accountname
                FROM dbo.tblaccount
                WHERE fcoid = p_pstrcoid
                  AND faccountid = v_straccountid;

                v_description := 'Ref: ' || COALESCE(p_strrefno, '');
                v_intslno := 1;

                INSERT INTO dbo.tblfintrans
                (
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno,
                    fdate, faccountid, fdescription,
                    fslno, fdebit, fcredit, forigin, fcuserid, fcuserdate,
                    fcsaccountid, fdivid, fgaccountid
                )
                VALUES
                (
                    p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype,
                    p_strinvno, p_strdoctypeno, p_dtpdate, v_straccountid,
                    v_description, v_intslno, p_numnetamt, 0,
                    v_origin, p_pstruserid, CURRENT_TIMESTAMP,
                    v_straccountid, v_strdivid,
                    dbo.getparentcsaccountid(p_pstrcoid, v_straccountid)
                );

                -- AR/AP: the customer debit also goes to tblarap when the
                -- customer account is an AR/AP account (same columns as sp_pagesi)
                IF dbo.isarap(p_pstrcoid, v_straccountid)::int = 1 THEN

                    INSERT INTO dbo.tblarap
                    (
                        fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno,
                        fdate, fdescription, fslno, faccountid,
                        fcsaccountid, fdivid, fgaccountid,
                        fdebit, fcredit, fdocamt, fpost, fstatus,
                        fcuserid, fcuserdate
                    )
                    VALUES
                    (
                        p_pstrcoid, p_pstryear::integer, p_strbrid,
                        p_strdoctype, p_strinvno, p_strdoctypeno,
                        p_dtpdate::date, v_description, v_intslno,
                        v_straccountid,
                        v_straccountid, v_strdivid,
                        dbo.getparentcsaccountid(p_pstrcoid, v_straccountid),
                        p_numnetamt, 0, p_numnetamt, false, 'N',
                        p_pstruserid, CURRENT_TIMESTAMP
                    );

                END IF;

                IF COALESCE(p_numvatamt, 0) <> 0 THEN

                    v_intslno := v_intslno + 1;
                    v_strsalesvataccountid :=
                        dbo.getsalesvataccountid(p_pstrcoid, p_strbrid);

                    INSERT INTO dbo.tblfintrans
                    (
                        fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno,
                        fdate, faccountid, fdescription,
                        fslno, fdebit, fcredit, forigin, fcuserid, fcuserdate,
                        fcsaccountid, fdivid, fgaccountid
                    )
                    VALUES
                    (
                        p_pstrcoid, p_pstryear, p_strbrid,
                        p_strdoctype, p_strinvno, p_strdoctypeno, p_dtpdate,
                        v_strsalesvataccountid,
                        'Sales VAT', v_intslno, 0, p_numvatamt,
                        v_origin, p_pstruserid, CURRENT_TIMESTAMP,
                        v_straccountid, v_strdivid,
                        dbo.getparentcsaccountid(p_pstrcoid, v_straccountid)
                    );

                END IF;

                v_intslno := v_intslno + 1;
                v_strsiaccountid :=
                    dbo.getsalesaccountid(p_pstrcoid, p_strbrid);

                INSERT INTO dbo.tblfintrans
                (
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno,
                    fdate, faccountid, fdescription,
                    fslno, fdebit, fcredit, forigin, fcuserid, fcuserdate,
                    fcsaccountid, fdivid, fgaccountid
                )
                VALUES
                (
                    p_pstrcoid, p_pstryear, p_strbrid,
                    p_strdoctype, p_strinvno, p_strdoctypeno, p_dtpdate,
                    v_strsiaccountid,
                    'Cust: ' || COALESCE(v_accountname, ''),
                    v_intslno, 0, p_numnetdocamtwovat,
                    v_origin, p_pstruserid, CURRENT_TIMESTAMP,
                    v_straccountid, v_strdivid,
                    dbo.getparentcsaccountid(p_pstrcoid, v_straccountid)
                );

            END IF;

        ELSE
            RAISE EXCEPTION 'Invalid mode: %', p_strmode;

    END CASE;

END;
$procedure$;

/* ---------- 3. Credit Note procedure ---------- */

CREATE OR REPLACE PROCEDURE dbo.sp_pageinvoicecreditnote(IN p_strmode character varying, IN p_pstrcoid character varying, IN p_pstryear character varying, IN p_strbrid character varying, IN p_strinvno character varying, IN p_strdoctype character varying, IN p_dtpdate timestamp without time zone DEFAULT NULL::timestamp without time zone, IN p_strcustomerid character varying DEFAULT NULL::character varying, IN p_strrefno character varying DEFAULT NULL::character varying, IN p_strpaymentterms character varying DEFAULT NULL::character varying, IN p_strnote character varying DEFAULT NULL::character varying, IN p_intslno smallint DEFAULT 0, IN p_stritemdescription character varying DEFAULT NULL::character varying, IN p_strvatslab character varying DEFAULT NULL::character varying, IN p_numvatper numeric DEFAULT 0, IN p_numitemvatamt numeric DEFAULT 0, IN p_numinvamtexclvat numeric DEFAULT 0, IN p_numinvamtinclvat numeric DEFAULT 0, IN p_numnetdocamtwovat numeric DEFAULT 0, IN p_numvatamt numeric DEFAULT 0, IN p_numnetamt numeric DEFAULT 0, IN p_original_fslno smallint DEFAULT 0, IN p_pstruserid character varying DEFAULT NULL::character varying, IN p_strdoctypeno character varying DEFAULT NULL::character varying, IN p_strbusinesstype character varying DEFAULT NULL::character varying, IN p_strsinvno character varying DEFAULT NULL::character varying, INOUT p_result_cursor refcursor DEFAULT 'cur_creditnote'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_mode varchar(5) := UPPER(p_strmode);
    v_accountname varchar(100);
    v_description varchar(100);
    v_gaccountid varchar(100);
    v_origin varchar(3) := 'GS';
BEGIN

    -- only the two read modes may look at another document type (the Sales Invoice)
    IF v_mode NOT IN ('GHD', 'GTL') AND p_strdoctype IS DISTINCT FROM 'INVR' THEN
        RAISE EXCEPTION 'sp_pageinvoicecreditnote %: only document type INVR can be changed', v_mode;
    END IF;

    CASE v_mode

        WHEN 'GHD' THEN

            OPEN p_result_cursor FOR
            SELECT DISTINCT fdocno, fdate, fcustomerid, freference, fpaymentterms, fnote
            FROM dbo.tblinvoice
            WHERE fcoid = p_pstrcoid AND fyear = p_pstryear AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype AND fdocno = p_strinvno;

        WHEN 'GTL' THEN

            OPEN p_result_cursor FOR
            SELECT fslno, fdescription, famtexvat, fvatslab, fvatper, fvatamt, famtinvat
            FROM dbo.tblinvoice
            WHERE fcoid = p_pstrcoid AND fyear = p_pstryear AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype AND fdocno = p_strinvno
            ORDER BY fslno;

        -- insert a line (header values repeated on every line)
        WHEN 'S' THEN

            INSERT INTO dbo.tblinvoice
            (
                fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno,
                fdate, fcustomerid, freference, fpaymentterms, fnote,
                fdescription, famtexvat, fvatslab, fvatper, fvatamt, famtinvat,
                ftotamtexvat, ftotvatamt, ftotamtinvat,
                fdiscamt,
                fcuserid, fcuserdate
            )
            VALUES
            (
                p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strinvno, NULLIF(TRIM(p_strdoctypeno), ''), p_intslno,
                p_dtpdate, p_strcustomerid, p_strrefno, p_strpaymentterms, p_strnote,
                p_stritemdescription, p_numinvamtexclvat, p_strvatslab, p_numvatper, p_numitemvatamt, p_numinvamtinclvat,
                p_numnetdocamtwovat, p_numvatamt, p_numnetamt,
                0,
                p_pstruserid, CURRENT_TIMESTAMP
            );

        -- modify the header (on every line)
        WHEN 'M' THEN

            UPDATE dbo.tblinvoice
            SET
                fdoctypeno = COALESCE(NULLIF(TRIM(p_strdoctypeno), ''), fdoctypeno),
                fdate = p_dtpdate,
                fcustomerid = p_strcustomerid,
                freference = p_strrefno,
                fpaymentterms = p_strpaymentterms,
                fnote = p_strnote,
                ftotamtexvat = p_numnetdocamtwovat,
                ftotvatamt = p_numvatamt,
                ftotamtinvat = p_numnetamt,
                fmuserid = p_pstruserid,
                fmuserdate = CURRENT_TIMESTAMP
            WHERE fcoid = p_pstrcoid AND fyear = p_pstryear AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype AND fdocno = p_strinvno;

        -- modify a line
        WHEN 'M1' THEN

            UPDATE dbo.tblinvoice
            SET
                fslno = p_intslno,
                fdescription = p_stritemdescription,
                famtexvat = p_numinvamtexclvat,
                fvatslab = p_strvatslab,
                fvatper = p_numvatper,
                fvatamt = p_numitemvatamt,
                famtinvat = p_numinvamtinclvat,
                fmuserid = p_pstruserid,
                fmuserdate = CURRENT_TIMESTAMP
            WHERE fcoid = p_pstrcoid AND fyear = p_pstryear AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype AND fdocno = p_strinvno AND fslno = p_original_fslno;

        -- delete a line
        WHEN 'D1' THEN

            DELETE FROM dbo.tblinvoice
            WHERE fcoid = p_pstrcoid AND fyear = p_pstryear AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype AND fdocno = p_strinvno AND fslno = p_original_fslno;

        -- delete the document
        WHEN 'D' THEN

            DELETE FROM dbo.tblfintrans
            WHERE fcoid = p_pstrcoid AND fyear = p_pstryear AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype AND fdocno = p_strinvno;

            DELETE FROM dbo.tblarap
            WHERE fcoid = p_pstrcoid AND fyear::text = p_pstryear AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype AND fdocno = p_strinvno;

            DELETE FROM dbo.tblinvoice
            WHERE fcoid = p_pstrcoid AND fyear = p_pstryear AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype AND fdocno = p_strinvno;

        -- post the financial entries
        WHEN 'SF' THEN

            IF NULLIF(TRIM(p_strdoctypeno), '') IS NULL THEN
                RAISE EXCEPTION 'sp_pageinvoicecreditnote SF: p_strdoctypeno is required';
            END IF;

            DELETE FROM dbo.tblfintrans
            WHERE fcoid = p_pstrcoid AND fyear = p_pstryear AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype AND fdocno = p_strinvno;

            DELETE FROM dbo.tblarap
            WHERE fcoid = p_pstrcoid AND fyear::text = p_pstryear AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype AND fdocno = p_strinvno;

            IF COALESCE(p_numnetamt, 0) <> 0 THEN

                SELECT COALESCE(faccountname, '')
                INTO v_accountname
                FROM dbo.tblaccount
                WHERE fcoid = p_pstrcoid AND faccountid = p_strcustomerid;

                v_gaccountid := dbo.getparentcsaccountid(p_pstrcoid, p_strcustomerid);
                v_description := 'Ref: ' || COALESCE(p_strrefno, '');

                -- customer (credit)
                INSERT INTO dbo.tblfintrans
                (
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fdate, faccountid, fdescription,
                    fslno, fdebit, fcredit, forigin, fcuserid, fcuserdate, fcsaccountid, fgaccountid
                )
                VALUES
                (
                    p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strinvno, p_strdoctypeno, p_dtpdate,
                    p_strcustomerid, v_description, 1, 0, p_numnetamt, v_origin, p_pstruserid, CURRENT_TIMESTAMP,
                    p_strcustomerid, v_gaccountid
                );

                IF dbo.isarap(p_pstrcoid, p_strcustomerid) THEN

                    INSERT INTO dbo.tblarap
                    (
                        fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fdate, fdescription, fslno, faccountid,
                        fcsaccountid, fgaccountid, fdocamt, fdebit, fcredit, fpost, fstatus, fcuserid, fcuserdate
                    )
                    VALUES
                    (
                        p_pstrcoid, p_pstryear::integer, p_strbrid, p_strdoctype, p_strinvno, p_strdoctypeno,
                        p_dtpdate::date, v_description, 1, p_strcustomerid,
                        p_strcustomerid, v_gaccountid, -1 * p_numnetamt, 0, p_numnetamt, false, 'N',
                        p_pstruserid, CURRENT_TIMESTAMP
                    );

                END IF;

                v_description := 'Cust: ' || COALESCE(v_accountname, '');

                -- sales VAT (debit)
                IF COALESCE(p_numvatamt, 0) <> 0 THEN

                    INSERT INTO dbo.tblfintrans
                    (
                        fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fdate, faccountid, fdescription,
                        fslno, fdebit, fcredit, forigin, fcuserid, fcuserdate, fcsaccountid, fgaccountid
                    )
                    VALUES
                    (
                        p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strinvno, p_strdoctypeno, p_dtpdate,
                        dbo.getsalesvataccountid(p_pstrcoid, p_strbrid), v_description,
                        3, p_numvatamt, 0, v_origin, p_pstruserid, CURRENT_TIMESTAMP,
                        p_strcustomerid, v_gaccountid
                    );

                END IF;

                -- sales (debit)
                INSERT INTO dbo.tblfintrans
                (
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fdate, faccountid, fdescription,
                    fslno, fccid, fdebit, fcredit, fvatamt, forigin, fcuserid, fcuserdate, fcsaccountid, fgaccountid
                )
                VALUES
                (
                    p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strinvno, p_strdoctypeno, p_dtpdate,
                    dbo.getsalesaccountid(p_pstrcoid, p_strbrid), v_description,
                    2, p_strbrid, p_numnetdocamtwovat, 0, p_numvatamt, v_origin, p_pstruserid, CURRENT_TIMESTAMP,
                    p_strcustomerid, v_gaccountid
                );

            END IF;

        ELSE
            RAISE EXCEPTION 'Invalid mode: %', p_strmode;

    END CASE;

END;
$procedure$;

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

/* ---------- 3. document type ---------- */

INSERT INTO dbo.tbldocument (fcoid, fdoctype, fmoduleid, fdocname, ftobepost, fpositionno, fzatca)
SELECT d.fcoid, 'INVR', d.fmoduleid, 'Invoice Refund', d.ftobepost, d.fpositionno, false
  FROM dbo.tbldocument d
 WHERE d.fdoctype = 'INV'
   AND NOT EXISTS (SELECT 1 FROM dbo.tbldocument x WHERE x.fcoid = d.fcoid AND x.fdoctype = 'INVR');

COMMIT;

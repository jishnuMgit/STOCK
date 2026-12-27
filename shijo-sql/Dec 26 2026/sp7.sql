-- Finance Invoice: store tblinvoice.fdoctypeno (= INV/<doc no>, built by the frontend, column already exists).
--   S : saves p_strdoctypeno on the line.
--   M : writes it on every line of the invoice (a NULL parameter keeps the stored value, e.g. the line-delete path).
-- Signature unchanged. Based on 24-12-2026/sp_pageinvoice.sql (Div. ID and its posting columns all kept).

DROP PROCEDURE IF EXISTS dbo.sp_pageinvoice(character varying, character varying, character varying, character varying, character varying, character varying, integer, timestamp without time zone, character varying, character varying, character varying, character varying, character varying, character varying, smallint, character varying, character varying, character varying, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, smallint, character varying, character varying, character varying, character varying, refcursor, character varying, character varying);
DROP PROCEDURE IF EXISTS dbo.sp_pageinvoice(character varying, character varying, character varying, character varying, character varying, character varying, integer, timestamp without time zone, character varying, character varying, character varying, character varying, character varying, character varying, smallint, character varying, character varying, character varying, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, smallint, character varying, character varying, character varying, character varying, refcursor, character varying, character varying, character varying, numeric, numeric, numeric);

CREATE OR REPLACE PROCEDURE dbo.sp_pageinvoice(
	IN p_strmode character varying,
	IN p_pstrcoid character varying,
	IN p_pstryear character varying,
	IN p_strbrid character varying,
	IN p_strinvno character varying,
	IN p_strdoctype character varying,
	IN p_intinvno integer DEFAULT 0,
	IN p_dtpdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
	IN p_strpono character varying DEFAULT NULL::character varying,
	IN p_strcustomerid character varying DEFAULT NULL::character varying,
	IN p_strrefno character varying DEFAULT NULL::character varying,
	IN p_strpaymentterms character varying DEFAULT NULL::character varying,
	IN p_strnote character varying DEFAULT NULL::character varying,
	IN p_strpino character varying DEFAULT NULL::character varying,
	IN p_intslno smallint DEFAULT 0,
	IN p_stritemdescription character varying DEFAULT NULL::character varying,
	IN p_strunit character varying DEFAULT NULL::character varying,
	IN p_strdescription character varying DEFAULT NULL::character varying,
	IN p_numqty numeric DEFAULT 0,
	IN p_numunitprice numeric DEFAULT 0,
	IN p_numitemvatper numeric DEFAULT 0,
	IN p_numitemvatamt numeric DEFAULT 0,
	IN p_numinvamt numeric DEFAULT 0,
	IN p_numinvamtexclvat numeric DEFAULT 0,
	IN p_numvatper numeric DEFAULT 0,
	IN p_numvatamt numeric DEFAULT 0,
	IN p_numinvamtinclvat numeric DEFAULT 0,
	IN p_numnetdocamtwovat numeric DEFAULT 0,
	IN p_numnetamt numeric DEFAULT 0,
	IN p_original_fslno smallint DEFAULT 0,
	IN p_dtpcreatedinvuserdata character varying DEFAULT NULL::character varying,
	IN p_strvatslab character varying DEFAULT NULL::character varying,
	IN p_pstruserid character varying DEFAULT NULL::character varying,
	IN p_strmenuname character varying DEFAULT NULL::character varying,
	INOUT p_result_cursor refcursor DEFAULT 'cur_pageinvoice'::refcursor,
	IN p_strdoctypeno character varying DEFAULT NULL::character varying,
	IN p_strbusinesstype character varying DEFAULT NULL::character varying,
	IN p_strdivid character varying DEFAULT NULL::character varying,
	IN p_numtotntamt numeric DEFAULT 0,
	IN p_numtotsamt numeric DEFAULT 0,
	IN p_numtotzamt numeric DEFAULT 0)
LANGUAGE 'plpgsql'
AS $BODY$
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
                ftotntamt, ftotsamt, ftotzamt,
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
                p_numtotntamt, p_numtotsamt, p_numtotzamt,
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
                ftotntamt = p_numtotntamt,
                ftotsamt = p_numtotsamt,
                ftotzamt = p_numtotzamt,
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
$BODY$;
ALTER PROCEDURE dbo.sp_pageinvoice(character varying, character varying, character varying, character varying, character varying, character varying, integer, timestamp without time zone, character varying, character varying, character varying, character varying, character varying, character varying, smallint, character varying, character varying, character varying, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, smallint, character varying, character varying, character varying, character varying, refcursor, character varying, character varying, character varying, numeric, numeric, numeric)
    OWNER TO postgres;


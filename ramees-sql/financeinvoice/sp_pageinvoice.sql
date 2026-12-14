-- dbo.sp_pageinvoice - rewritten for the new dbo.tblinvoice layout.
--
-- The parameter list is exactly the old one (so CREATE OR REPLACE replaces it, no
-- overload is left behind and the backend call does not change); only the body
-- changed:
--   finvno             -> fdocno
--   fitemdescription   -> fdescription
--   finvamtexclvat     -> fdocamtexvat      (line)
--   fitemvatamt        -> fvatamt           (line)
--   finvamtinclvat     -> fdocamtinvat      (line)
--   fvatper                                  (line VAT %, never header level now)
--   finvamt/fnetdocamtwovat/fnetamt (header totals) ->
--       ftotdocamtexvat / ftotvatamt / ftotdocamtinvat, fdiscamt (0),
--       fnetdocamtexvat / fnetdocamtinvat
--   fuserid/fuserdate/finvdatetime, fpono, fpino, fintinvno, fqty, funitprice
--       -> no longer in the table (their parameters are still accepted, unused)

-- A parameter (p_strvatslab) is added, so the old signature is dropped first.
DROP PROCEDURE IF EXISTS dbo.sp_pageinvoice(character varying, character varying, character varying, character varying, character varying, character varying, integer, timestamp without time zone, character varying, character varying, character varying, character varying, character varying, character varying, smallint, character varying, character varying, character varying, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, smallint, character varying, character varying, character varying, refcursor);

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
	IN p_pstruserid character varying DEFAULT NULL::character varying,
	IN p_strmenuname character varying DEFAULT NULL::character varying,
	IN p_strvatslab character varying DEFAULT NULL::character varying,
	INOUT p_result_cursor refcursor DEFAULT 'cur_pageinvoice'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_straccountid varchar(12);
    v_strsiaccountid varchar(12);
    v_strsalesvataccountid varchar(12);
    v_description varchar(100);
    v_origin varchar(3) := 'GS';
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
                freference,
                fpaymentterms,
                fnote,
                ftotdocamtexvat,
                ftotvatamt,
                ftotdocamtinvat,
                fdiscamt,
                fnetdocamtexvat,
                fnetdocamtinvat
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
                fdocamtexvat,
                fvatslab,
                fvatper,
                fvatamt,
                fdocamtinvat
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
                fcoid, fyear, fbrid, fdoctype, fdocno, fslno,
                fdate, fcustomerid, freference, fpaymentterms, fnote,
                fdescription, funit,
                fdocamtexvat, fvatslab, fvatper, fvatamt, fdocamtinvat,
                ftotdocamtexvat, ftotvatamt, ftotdocamtinvat,
                fdiscamt, fnetdocamtexvat, fnetdocamtinvat,
                fcuserid, fcuserdate
            )
            VALUES
            (
                p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strinvno, p_intslno,
                p_dtpdate, p_strcustomerid, p_strrefno, p_strpaymentterms, p_strnote,
                p_stritemdescription, p_strunit,
                p_numinvamtexclvat, p_strvatslab, p_numvatper, p_numitemvatamt, p_numinvamtinclvat,
                p_numnetdocamtwovat, p_numvatamt, p_numnetamt,
                0, p_numnetdocamtwovat, p_numnetamt,
                p_pstruserid, CURRENT_TIMESTAMP
            );

        ---------------------------------------------------------
        -- MODIFY HEADER (on every line; the line columns are left alone)
        ---------------------------------------------------------
        WHEN 'M' THEN

            UPDATE dbo.tblinvoice
            SET
                fdate = p_dtpdate,
                fcustomerid = p_strcustomerid,
                freference = p_strrefno,
                fpaymentterms = p_strpaymentterms,
                fnote = p_strnote,
                ftotdocamtexvat = p_numnetdocamtwovat,
                ftotvatamt = p_numvatamt,
                ftotdocamtinvat = p_numnetamt,
                fnetdocamtexvat = p_numnetdocamtwovat - COALESCE(fdiscamt, 0),
                fnetdocamtinvat = p_numnetamt - COALESCE(fdiscamt, 0),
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
                fdocamtexvat = p_numinvamtexclvat,
                fvatslab = p_strvatslab,
                fvatper = p_numitemvatper,
                fvatamt = p_numitemvatamt,
                fdocamtinvat = p_numinvamtinclvat,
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

                INSERT INTO dbo.tblfintrans
                (
                    fcoid, fyear, fbrid, fdoctype, fdocno,
                    fdate, faccountid, fdescription,
                    fdebit, fcredit, forigin, fuserid, fuserdate
                )
                VALUES
                (
                    p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype,
                    p_strinvno, p_dtpdate, v_straccountid,
                    v_description, p_numnetamt, 0,
                    v_origin, p_pstruserid, CURRENT_TIMESTAMP
                );

                IF COALESCE(p_numvatamt, 0) <> 0 THEN

                    v_strsalesvataccountid :=
                        dbo.getsalesvataccountid(p_pstrcoid);

                    INSERT INTO dbo.tblfintrans
                    (
                        fcoid, fyear, fbrid, fdoctype, fdocno,
                        fdate, faccountid, fdescription,
                        fdebit, fcredit, forigin, fuserid, fuserdate
                    )
                    VALUES
                    (
                        p_pstrcoid, p_pstryear, p_strbrid,
                        p_strdoctype, p_strinvno, p_dtpdate,
                        v_strsalesvataccountid,
                        'Sales VAT', 0, p_numvatamt,
                        v_origin, p_pstruserid, CURRENT_TIMESTAMP
                    );

                END IF;

                v_strsiaccountid :=
                    dbo.getsalesaccountid(p_pstrcoid);

                INSERT INTO dbo.tblfintrans
                (
                    fcoid, fyear, fbrid, fdoctype, fdocno,
                    fdate, faccountid, fdescription,
                    fdebit, fcredit, forigin, fuserid, fuserdate
                )
                VALUES
                (
                    p_pstrcoid, p_pstryear, p_strbrid,
                    p_strdoctype, p_strinvno, p_dtpdate,
                    v_strsiaccountid,
                    'Cust: ' || COALESCE(v_accountname, ''),
                    0, p_numnetdocamtwovat,
                    v_origin, p_pstruserid, CURRENT_TIMESTAMP
                );

            END IF;

        ELSE
            RAISE EXCEPTION 'Invalid mode: %', p_strmode;

    END CASE;

END;
$BODY$;

ALTER PROCEDURE dbo.sp_pageinvoice(character varying, character varying, character varying, character varying, character varying, character varying, integer, timestamp without time zone, character varying, character varying, character varying, character varying, character varying, character varying, smallint, character varying, character varying, character varying, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, smallint, character varying, character varying, character varying, character varying, refcursor)
    OWNER TO postgres;

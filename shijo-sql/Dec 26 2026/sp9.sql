-- PROCEDURE: dbo.sp_pageinvoicecreditnote(character varying, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, character varying, character varying, character varying, character varying, smallint, character varying, character varying, numeric, numeric, numeric, numeric, numeric, numeric, numeric, smallint, character varying, character varying, character varying, character varying, numeric, numeric, numeric, refcursor)

 DROP PROCEDURE IF EXISTS dbo.sp_pageinvoicecreditnote(character varying, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, character varying, character varying, character varying, character varying, smallint, character varying, character varying, numeric, numeric, numeric, numeric, numeric, numeric, numeric, smallint, character varying, character varying, character varying, character varying, numeric, numeric, numeric, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pageinvoicecreditnote(
	IN p_strmode character varying,
	IN p_pstrcoid character varying,
	IN p_pstryear character varying,
	IN p_strbrid character varying,
	IN p_strinvno character varying,
	IN p_strdoctype character varying,
	IN p_dtpdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
	IN p_strcustomerid character varying DEFAULT NULL::character varying,
	IN p_strrefno character varying DEFAULT NULL::character varying,
	IN p_strpaymentterms character varying DEFAULT NULL::character varying,
	IN p_strnote character varying DEFAULT NULL::character varying,
	IN p_intslno smallint DEFAULT 0,
	IN p_stritemdescription character varying DEFAULT NULL::character varying,
	IN p_strvatslab character varying DEFAULT NULL::character varying,
	IN p_numvatper numeric DEFAULT 0,
	IN p_numitemvatamt numeric DEFAULT 0,
	IN p_numinvamtexclvat numeric DEFAULT 0,
	IN p_numinvamtinclvat numeric DEFAULT 0,
	IN p_numnetdocamtwovat numeric DEFAULT 0,
	IN p_numvatamt numeric DEFAULT 0,
	IN p_numnetamt numeric DEFAULT 0,
	IN p_original_fslno smallint DEFAULT 0,
	IN p_pstruserid character varying DEFAULT NULL::character varying,
	IN p_strdoctypeno character varying DEFAULT NULL::character varying,
	IN p_strbusinesstype character varying DEFAULT NULL::character varying,
	IN p_strsino character varying DEFAULT NULL::character varying,
	IN p_numtotntamt numeric DEFAULT 0,
	IN p_numtotsamt numeric DEFAULT 0,
	IN p_numtotzamt numeric DEFAULT 0,
	INOUT p_result_cursor refcursor DEFAULT 'cur_creditnote'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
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
            SELECT DISTINCT fdocno, fdate, fcustomerid, freference, fpaymentterms, fnote, fsino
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
                ftotntamt, ftotsamt, ftotzamt,
                fdiscamt,
                fsino, fcuserid, fcuserdate
            )
            VALUES
            (
                p_pstrcoid, p_pstryear, p_strbrid, p_strdoctype, p_strinvno, NULLIF(TRIM(p_strdoctypeno), ''), p_intslno,
                p_dtpdate, p_strcustomerid, p_strrefno, p_strpaymentterms, p_strnote,
                p_stritemdescription, p_numinvamtexclvat, p_strvatslab, p_numvatper, p_numitemvatamt, p_numinvamtinclvat,
                p_numnetdocamtwovat, p_numvatamt, p_numnetamt,
                p_numtotntamt, p_numtotsamt, p_numtotzamt,
                0,
                NULLIF(TRIM(p_strsino), ''), p_pstruserid, CURRENT_TIMESTAMP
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
                ftotntamt = p_numtotntamt,
                ftotsamt = p_numtotsamt,
                ftotzamt = p_numtotzamt,
                fsino = NULLIF(TRIM(p_strsino), ''),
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
$BODY$;
ALTER PROCEDURE dbo.sp_pageinvoicecreditnote(character varying, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, character varying, character varying, character varying, character varying, smallint, character varying, character varying, numeric, numeric, numeric, numeric, numeric, numeric, numeric, smallint, character varying, character varying, character varying, character varying, numeric, numeric, numeric, refcursor)
    OWNER TO postgres;
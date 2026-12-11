CREATE OR REPLACE PROCEDURE dbo.sp_pageinvoice
(
    IN p_strmode varchar(5),
    IN p_pstrcoid varchar(3),
    IN p_pstryear varchar(4),
    IN p_strbrid varchar(3),
    IN p_strinvno varchar(15),
    IN p_strdoctype varchar(5),
    IN p_intinvno integer DEFAULT 0,
    IN p_dtpdate timestamp without time zone DEFAULT NULL,
    IN p_strpono varchar(15) DEFAULT NULL,
    IN p_strcustomerid varchar(12) DEFAULT NULL,
    IN p_strrefno varchar(30) DEFAULT NULL,
    IN p_strpaymentterms varchar(50) DEFAULT NULL,
    IN p_strnote varchar(100) DEFAULT NULL,
    IN p_strpino varchar(15) DEFAULT NULL,
    IN p_intslno smallint DEFAULT 0,
    IN p_stritemdescription varchar(800) DEFAULT NULL,
    IN p_strunit varchar(8) DEFAULT NULL,
    IN p_strdescription varchar(100) DEFAULT NULL,
    IN p_numqty numeric DEFAULT 0,
    IN p_numunitprice numeric(18,2) DEFAULT 0,
    IN p_numitemvatper numeric(18,2) DEFAULT 0,
    IN p_numitemvatamt numeric(18,2) DEFAULT 0,
    IN p_numinvamt numeric(18,2) DEFAULT 0,
    IN p_numinvamtexclvat numeric(18,2) DEFAULT 0,
    IN p_numvatper numeric(18,2) DEFAULT 0,
    IN p_numvatamt numeric(18,2) DEFAULT 0,
    IN p_numinvamtinclvat numeric(18,2) DEFAULT 0,
    IN p_numnetdocamtwovat numeric(18,2) DEFAULT 0,
    IN p_numnetamt numeric(18,2) DEFAULT 0,
    IN p_original_fslno smallint DEFAULT 0,
    IN p_dtpcreatedinvuserdata varchar(30) DEFAULT NULL,
    IN p_pstruserid varchar(20) DEFAULT NULL,
    IN p_strmenuname varchar(50) DEFAULT NULL,
    INOUT p_result_cursor refcursor DEFAULT 'cur_pageinvoice'
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_straccountid varchar(12);
    v_strsiaccountid varchar(12);
    v_strsalesvataccountid varchar(12);
    v_description varchar(100);
    v_origin varchar(3) := 'GS';
    v_accountname varchar(100);
    v_inv_user_date timestamp without time zone;
BEGIN

    IF COALESCE(p_dtpcreatedinvuserdata, '') = '' THEN
        v_inv_user_date := CURRENT_TIMESTAMP;
    ELSE
        v_inv_user_date := p_dtpcreatedinvuserdata::timestamp;
    END IF;

    CASE UPPER(p_strmode)

        WHEN 'GHD' THEN

            OPEN p_result_cursor FOR
            SELECT DISTINCT
                fdate,
                fpono,
                fpino,
                fcustomerid,
                freference,
                fpaymentterms,
                fnote,
                finvamt,
                fnetdocamtwovat,
                fvatper,
                fvatamt,
                fnetamt,
                finvamtexclvat,
                finvdatetime,
                finvno,
                fuserid,
                fuserdate,              
                fcuserid,
                fcuserdate,
                fmuserid,
                fmuserdate
            FROM dbo.tblinvoice
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND finvno = p_strinvno;

        WHEN 'GTL' THEN

            OPEN p_result_cursor FOR
            SELECT
                fslno,
                fitemdescription,
                funit,
                fqty,
                funitprice,
                finvamtexclvat,
                finvamtinclvat,
                fvatper,
                fitemvatamt
            FROM dbo.tblinvoice
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND finvno = p_strinvno
            ORDER BY fslno;

        WHEN 'S' THEN

            INSERT INTO dbo.tblinvoice
            (
                fcoid,
                fyear,
                fbrid,
                fdoctype,
                finvno,
                fintinvno,
                fdate,
                fpono,
                fpino,
                fcustomerid,
                freference,
                fpaymentterms,
                fnote,
                fslno,
                fitemdescription,
                funit,
                fqty,
                funitprice,
                fitemvatamt,
                finvamtinclvat,
                finvamt,
                fnetdocamtwovat,
                fvatper,
                fvatamt,
                fnetamt,
                finvamtexclvat,
                finvdatetime,
                fuserid,
                fuserdate,              
                fcuserid,
                fcuserdate
            )
            VALUES
            (
                p_pstrcoid,
                p_pstryear,
                p_strbrid,
                p_strdoctype,
                p_strinvno,
                p_intinvno,
                p_dtpdate,
                p_strpono,
                p_strpino,
                p_strcustomerid,
                p_strrefno,
                p_strpaymentterms,
                p_strnote,
                p_intslno,
                p_stritemdescription,
                p_strunit,
                p_numqty,
                p_numunitprice,
                p_numitemvatamt,
                p_numinvamtinclvat,
                p_numinvamt,
                p_numnetdocamtwovat,
                p_numvatper,
                p_numvatamt,
                p_numnetamt,
                p_numinvamtexclvat,
                CURRENT_TIMESTAMP,
                p_pstruserid,
                CURRENT_TIMESTAMP,               
                p_pstruserid,
                CURRENT_TIMESTAMP
            );

        WHEN 'M' THEN

            UPDATE dbo.tblinvoice
            SET
                fyear = p_pstryear,
                fdate = p_dtpdate,
                fpono = p_strpono,
                fpino = p_strpino,
                fcustomerid = p_strcustomerid,
                freference = p_strrefno,
                fpaymentterms = p_strpaymentterms,
                fnote = p_strnote,
                finvamt = p_numinvamt,
                fnetdocamtwovat = p_numnetdocamtwovat,
                fvatper = p_numvatper,
                fvatamt = p_numvatamt,
                fnetamt = p_numnetamt,
                finvdatetime = CURRENT_TIMESTAMP,
                fuserid = p_pstruserid,
                fuserdate = CURRENT_TIMESTAMP,               
                fmuserid = p_pstruserid,
                fmuserdate = CURRENT_TIMESTAMP
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND finvno = p_strinvno;

        WHEN 'M1' THEN

            UPDATE dbo.tblinvoice
            SET
                fslno = p_intslno,
                fitemdescription = p_stritemdescription,
                funit = p_strunit,
                fqty = p_numqty,
                funitprice = p_numunitprice,
                fvatper = p_numitemvatper,
                fitemvatamt = p_numitemvatamt,
                finvamtexclvat = p_numinvamtexclvat,
                finvamtinclvat = p_numinvamtinclvat,
                fuserid = p_pstruserid,
                fuserdate = CURRENT_TIMESTAMP
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND finvno = p_strinvno
              AND fslno = p_original_fslno;

        WHEN 'D1' THEN

            DELETE FROM dbo.tblinvoice
            WHERE fcoid = p_pstrcoid
              AND fyear = p_pstryear
              AND fbrid = p_strbrid
              AND fdoctype = p_strdoctype
              AND finvno = p_strinvno
              AND fslno = p_original_fslno;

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
              AND finvno = p_strinvno;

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
                  AND finvno = p_strinvno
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
$$;
-- dbo.sp_pagezatcapdfa3pending : submitted (fzatcacleared) documents waiting for PDF/A3
--   * INV / INVR use the current tblinvoice columns; its customer column is fcustomerid
--   * finance SI rows are read as 'SI' (the old block asked for 'DN')
--   * customer name falls back to tblaccountcs
--   * tblfintrans has no fintdocno column, so those rows carry 0

CREATE OR REPLACE PROCEDURE dbo.sp_pagezatcapdfa3pending(
	IN p_strmode character varying,
	IN p_rdgdocument smallint,
	IN p_strinvtype character varying DEFAULT NULL::character varying,
	IN p_strfilter character varying DEFAULT NULL::character varying,
	IN p_strfinfilter character varying DEFAULT NULL::character varying,
	INOUT p_result refcursor DEFAULT 'zatcapdfa3pending_cursor'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_strsql text;
    v_filter text;
    v_finfilter text;
    v_invfilter text;
BEGIN

    SET LOCAL datestyle = 'DMY';

    -- An empty string is treated like NULL, so it does not produce invalid SQL
    v_filter := COALESCE(NULLIF(TRIM(p_strfilter), ''), 'TRUE');
    v_finfilter := COALESCE(NULLIF(TRIM(p_strfinfilter), ''), 'TRUE');
    v_invfilter := replace(v_filter, 'fcsaccountid = ', 'fcustomerid = ');

    DROP TABLE IF EXISTS pg_temp.tblrptsalesdet;
    DROP TABLE IF EXISTS pg_temp.tblrptsales;

    CREATE TEMP TABLE tblrptsalesdet
    (
        fcoid varchar(3),
        fyear varchar(4) DEFAULT '0',
        fbrid varchar(3),
        fdoctype varchar(5),
        fdoctypeno varchar(20),
        fdocno varchar(15),
        fslno smallint DEFAULT 0,
        fintdocno integer DEFAULT 0,
        forderno integer DEFAULT 0,
        fdate timestamp without time zone,
        fcustomerid varchar(12),
        fcustomertypeid varchar(4),
        fbillingamtwovat numeric(18,2) DEFAULT 0,
        fscvatamt numeric(18,2) DEFAULT 0,
        fbillingamt numeric(18,2) DEFAULT 0,
        finvdatetime timestamp without time zone,
        finvrcntype varchar(5),
        fdebit numeric(18,2) DEFAULT 0,
        fcredit numeric(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    CREATE TEMP TABLE tblrptsales
    (
        fcoid varchar(3),
        fyear varchar(4) DEFAULT '0',
        fbrid varchar(3),
        fdoctype varchar(8),
        fdoctypeno varchar(20),
        fdocno varchar(15),
        fslno smallint DEFAULT 0,
        fintdocno integer DEFAULT 0,
        forderno integer DEFAULT 0,
        fdate timestamp without time zone,
        fcustomerid varchar(12),
        fcustomertypeid varchar(4),
        fbillingamtwovat numeric(18,2) DEFAULT 0,
        fscvatamt numeric(18,2) DEFAULT 0,
        fbillingamt numeric(18,2) DEFAULT 0,
        finvdatetime timestamp without time zone,
        finvrcntype varchar(5),
        fdebit numeric(18,2) DEFAULT 0,
        fcredit numeric(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    IF p_strmode = 'G' THEN

        IF p_rdgdocument = 0 THEN

            IF p_strinvtype IN ('SI', 'SR') THEN

                v_strsql :=
                    'INSERT INTO tblrptsalesdet
                    (
                        fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno,
                        fdate, fcustomerid, fbillingamtwovat, fscvatamt, fbillingamt,
                        finvdatetime
                    )
                    SELECT
                        fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno,
                        fdate, fcsaccountid, fnetdocamtwovat, fvatamt, fnetdocamt,
                        finvdatetime
                    FROM dbo.tblstocktrans
                    WHERE ' || v_filter ||
                    ' AND fzatcacleared = TRUE';

                EXECUTE v_strsql;

                IF p_strinvtype = 'SI' THEN

                    v_strsql :=
                        'INSERT INTO tblrptsalesdet
                        (
                            fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno,
                            fintdocno, fdate, fcustomerid, fbillingamtwovat, fscvatamt, fbillingamt,
                            finvdatetime, finvrcntype
                        )
                        SELECT
                            fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, MIN(fslno),
                            0, MAX(fdate), MAX(faccountid),
                            SUM(ftaxableamt), SUM(fvatamt),
                            SUM(fdebit),
                            MAX(fcuserdate), MAX(finvrcntype)
                        FROM dbo.tblfintrans
                        WHERE ' || v_finfilter ||
                        ' AND forigin = ''UI''
                          AND fzatcacleared = TRUE
                          AND fdoctype = ''SI''
                        GROUP BY
                            fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno';

                    EXECUTE v_strsql;

                END IF;

            END IF;

            IF p_strinvtype IN ('DN', 'CN') THEN

                v_strsql :=
                    'INSERT INTO tblrptsalesdet
                    (
                        fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno,
                        fintdocno, fdate, fcustomerid, fdebit, fcredit, fbillingamtwovat, fscvatamt,
                        finvdatetime, finvrcntype
                    )
                    SELECT
                        fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, MIN(fslno),
                        0, MAX(fdate), MAX(faccountid),
                        SUM(fdebit), SUM(fcredit),
                        SUM(ftaxableamt), SUM(COALESCE(fvatamt, 0)),
                        MAX(fcuserdate), MAX(finvrcntype)
                    FROM dbo.tblfintrans
                    WHERE ' || v_finfilter ||
                    ' AND forigin = ''UI''
                      AND fzatcacleared = TRUE
                    GROUP BY
                        fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno';

                EXECUTE v_strsql;

                UPDATE tblrptsalesdet SET fbillingamt = fdebit  WHERE fdoctype = 'DN';
                UPDATE tblrptsalesdet SET fbillingamt = fcredit WHERE fdoctype = 'CN';

            END IF;

        ELSE

            v_strsql :=
                'INSERT INTO tblrptsalesdet
                (
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno,
                    fdate, fcustomerid, fbillingamtwovat, fscvatamt, fbillingamt,
                    finvdatetime
                )
                SELECT
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno,
                    fdate, fcsaccountid, fnetdocamtwovat, fvatamt, fnetdocamt,
                    finvdatetime
                FROM dbo.tblstocktrans
                WHERE ' || v_filter ||
                ' AND fdoctype IN (''SI'', ''SR'')
                  AND fzatcacleared = TRUE';

            EXECUTE v_strsql;

            v_strsql :=
                'INSERT INTO tblrptsalesdet
                (
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno,
                    fintdocno, fdate, fcustomerid, fbillingamtwovat, fscvatamt, fbillingamt,
                    finvdatetime, finvrcntype
                )
                SELECT
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, MIN(fslno),
                    0, MAX(fdate), MAX(faccountid),
                    SUM(ftaxableamt), SUM(fvatamt),
                    SUM(fdebit),
                    MAX(fcuserdate), MAX(finvrcntype)
                FROM dbo.tblfintrans
                WHERE ' || v_finfilter ||
                ' AND forigin = ''UI''
                  AND fzatcacleared = TRUE
                  AND fdoctype = ''SI''
                GROUP BY
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno';

            EXECUTE v_strsql;

            v_strsql :=
                'INSERT INTO tblrptsalesdet
                (
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno,
                    fintdocno, fdate, fcustomerid, fdebit, fcredit, fbillingamtwovat, fscvatamt,
                    finvdatetime, finvrcntype
                )
                SELECT
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, MIN(fslno),
                    0, MAX(fdate), MAX(faccountid),
                    SUM(fdebit), SUM(fcredit),
                    SUM(ftaxableamt), SUM(COALESCE(fvatamt, 0)),
                    MAX(fcuserdate), MAX(finvrcntype)
                FROM dbo.tblfintrans
                WHERE ' || v_finfilter ||
                ' AND fdoctype IN (''DN'', ''CN'')
                  AND forigin = ''UI''
                  AND fzatcacleared = TRUE
                GROUP BY
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno';

            EXECUTE v_strsql;

            UPDATE tblrptsalesdet SET fbillingamt = fdebit  WHERE fdoctype = 'DN';
            UPDATE tblrptsalesdet SET fbillingamt = fcredit WHERE fdoctype = 'CN';

        END IF;

        -- INV / INVR: from tblinvoice (One Document and All Documents).
        -- One row per line with the document totals repeated; grouped further down.
        IF p_rdgdocument <> 0 OR p_strinvtype IN ('INV', 'INVR') THEN

            v_strsql :=
                'INSERT INTO tblrptsalesdet
                (
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno,
                    fdate, fcustomerid, fbillingamtwovat, fscvatamt,
                    fbillingamt, finvdatetime
                )
                SELECT
                    fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fslno,
                    fdate, fcustomerid, COALESCE(ftotamtexvat, 0) - COALESCE(fdiscamtexvat, 0),
                    ftotvatamt - COALESCE(fdiscamtvat, 0), ftotamtinvat - COALESCE(fdiscamt, 0), fcuserdate
                FROM dbo.tblinvoice
                WHERE ' || v_invfilter ||
                ' AND fdoctype IN (''INV'', ''INVR'')
                  AND fzatcacleared = TRUE';

            EXECUTE v_strsql;

        END IF;

        UPDATE tblrptsalesdet SET finvrcntype = 'ST' WHERE fdoctype IN ('SI', 'SR', 'INV', 'INVR');
        UPDATE tblrptsalesdet SET finvrcntype = 'ST' WHERE fdoctype = 'DNSIR';

        UPDATE tblrptsalesdet
        SET fcustomertypeid = dbo.getbusinesstype(fcoid, fcustomerid);

        INSERT INTO tblrptsales
        (
            fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, fintdocno,
            fdate, finvdatetime, fcustomerid, fbillingamtwovat, fscvatamt,
            fbillingamt, fcustomertypeid, finvrcntype
        )
        SELECT
            fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno, MAX(fintdocno),
            MAX(fdate), MAX(finvdatetime), MAX(fcustomerid),
            MAX(fbillingamtwovat), MAX(fscvatamt), MAX(fbillingamt),
            MAX(fcustomertypeid), MAX(finvrcntype)
        FROM tblrptsalesdet
        GROUP BY
            fcoid, fyear, fbrid, fdoctype, fdocno, fdoctypeno;

        UPDATE tblrptsales
        SET forderno = CASE fdoctype
                           WHEN 'SI'   THEN 1
                           WHEN 'SR'   THEN 2
                           WHEN 'INV'  THEN 3
                           WHEN 'INVR' THEN 4
                           WHEN 'DN'   THEN 5
                           WHEN 'CN'   THEN 6
                           ELSE 0
                       END;

        OPEN p_result FOR
        SELECT
            a.fcoid,
            a.fyear,
            a.fbrid,
            a.fdoctype,
            a.fdocno,
            a.fdoctypeno,
            a.fintdocno,
            ROW_NUMBER() OVER (
                ORDER BY a.fdate, a.forderno, a.fbrid, a.fintdocno
            ) AS fslno,
            a.fcustomerid,
            a.fcustomertypeid,
            COALESCE(NULLIF(b.faccountname, ''), cs.fcsaccountname) AS faccountname,
            a.fbillingamtwovat,
            a.fscvatamt,
            a.fbillingamt,
            TO_CHAR(a.fdate, 'YYYY-MM-DD') AS fdate,
            TO_CHAR(a.fdate, 'YYYY-MM-DD') AS finvfromdate,
            TO_CHAR(a.fdate, 'YYYY-MM-DD') AS finvtodate,
            TO_CHAR(a.finvdatetime, 'YYYY-MM-DD HH24:MI:SS') AS finvdatetime,
            a.finvrcntype
        FROM tblrptsales a
        LEFT JOIN dbo.tblaccount b
            ON a.fcoid = b.fcoid
           AND a.fcustomerid = b.faccountid
        LEFT JOIN dbo.tblaccountcs cs
            ON a.fcoid = cs.fcoid
           AND a.fcustomerid = cs.fcsaccountid
        ORDER BY a.fdate, a.forderno, a.fbrid, a.fintdocno;

    END IF;

END;
$BODY$;

ALTER PROCEDURE dbo.sp_pagezatcapdfa3pending(character varying, smallint, character varying, character varying, character varying, refcursor)
    OWNER TO postgres;

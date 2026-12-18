-- FUNCTION: dbo.sp_pagesupplierinvoice  (Supplier Invoice, old SP_frmSupplierInvoice)
--
-- Corrected version of the first PostgreSQL port, which could not run:
--   * dbo.isnullorempty() returns boolean (was compared "= 1")
--   * tblsupplierinvoice columns renamed:
--       fdebitaccountid   -> fcreditdebitaccountid
--       famountexclvat    -> famtexvat
--       famountinclvat    -> famtinvat
--       finvdescription   -> fnote
--       fsupplierdate     -> fsupplierinvdate
--       fnetdocamtwovat   -> ftotamtexvat
--       fnetvatamt        -> ftotvatamt
--       fnetdocamt        -> ftotamtinamt
--       fcashsupplierid   -> fmisccsaccountid (+ fmisccs boolean)
--       fsuserid/fsuserdate -> fcuserid/fcuserdate
--     fintdocno, fsuppliername, fsuppliervatno, ftype are not in the table (dropped)
--   * tblfintrans / tblarap: fintdocno -> fdoctypeno, fsuserid/fsuserdate/fuserid/fuserdate
--     -> fcuserid/fcuserdate, fcheckin removed
--   * fyear is varchar in the tables: compared/inserted as pintyear::text
--   * dbo.isarapgroup            -> dbo.isarap
--   * dbo.getpurchasevataccountid_m(coid,'T',brid) -> dbo.getpurchasevataccountid(coid)
--   * supplier ledger line is fgcs 'S' (was 'C'), arap amount negative, status 'N'
--     (same as sp_pagepi)
--   * D mode: tblfindocumentattach has quoted mixed-case columns
--
-- New optional trailing parameters (default NULL, so old callers still work):
--   pstrdoctypeno  -> fdoctypeno of tblsupplierinvoice / tblfintrans / tblarap
--   pstrvatslab    -> fvatslab of the line
-- Adding parameters changes the signature, so the old function is dropped first.

DROP FUNCTION IF EXISTS dbo.sp_pagesupplierinvoice(
    varchar, varchar, smallint, varchar, varchar, varchar, integer, smallint,
    varchar, varchar, varchar, varchar, varchar, varchar, varchar,
    numeric, numeric, numeric, numeric,
    varchar, varchar, varchar, varchar,
    numeric, numeric, numeric,
    varchar, varchar, varchar, varchar
);

CREATE OR REPLACE FUNCTION dbo.sp_pagesupplierinvoice
(
    pstrmode VARCHAR(5),
    pstrcoid VARCHAR(3),
    pintyear SMALLINT,
    pstrbrid VARCHAR(3),
    pstrdoctype VARCHAR(5),
    pstrdocno VARCHAR(15),
    pintdocno INTEGER DEFAULT 0,
    pintmslno SMALLINT DEFAULT 0,
    pdtpdate VARCHAR(10) DEFAULT NULL,
    pstraccountid VARCHAR(12) DEFAULT NULL,
    pstrcashsupplierid VARCHAR(12) DEFAULT NULL,
    pstrsuppliername VARCHAR(100) DEFAULT NULL,
    pstrsuppliervatno VARCHAR(15) DEFAULT NULL,
    pstrsupplierinvno VARCHAR(25) DEFAULT NULL,
    pdtpsupplierdate VARCHAR(10) DEFAULT NULL,
    pnumamountexclvat NUMERIC(18,2) DEFAULT 0,
    pnumvatper NUMERIC(18,2) DEFAULT 0,
    pnumvatamount NUMERIC(18,2) DEFAULT 0,
    pnumamountinclvat NUMERIC(18,2) DEFAULT 0,
    pstrdebitaccountid VARCHAR(12) DEFAULT NULL,
    pstrccid VARCHAR(8) DEFAULT NULL,
    pstrinvdescription VARCHAR(50) DEFAULT NULL,
    pstrgldescription VARCHAR(40) DEFAULT NULL,
    pnumnetdocamtwovat NUMERIC(18,2) DEFAULT 0,
    pnumnetvatamt NUMERIC(18,2) DEFAULT 0,
    pnumnetdocamt NUMERIC(18,2) DEFAULT 0,
    pstruserid VARCHAR(20) DEFAULT NULL,
    pstrcreateduserid VARCHAR(20) DEFAULT NULL,
    pdtpcreateduserdate VARCHAR(30) DEFAULT NULL,
    pstrmenuname VARCHAR(50) DEFAULT NULL,
    pstrdoctypeno VARCHAR(20) DEFAULT NULL,
    pstrvatslab VARCHAR(3) DEFAULT NULL
)
RETURNS SETOF REFCURSOR
LANGUAGE plpgsql
AS $BODY$

DECLARE
    v_intmslno SMALLINT;
    v_pvataccountid VARCHAR(12);
    v_parentaccountid VARCHAR(12);
    v_doctypeno VARCHAR(20);
    v_year VARCHAR(4);

    v_cuserid VARCHAR(30);
    v_cuserdate TIMESTAMP;
    v_muserid VARCHAR(30);
    v_muserdate TIMESTAMP;

    v_result REFCURSOR;
BEGIN

    v_year := pintyear::TEXT;
    v_doctypeno := NULLIF(TRIM(pstrdoctypeno), '');

    -- Creator / modifier (modify passes the original creator)
    IF dbo.isnullorempty(pstrcreateduserid) THEN
        v_cuserid := pstruserid;
        v_cuserdate := NOW();
        v_muserid := NULL;
        v_muserdate := NULL;
    ELSE
        v_cuserid := pstrcreateduserid;
        v_cuserdate := NULLIF(pdtpcreateduserdate, '')::TIMESTAMP;
        v_muserid := pstruserid;
        v_muserdate := NOW();
    END IF;


    -- Get header
    IF pstrmode = 'GetHD' THEN

        OPEN v_result FOR
            SELECT DISTINCT
                fdate,
                fsupplierid,
                fmisccsaccountid   AS fcashsupplierid,
                fsupplierinvno,
                fsupplierinvdate   AS fsupplierdate,
                fnote              AS finvdescription,
                fgldescription,
                ftotamtexvat       AS fnetdocamtwovat,
                ftotvatamt         AS fnetvatamt,
                ftotamtinamt       AS fnetdocamt,
                fcuserid           AS fsuserid,
                fcuserdate         AS fsuserdate,
                fmuserid,
                fmuserdate
            FROM dbo.tblsupplierinvoice
            WHERE fcoid = pstrcoid
              AND fyear = v_year
              AND fbrid = pstrbrid
              AND fdoctype = pstrdoctype
              AND fdocno = pstrdocno;

        RETURN NEXT v_result;
        RETURN;

    END IF;


    -- Get transaction lines
    IF pstrmode = 'GetTL' THEN

        OPEN v_result FOR
            SELECT
                fslno                  AS forgslno,
                fslno,
                fcreditdebitaccountid  AS fdebitaccountid,
                fccid,
                fvatslab,
                famtexvat              AS famountexclvat,
                fvatper,
                fvatamt,
                famtinvat              AS famountinclvat
            FROM dbo.tblsupplierinvoice
            WHERE fcoid = pstrcoid
              AND fyear = v_year
              AND fbrid = pstrbrid
              AND fdoctype = pstrdoctype
              AND fdocno = pstrdocno
            ORDER BY fslno;

        RETURN NEXT v_result;
        RETURN;

    END IF;


    -- Save one line
    IF pstrmode = 'S' THEN

        INSERT INTO dbo.tblsupplierinvoice
        (
            fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdoctypeno,
            fdate, fsupplierid, fmisccs, fmisccsaccountid,
            fsupplierinvno, fsupplierinvdate,
            famtexvat, fvatslab, fvatper, fvatamt, famtinvat,
            fcreditdebitaccountid, fccid, fgldescription, fnote,
            ftotamtexvat, ftotvatamt, ftotamtinamt,
            fcuserid, fcuserdate, fmuserid, fmuserdate
        )
        VALUES
        (
            pstrcoid, v_year, pstrbrid, pstrdoctype, pstrdocno, pintmslno, v_doctypeno,
            pdtpdate::TIMESTAMP, pstraccountid,
            NOT dbo.isnullorempty(pstrcashsupplierid), pstrcashsupplierid,
            pstrsupplierinvno, NULLIF(pdtpsupplierdate, '')::TIMESTAMP,
            COALESCE(pnumamountexclvat, 0), NULLIF(TRIM(pstrvatslab), ''),
            COALESCE(pnumvatper, 0), COALESCE(pnumvatamount, 0),
            COALESCE(pnumamountinclvat, 0),
            pstrdebitaccountid, pstrccid, pstrgldescription, pstrinvdescription,
            COALESCE(pnumnetdocamtwovat, 0), COALESCE(pnumnetvatamt, 0),
            COALESCE(pnumnetdocamt, 0),
            v_cuserid, v_cuserdate, v_muserid, v_muserdate
        );

    END IF;


    -- Post one line: debit the line account (VB ApplySF)
    IF pstrmode = 'SF' THEN

        SELECT COALESCE(MAX(fslno), 0)
          INTO v_intmslno
          FROM dbo.tblfintrans
         WHERE fcoid = pstrcoid
           AND fyear = v_year
           AND fbrid = pstrbrid
           AND fdoctype = pstrdoctype
           AND fdocno = pstrdocno;

        IF COALESCE(pnumamountexclvat, 0) <> 0 THEN

            v_intmslno := v_intmslno + 1;

            INSERT INTO dbo.tblfintrans
            (
                fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdoctypeno,
                fdate, fapplydate,
                faccountid, fgaccountid, fcsaccountid, fgcs,
                fccid, fdescription, fdebit, fcredit,
                forigin, fpost, fyearclose,
                famountexclvat, fvatslab, fvatper, fvatamt,
                fcuserid, fcuserdate, fmuserid, fmuserdate
            )
            VALUES
            (
                pstrcoid, v_year, pstrbrid, pstrdoctype, pstrdocno, v_intmslno, v_doctypeno,
                pdtpdate::TIMESTAMP, pdtpdate::TIMESTAMP,
                pstrdebitaccountid, dbo.getgaccountid(pstrcoid, pstrdebitaccountid), '', 'G',
                pstrccid, pstrgldescription, COALESCE(pnumamountexclvat, 0), 0,
                'UIG', false, false,
                COALESCE(pnumamountexclvat, 0), NULLIF(TRIM(pstrvatslab), ''),
                COALESCE(pnumvatper, 0), COALESCE(pnumvatamount, 0),
                v_cuserid, v_cuserdate, v_muserid, v_muserdate
            );

            IF dbo.isarap(pstrcoid, pstrdebitaccountid) THEN

                INSERT INTO dbo.tblarap
                (
                    fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fslnosub, fdoctypeno,
                    fdate, fapplydate,
                    faccountid, fgaccountid, fgcs, fccid, fdescription,
                    fdocamt, fdebit, fcredit, fpost, fstatus,
                    fcuserid, fcuserdate, fmuserid, fmuserdate
                )
                VALUES
                (
                    pstrcoid, v_year, pstrbrid, pstrdoctype, pstrdocno, v_intmslno, 1, v_doctypeno,
                    pdtpdate::TIMESTAMP, pdtpdate::TIMESTAMP,
                    pstrdebitaccountid, dbo.getgaccountid(pstrcoid, pstrdebitaccountid), 'G',
                    pstrccid, pstrgldescription,
                    COALESCE(pnumamountexclvat, 0), COALESCE(pnumamountexclvat, 0), 0,
                    false, 'U',
                    v_cuserid, v_cuserdate, v_muserid, v_muserdate
                );

            END IF;

        END IF;

    END IF;


    -- Post VAT and the supplier ledger line (VB ApplySFG)
    IF pstrmode = 'SFG' THEN

        SELECT COALESCE(MAX(fslno), 0)
          INTO v_intmslno
          FROM dbo.tblfintrans
         WHERE fcoid = pstrcoid
           AND fyear = v_year
           AND fbrid = pstrbrid
           AND fdoctype = pstrdoctype
           AND fdocno = pstrdocno;

        IF COALESCE(pnumnetvatamt, 0) <> 0 THEN

            v_intmslno := v_intmslno + 1;
            v_pvataccountid := dbo.getpurchasevataccountid(pstrcoid);

            INSERT INTO dbo.tblfintrans
            (
                fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdoctypeno,
                fdate, fapplydate,
                faccountid, fgaccountid, fcsaccountid, fgcs,
                fdescription, fdebit, fcredit,
                forigin, fpost, fyearclose,
                fcuserid, fcuserdate, fmuserid, fmuserdate
            )
            VALUES
            (
                pstrcoid, v_year, pstrbrid, pstrdoctype, pstrdocno, v_intmslno, v_doctypeno,
                pdtpdate::TIMESTAMP, pdtpdate::TIMESTAMP,
                v_pvataccountid, dbo.getgaccountid(pstrcoid, v_pvataccountid), '', 'G',
                pstrgldescription, COALESCE(pnumnetvatamt, 0), 0,
                'UIG', false, false,
                v_cuserid, v_cuserdate, v_muserid, v_muserdate
            );

        END IF;

        IF COALESCE(pnumnetdocamt, 0) <> 0 THEN

            IF dbo.isnullorempty(pstraccountid) THEN
                RAISE EXCEPTION 'sp_pagesupplierinvoice: supplier account is required to post the supplier entry';
            END IF;

            v_intmslno := v_intmslno + 1;
            v_parentaccountid := dbo.getparentcsaccountid(pstrcoid, pstraccountid);

            INSERT INTO dbo.tblfintrans
            (
                fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdoctypeno,
                fdate, fapplydate,
                faccountid, fgaccountid, fcsaccountid, fgcs,
                fdescription, fdebit, fcredit,
                forigin, fpost, fyearclose,
                fcuserid, fcuserdate, fmuserid, fmuserdate
            )
            VALUES
            (
                pstrcoid, v_year, pstrbrid, pstrdoctype, pstrdocno, v_intmslno, v_doctypeno,
                pdtpdate::TIMESTAMP, pdtpdate::TIMESTAMP,
                pstraccountid, v_parentaccountid, pstraccountid, 'S',
                pstrgldescription, 0, COALESCE(pnumnetdocamt, 0),
                'UI', false, false,
                v_cuserid, v_cuserdate, v_muserid, v_muserdate
            );

            IF dbo.isap(pstrcoid, pstraccountid) THEN

                INSERT INTO dbo.tblarap
                (
                    fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fslnosub, fdoctypeno,
                    fdate, fapplydate,
                    faccountid, fgaccountid, fcsaccountid, fgcs, fdescription,
                    fdocamt, fdebit, fcredit, fpost, fstatus,
                    fcuserid, fcuserdate, fmuserid, fmuserdate
                )
                VALUES
                (
                    pstrcoid, v_year, pstrbrid, pstrdoctype, pstrdocno, v_intmslno, 1, v_doctypeno,
                    pdtpdate::TIMESTAMP, pdtpdate::TIMESTAMP,
                    pstraccountid, v_parentaccountid, pstraccountid, 'S', pstrgldescription,
                    -COALESCE(pnumnetdocamt, 0), 0, COALESCE(pnumnetdocamt, 0),
                    false, 'N',
                    v_cuserid, v_cuserdate, v_muserid, v_muserdate
                );

            END IF;

        END IF;

    END IF;


    -- Delete the invoice and its postings (before re-saving)
    IF pstrmode = 'D1' THEN

        DELETE FROM dbo.tblsupplierinvoice
         WHERE fcoid = pstrcoid AND fyear = v_year AND fbrid = pstrbrid
           AND fdoctype = pstrdoctype AND fdocno = pstrdocno;

        DELETE FROM dbo.tblfintrans
         WHERE fcoid = pstrcoid AND fyear = v_year AND fbrid = pstrbrid
           AND fdoctype = pstrdoctype AND fdocno = pstrdocno;

        DELETE FROM dbo.tblarap
         WHERE fcoid = pstrcoid AND fyear = v_year AND fbrid = pstrbrid
           AND fdoctype = pstrdoctype AND fdocno = pstrdocno;

    END IF;


    -- Delete the invoice with its attachments
    IF pstrmode = 'D' THEN

        DELETE FROM dbo.tblsupplierinvoice
         WHERE fcoid = pstrcoid AND fyear = v_year AND fbrid = pstrbrid
           AND fdoctype = pstrdoctype AND fdocno = pstrdocno;

        DELETE FROM dbo.tblfintrans
         WHERE fcoid = pstrcoid AND fyear = v_year AND fbrid = pstrbrid
           AND fdoctype = pstrdoctype AND fdocno = pstrdocno;

        DELETE FROM dbo.tblarap
         WHERE fcoid = pstrcoid AND fyear = v_year AND fbrid = pstrbrid
           AND fdoctype = pstrdoctype AND fdocno = pstrdocno;

        DELETE FROM dbo.tblfindocumentattach
         WHERE "fCoID" = pstrcoid AND "fYear" = pintyear AND "fBrID" = pstrbrid
           AND "fDocType" = pstrdoctype AND "fDocNo" = pstrdocno;

    END IF;

    RETURN;

END;
$BODY$;

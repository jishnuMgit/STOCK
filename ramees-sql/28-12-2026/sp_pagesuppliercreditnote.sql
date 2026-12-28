-- =====================================================================
-- SUPPLIER CREDIT NOTE  (old clsSupplierInvoiceRefund / SP_frmSupplierInvoiceRefund)
-- Run the whole script once. Safe to re-run.
--
--   1. tblsupplierinvoice.fsino   : "SI Entry No." of the credit note
--   2. dbo.sp_pagesuppliercreditnote
--   3. Document type SCN + its numbering (copied from the SINV setup)
--
-- The credit note shares dbo.tblsupplierinvoice with the Supplier Invoice
-- (fdoctype = 'SCN') and posts the reverse of it:
--   line account : CREDIT  (amount excl. VAT)
--   VAT account  : CREDIT  (VAT amount)
--   supplier     : DEBIT   (amount incl. VAT)
-- =====================================================================

BEGIN;

ALTER TABLE dbo.tblsupplierinvoice
    ADD COLUMN IF NOT EXISTS fsino character varying(14);


-- an earlier copy of this script created it as a function: remove that first
DO $drop$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_proc
                WHERE proname = 'sp_pagesuppliercreditnote'
                  AND pronamespace = 'dbo'::regnamespace
                  AND prokind = 'f') THEN
        DROP FUNCTION dbo.sp_pagesuppliercreditnote;
    END IF;
END
$drop$;

-- GetHD / GetTL: CALL it in a transaction, then FETCH ALL from the cursor named in p_result
CREATE OR REPLACE PROCEDURE dbo.sp_pagesuppliercreditnote
(
    p_str_mode                 VARCHAR,
    p_gstr_co_id               VARCHAR,
    p_gint_year                SMALLINT,
    p_str_br_id                VARCHAR,
    p_str_doc_type             VARCHAR,
    p_str_doc_no               VARCHAR,
    p_int_doc_no               INTEGER  DEFAULT 0,
    p_int_m_sl_no              SMALLINT DEFAULT 0,
    p_dtp_date                 VARCHAR  DEFAULT NULL,   -- yyyy-mm-dd
    p_str_account_id           VARCHAR  DEFAULT NULL,   -- supplier
    p_strstr_cash_supplier_id  VARCHAR  DEFAULT NULL,
    p_str_supplier_name        VARCHAR  DEFAULT NULL,
    p_str_supplier_vat_no      VARCHAR  DEFAULT NULL,
    p_str_supplier_inv_no      VARCHAR  DEFAULT NULL,
    p_dtp_supplier_date        VARCHAR  DEFAULT NULL,
    p_num_amount_excl_vat      NUMERIC  DEFAULT 0,
    p_num_vat_per              NUMERIC  DEFAULT 0,
    p_num_vat_amount           NUMERIC  DEFAULT 0,
    p_num_amount_incl_vat      NUMERIC  DEFAULT 0,
    p_str_debit_account_id     VARCHAR  DEFAULT NULL,   -- line account (credited here)
    p_str_cc_id                VARCHAR  DEFAULT NULL,
    p_str_inv_description      VARCHAR  DEFAULT NULL,   -- Refund Note
    p_str_gl_description       VARCHAR  DEFAULT NULL,
    p_num_net_doc_amt_wo_vat   NUMERIC  DEFAULT 0,
    p_num_net_vat_amt          NUMERIC  DEFAULT 0,
    p_num_net_doc_amt          NUMERIC  DEFAULT 0,
    p_gstr_user_id             VARCHAR  DEFAULT NULL,
    p_str_created_user_id      VARCHAR  DEFAULT NULL,
    p_dtp_created_user_date    VARCHAR  DEFAULT NULL,
    p_str_si_no                VARCHAR  DEFAULT NULL,
    p_str_menu_name            VARCHAR  DEFAULT NULL,
    p_str_doc_type_no          VARCHAR  DEFAULT NULL,
    p_str_vat_slab             VARCHAR  DEFAULT NULL,
    INOUT p_result             refcursor DEFAULT NULL
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_intmslno          SMALLINT;
    v_pvataccountid     VARCHAR(12);
    v_parentaccountid   VARCHAR(12);
    v_doctypeno         VARCHAR(20);
    v_year              VARCHAR(4);

    v_cuserid           VARCHAR(30);
    v_cuserdate         TIMESTAMP;
    v_muserid           VARCHAR(30);
    v_muserdate         TIMESTAMP;
BEGIN

    v_year := p_gint_year::TEXT;
    v_doctypeno := NULLIF(TRIM(p_str_doc_type_no), '');

    -- Creator / modifier (modify passes the original creator)
    IF dbo.isnullorempty(p_str_created_user_id) THEN
        v_cuserid := p_gstr_user_id;
        v_cuserdate := NOW();
        v_muserid := NULL;
        v_muserdate := NULL;
    ELSE
        v_cuserid := p_str_created_user_id;
        v_cuserdate := NULLIF(p_dtp_created_user_date, '')::TIMESTAMP;
        v_muserid := p_gstr_user_id;
        v_muserdate := NOW();
    END IF;


    -- Get header
    IF p_str_mode = 'GetHD' THEN

        OPEN p_result FOR
            SELECT DISTINCT
                fdate,
                fsupplierid,
                fmisccsaccountid   AS fcashsupplierid,
                fsupplierinvno,
                fsupplierinvdate   AS fsupplierdate,
                fnote              AS finvdescription,
                fgldescription,
                fsino,
                ftotamtexvat       AS fnetdocamtwovat,
                ftotvatamt         AS fnetvatamt,
                ftotamtinamt       AS fnetdocamt,
                fcuserid           AS fsuserid,
                fcuserdate         AS fsuserdate,
                fmuserid,
                fmuserdate
            FROM dbo.tblsupplierinvoice
            WHERE fcoid = p_gstr_co_id
              AND fyear = v_year
              AND fbrid = p_str_br_id
              AND fdoctype = p_str_doc_type
              AND fdocno = p_str_doc_no;

        RETURN;

    END IF;


    -- Get transaction lines
    IF p_str_mode = 'GetTL' THEN

        OPEN p_result FOR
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
            WHERE fcoid = p_gstr_co_id
              AND fyear = v_year
              AND fbrid = p_str_br_id
              AND fdoctype = p_str_doc_type
              AND fdocno = p_str_doc_no
            ORDER BY fslno;

        RETURN;

    END IF;


    -- Save one line
    IF p_str_mode = 'S' THEN

        INSERT INTO dbo.tblsupplierinvoice
        (
            fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdoctypeno,
            fdate, fsupplierid, fmisccs, fmisccsaccountid,
            fsupplierinvno, fsupplierinvdate, fsino,
            famtexvat, fvatslab, fvatper, fvatamt, famtinvat,
            fcreditdebitaccountid, fccid, fgldescription, fnote,
            ftotamtexvat, ftotvatamt, ftotamtinamt,
            fcuserid, fcuserdate, fmuserid, fmuserdate
        )
        VALUES
        (
            p_gstr_co_id, v_year, p_str_br_id, p_str_doc_type, p_str_doc_no, p_int_m_sl_no, v_doctypeno,
            p_dtp_date::TIMESTAMP, p_str_account_id,
            NOT dbo.isnullorempty(p_strstr_cash_supplier_id), p_strstr_cash_supplier_id,
            p_str_supplier_inv_no, NULLIF(p_dtp_supplier_date, '')::TIMESTAMP,
            NULLIF(TRIM(p_str_si_no), ''),
            COALESCE(p_num_amount_excl_vat, 0), NULLIF(TRIM(p_str_vat_slab), ''),
            COALESCE(p_num_vat_per, 0), COALESCE(p_num_vat_amount, 0),
            COALESCE(p_num_amount_incl_vat, 0),
            p_str_debit_account_id, p_str_cc_id, p_str_gl_description, p_str_inv_description,
            COALESCE(p_num_net_doc_amt_wo_vat, 0), COALESCE(p_num_net_vat_amt, 0),
            COALESCE(p_num_net_doc_amt, 0),
            v_cuserid, v_cuserdate, v_muserid, v_muserdate
        );

    END IF;


    -- Post one line: CREDIT the line account (VB ApplySF)
    IF p_str_mode = 'SF' THEN

        SELECT COALESCE(MAX(fslno), 0)
          INTO v_intmslno
          FROM dbo.tblfintrans
         WHERE fcoid = p_gstr_co_id
           AND fyear = v_year
           AND fbrid = p_str_br_id
           AND fdoctype = p_str_doc_type
           AND fdocno = p_str_doc_no;

        IF COALESCE(p_num_amount_excl_vat, 0) <> 0 THEN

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
                p_gstr_co_id, v_year, p_str_br_id, p_str_doc_type, p_str_doc_no, v_intmslno, v_doctypeno,
                p_dtp_date::TIMESTAMP, p_dtp_date::TIMESTAMP,
                p_str_debit_account_id, dbo.getgaccountid(p_gstr_co_id, p_str_debit_account_id), '', 'G',
                p_str_cc_id, p_str_gl_description, 0, COALESCE(p_num_amount_excl_vat, 0),
                'UIG', false, false,
                COALESCE(p_num_amount_excl_vat, 0), NULLIF(TRIM(p_str_vat_slab), ''),
                COALESCE(p_num_vat_per, 0), COALESCE(p_num_vat_amount, 0),
                v_cuserid, v_cuserdate, v_muserid, v_muserdate
            );

            IF dbo.isarap(p_gstr_co_id, p_str_debit_account_id) THEN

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
                    p_gstr_co_id, v_year, p_str_br_id, p_str_doc_type, p_str_doc_no, v_intmslno, 1, v_doctypeno,
                    p_dtp_date::TIMESTAMP, p_dtp_date::TIMESTAMP,
                    p_str_debit_account_id, dbo.getgaccountid(p_gstr_co_id, p_str_debit_account_id), 'G',
                    p_str_cc_id, p_str_gl_description,
                    -COALESCE(p_num_amount_excl_vat, 0), 0, COALESCE(p_num_amount_excl_vat, 0),
                    false, 'U',
                    v_cuserid, v_cuserdate, v_muserid, v_muserdate
                );

            END IF;

        END IF;

    END IF;


    -- Post VAT and the supplier ledger line (VB ApplySFG)
    IF p_str_mode = 'SFG' THEN

        SELECT COALESCE(MAX(fslno), 0)
          INTO v_intmslno
          FROM dbo.tblfintrans
         WHERE fcoid = p_gstr_co_id
           AND fyear = v_year
           AND fbrid = p_str_br_id
           AND fdoctype = p_str_doc_type
           AND fdocno = p_str_doc_no;

        IF COALESCE(p_num_net_vat_amt, 0) <> 0 THEN

            v_intmslno := v_intmslno + 1;
            -- same VAT account the Supplier Invoice debits, so the two cancel
            v_pvataccountid := dbo.getpurchasevataccountid(p_gstr_co_id);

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
                p_gstr_co_id, v_year, p_str_br_id, p_str_doc_type, p_str_doc_no, v_intmslno, v_doctypeno,
                p_dtp_date::TIMESTAMP, p_dtp_date::TIMESTAMP,
                v_pvataccountid, dbo.getgaccountid(p_gstr_co_id, v_pvataccountid), '', 'G',
                p_str_gl_description, 0, COALESCE(p_num_net_vat_amt, 0),
                'UIG', false, false,
                v_cuserid, v_cuserdate, v_muserid, v_muserdate
            );

        END IF;

        IF COALESCE(p_num_net_doc_amt, 0) <> 0 THEN

            IF dbo.isnullorempty(p_str_account_id) THEN
                RAISE EXCEPTION 'sp_pagesuppliercreditnote: supplier account is required to post the supplier entry';
            END IF;

            v_intmslno := v_intmslno + 1;
            v_parentaccountid := dbo.getparentcsaccountid(p_gstr_co_id, p_str_account_id);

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
                p_gstr_co_id, v_year, p_str_br_id, p_str_doc_type, p_str_doc_no, v_intmslno, v_doctypeno,
                p_dtp_date::TIMESTAMP, p_dtp_date::TIMESTAMP,
                p_str_account_id, v_parentaccountid, p_str_account_id, 'S',
                p_str_gl_description, COALESCE(p_num_net_doc_amt, 0), 0,
                'UI', false, false,
                v_cuserid, v_cuserdate, v_muserid, v_muserdate
            );

            IF dbo.isap(p_gstr_co_id, p_str_account_id) THEN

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
                    p_gstr_co_id, v_year, p_str_br_id, p_str_doc_type, p_str_doc_no, v_intmslno, 1, v_doctypeno,
                    p_dtp_date::TIMESTAMP, p_dtp_date::TIMESTAMP,
                    p_str_account_id, v_parentaccountid, p_str_account_id, 'S', p_str_gl_description,
                    COALESCE(p_num_net_doc_amt, 0), COALESCE(p_num_net_doc_amt, 0), 0,
                    false, 'U',
                    v_cuserid, v_cuserdate, v_muserid, v_muserdate
                );

            END IF;

        END IF;

    END IF;


    -- D1: delete the document and its postings (before re-saving)
    -- D : delete, with attachments
    IF p_str_mode IN ('D1', 'D') THEN

        DELETE FROM dbo.tblsupplierinvoice
         WHERE fcoid = p_gstr_co_id AND fyear = v_year AND fbrid = p_str_br_id
           AND fdoctype = p_str_doc_type AND fdocno = p_str_doc_no;

        DELETE FROM dbo.tblfintrans
         WHERE fcoid = p_gstr_co_id AND fyear = v_year AND fbrid = p_str_br_id
           AND fdoctype = p_str_doc_type AND fdocno = p_str_doc_no;

        DELETE FROM dbo.tblarap
         WHERE fcoid = p_gstr_co_id AND fyear = v_year AND fbrid = p_str_br_id
           AND fdoctype = p_str_doc_type AND fdocno = p_str_doc_no;

        IF p_str_mode = 'D' THEN
            DELETE FROM dbo.tblfindocumentattach
             WHERE "fCoID" = p_gstr_co_id AND "fYear" = p_gint_year AND "fBrID" = p_str_br_id
               AND "fDocType" = p_str_doc_type AND "fDocNo" = p_str_doc_no;
        END IF;

    END IF;

    RETURN;

END;
$procedure$;


-- Document type (posting uses it) ...
INSERT INTO dbo.tbldocument (fcoid, fdoctype, fmoduleid, fdocname, ftobepost, fpositionno)
SELECT fcoid, 'SCN', fmoduleid, 'Supplier Credit Note', ftobepost, fpositionno
  FROM dbo.tbldocument
 WHERE fdoctype = 'SINV'
ON CONFLICT (fcoid, fdoctype) DO NOTHING;

-- ... and its Entry No. setup, one per company / year / branch that has SINV
INSERT INTO dbo.tbldocumentno
    (fcoid, fyear, fbrid, fdoctype, fmoduleid, fdocnoprefix, fstartseqno, fseqnolen, fdocnolen,
     fstrictserialseqno, fseqnoincrementmode, fseqnoresetmode, fprintaftersave, fpositionno,
     fcuserid, fcuserdate)
SELECT fcoid, fyear, fbrid, 'SCN', fmoduleid, fdocnoprefix, fstartseqno, fseqnolen, fdocnolen,
       fstrictserialseqno, fseqnoincrementmode, fseqnoresetmode, fprintaftersave, fpositionno,
       fcuserid, NOW()
  FROM dbo.tbldocumentno
 WHERE fdoctype = 'SINV'
ON CONFLICT (fcoid, fyear, fbrid, fdoctype) DO NOTHING;

COMMIT;


-- check
SELECT fcoid, fyear, fbrid, fdoctype, fdocnoprefix, fstartseqno, fseqnolen
  FROM dbo.tbldocumentno
 WHERE fdoctype = 'SCN';

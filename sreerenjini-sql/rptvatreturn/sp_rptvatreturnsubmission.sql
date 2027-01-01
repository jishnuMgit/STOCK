-- =====================================================================
-- dbo.sp_rptvatreturnsubmission   (VAT Return, SUBMISSION button)
-- One page: Sales and Purchases added up, checked against the accounts.
--
-- HOW IT WORKS
--   STEP 1  collect every document line (sales and purchases) in one list
--   STEP 2  write the SALES part of the page, line by line from the top
--   STEP 3  write the PURCHASE part the same way
--   STEP 4  give the page back
--
-- THE PAGE, FOR EACH SIDE
--   for each VAT % (highest first):  one line per document, then the total of that VAT %
--   then:  TOTAL  /  IN TRIAL BALANCE (what the accounts show)  /  DIFFERENCE
--
-- Change the two account lists in DECLARE if your sales or purchase accounts are different.
--
-- Called from the backend:  Backend/services/Finance/Report/VATReturn/rptVATReturnService.ts
--   CALL dbo.sp_rptvatreturnsubmission('01', 0, 'JD', NULL, '2027-01-01', '2027-01-31', 'cur_vatsubmission');
-- =====================================================================

-- removed first, so running this file again never fails
DROP PROCEDURE IF EXISTS dbo.sp_rptvatreturnsubmission(character varying, integer, character varying, character varying[], date, date, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptvatreturnsubmission(
    IN    p_pstrcoid        character varying,     -- company, e.g. '01'
    IN    p_rdgbranch       integer,               -- 0 = One Branch, 1 = All Branches
    IN    p_lkpbranch       character varying,     -- the branch, for One Branch
    IN    p_userbranches    character varying[],   -- the user's branches, for All Branches
    IN    p_dtpfromdate     date,                  -- From Date
    IN    p_dtptodate       date,                  -- To Date
    INOUT p_cursor          refcursor)             -- the rows are read from this cursor
 LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_salesaccounts     text[] := '{3101%}';
    v_purchaseaccounts  text[] := '{3301%,3302%,3303%,3401%,3402%,3403%}';

    v_vatper    numeric;    -- the VAT % being written
    v_amount    numeric;    -- total of the documents, without VAT
    v_vat       numeric;    -- total VAT of the documents
    v_books     numeric;    -- what the accounts show
BEGIN

    -- =================================================================
    -- STEP 1: every document line in one list
    -- =================================================================
    DROP TABLE IF EXISTS tmp_vatlines;

    CREATE TEMP TABLE tmp_vatlines (
        fpart       varchar,    -- SALES or PURCHASE
        forderno    integer,    -- which document is printed first
        fdocname    varchar,    -- INVOICE, CREDIT NOTE ...
        fvatper     numeric,    -- VAT %
        famtexvat   numeric,    -- amount without VAT
        fvatamt     numeric     -- VAT amount
    ) ON COMMIT DROP;

    -- Invoices
    INSERT INTO tmp_vatlines
    SELECT 'SALES', 1, 'INVOICE', COALESCE(fvatper, 0), COALESCE(famtexvat, 0), COALESCE(fvatamt, 0)
      FROM dbo.tblinvoice
     WHERE fcoid = p_pstrcoid AND fdoctype = 'INV'
       AND fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND ((p_rdgbranch = 0 AND fbrid = p_lkpbranch) OR (p_rdgbranch = 1 AND fbrid = ANY (p_userbranches)));

    -- Credit Notes (a minus)
    INSERT INTO tmp_vatlines
    SELECT 'SALES', 2, 'CREDIT NOTE', COALESCE(fvatper, 0), -COALESCE(famtexvat, 0), -COALESCE(fvatamt, 0)
      FROM dbo.tblinvoice
     WHERE fcoid = p_pstrcoid AND fdoctype = 'INVR'
       AND fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND ((p_rdgbranch = 0 AND fbrid = p_lkpbranch) OR (p_rdgbranch = 1 AND fbrid = ANY (p_userbranches)));

    -- Debit Notes: to a customer it is a sale, to a supplier it is a minus on purchases
    INSERT INTO tmp_vatlines
    SELECT CASE c.fcs WHEN 'C' THEN 'SALES' ELSE 'PURCHASE' END,
           CASE c.fcs WHEN 'C' THEN 3 ELSE 1 END,
           'DEBIT NOTE',
           COALESCE(t.fvatper, 0),
           COALESCE(t.ftaxableamt, 0) * CASE c.fcs WHEN 'C' THEN 1 ELSE -1 END,
           COALESCE(t.fvatamt, 0)     * CASE c.fcs WHEN 'C' THEN 1 ELSE -1 END
      FROM dbo.tblfintrans t
      JOIN (SELECT DISTINCT fcsaccountid, fcs FROM dbo.tblaccountcs
             WHERE fcoid = p_pstrcoid AND fcs IN ('C', 'S')) c ON c.fcsaccountid = t.faccountid
     WHERE t.fcoid = p_pstrcoid AND t.fdoctype = 'DN'
       AND t.forigin = 'UI'                          -- only the lines the user typed
       AND t.fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND ((p_rdgbranch = 0 AND t.fbrid = p_lkpbranch) OR (p_rdgbranch = 1 AND t.fbrid = ANY (p_userbranches)));

    -- Supplier Invoices
    INSERT INTO tmp_vatlines
    SELECT 'PURCHASE', 2, 'SUPPLIER INVOICE', COALESCE(fvatper, 0), COALESCE(famtexvat, 0), COALESCE(fvatamt, 0)
      FROM dbo.tblsupplierinvoice
     WHERE fcoid = p_pstrcoid AND fdoctype = 'SINV'
       AND fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND ((p_rdgbranch = 0 AND fbrid = p_lkpbranch) OR (p_rdgbranch = 1 AND fbrid = ANY (p_userbranches)));

    -- Supplier Credit Notes (a minus)
    INSERT INTO tmp_vatlines
    SELECT 'PURCHASE', 3, 'SUPPLIER CREDIT NOTE', COALESCE(fvatper, 0), -COALESCE(famtexvat, 0), -COALESCE(fvatamt, 0)
      FROM dbo.tblsupplierinvoice
     WHERE fcoid = p_pstrcoid AND fdoctype = 'SCN'
       AND fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND ((p_rdgbranch = 0 AND fbrid = p_lkpbranch) OR (p_rdgbranch = 1 AND fbrid = ANY (p_userbranches)));


    -- the empty page. Lines are printed in the order they are written (fsrno counts 1, 2, 3 ...)
    -- fstyle: ROW normal, TOTAL grey and blue, DIFF red, BLANK empty line
    DROP TABLE IF EXISTS tmp_vatpage;

    CREATE TEMP TABLE tmp_vatpage (
        fsrno         serial,
        fstyle        varchar,
        fdescription  varchar,
        famtexvat     numeric,
        fvatamt       numeric
    ) ON COMMIT DROP;


    -- =================================================================
    -- STEP 2: SALES
    -- =================================================================
    FOR v_vatper IN SELECT DISTINCT fvatper FROM tmp_vatlines WHERE fpart = 'SALES' ORDER BY fvatper DESC
    LOOP
        -- one line per document   (trim_scale writes 15.00 as 15)
        INSERT INTO tmp_vatpage (fstyle, fdescription, famtexvat, fvatamt)
        SELECT 'ROW', fdocname || ' WITH ' || trim_scale(round(v_vatper, 2)) || '% VAT', SUM(famtexvat), SUM(fvatamt)
          FROM tmp_vatlines
         WHERE fpart = 'SALES' AND fvatper = v_vatper
         GROUP BY forderno, fdocname
         ORDER BY forderno;

        -- the total of this VAT %
        INSERT INTO tmp_vatpage (fstyle, fdescription, famtexvat, fvatamt)
        SELECT 'TOTAL',
               CASE WHEN v_vatper = 0 THEN 'ZERO RATED SALES'
                    ELSE 'STANDARD SALES WITH ' || trim_scale(round(v_vatper, 2)) || ' %' END,
               SUM(famtexvat), SUM(fvatamt)
          FROM tmp_vatlines
         WHERE fpart = 'SALES' AND fvatper = v_vatper;
    END LOOP;

    -- total of the documents
    SELECT COALESCE(SUM(famtexvat), 0), COALESCE(SUM(fvatamt), 0)
      INTO v_amount, v_vat
      FROM tmp_vatlines
     WHERE fpart = 'SALES';

    -- what the sales accounts show
    SELECT COALESCE(SUM(fcredit - fdebit), 0)
      INTO v_books
      FROM dbo.tblfintrans
     WHERE fcoid = p_pstrcoid AND fdoctype IN ('INV', 'INVR', 'DN')
       AND faccountid LIKE ANY (v_salesaccounts)
       AND fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND ((p_rdgbranch = 0 AND fbrid = p_lkpbranch) OR (p_rdgbranch = 1 AND fbrid = ANY (p_userbranches)));

    INSERT INTO tmp_vatpage (fstyle, fdescription, famtexvat, fvatamt) VALUES
        ('TOTAL', 'TOTAL SALES', v_amount, v_vat),
        ('ROW',   'SALES IN TRIAL BALANCE', v_books, 0),
        ('DIFF',  'DIFFERENCE BETWEEN SALES & SALES IN TRIAL BALANCE', v_amount - v_books, 0),
        ('BLANK', '', NULL, NULL);


    -- =================================================================
    -- STEP 3: PURCHASES
    -- =================================================================
    FOR v_vatper IN SELECT DISTINCT fvatper FROM tmp_vatlines WHERE fpart = 'PURCHASE' ORDER BY fvatper DESC
    LOOP
        INSERT INTO tmp_vatpage (fstyle, fdescription, famtexvat, fvatamt)
        SELECT 'ROW', fdocname || ' WITH ' || trim_scale(round(v_vatper, 2)) || '% VAT', SUM(famtexvat), SUM(fvatamt)
          FROM tmp_vatlines
         WHERE fpart = 'PURCHASE' AND fvatper = v_vatper
         GROUP BY forderno, fdocname
         ORDER BY forderno;

        INSERT INTO tmp_vatpage (fstyle, fdescription, famtexvat, fvatamt)
        SELECT 'TOTAL',
               CASE WHEN v_vatper = 0 THEN 'ZERO RATED PURCHASE'
                    ELSE 'STANDARD PURCHASE WITH ' || trim_scale(round(v_vatper, 2)) || '% VAT' END,
               SUM(famtexvat), SUM(fvatamt)
          FROM tmp_vatlines
         WHERE fpart = 'PURCHASE' AND fvatper = v_vatper;
    END LOOP;

    SELECT COALESCE(SUM(famtexvat), 0), COALESCE(SUM(fvatamt), 0)
      INTO v_amount, v_vat
      FROM tmp_vatlines
     WHERE fpart = 'PURCHASE';

    -- what the purchase accounts show
    SELECT COALESCE(SUM(fdebit - fcredit), 0)
      INTO v_books
      FROM dbo.tblfintrans
     WHERE fcoid = p_pstrcoid AND fdoctype IN ('SINV', 'SCN', 'DN')
       AND faccountid LIKE ANY (v_purchaseaccounts)
       AND fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND ((p_rdgbranch = 0 AND fbrid = p_lkpbranch) OR (p_rdgbranch = 1 AND fbrid = ANY (p_userbranches)));

    INSERT INTO tmp_vatpage (fstyle, fdescription, famtexvat, fvatamt) VALUES
        ('TOTAL', 'TOTAL PURCHASE', v_amount, v_vat),
        ('ROW',   'PURCHASE IN TRIAL BALANCE', v_books, 0),
        ('DIFF',  'DIFFERENCE BETWEEN PURCHASE & PURCHASE IN TRIAL BALANCE', v_amount - v_books, 0);


    -- =================================================================
    -- STEP 4: give the page back
    -- =================================================================
    OPEN p_cursor FOR
    SELECT fstyle,
           fdescription,
           famtexvat::numeric(18,2)  AS famtexvat,
           fvatamt::numeric(18,2)    AS fvatamt
      FROM tmp_vatpage
     ORDER BY fsrno;

END;
$procedure$;

-- =====================================================================
-- dbo.sp_rptvatreturnpurchase   (VAT Return report, PURCHASE)
-- The Print button with "Purchase" chosen, Detail and Summary.
--
-- HOW IT WORKS
--   STEP 1  make an empty working table
--   STEP 2  put the Supplier Invoices in it
--   STEP 3  put the Supplier Credit Notes in it (as a minus)
--   STEP 4  put the Debit Notes to suppliers in it (as a minus)
--   STEP 5  add the supplier's name and VAT No.
--   STEP 6  for a cash supplier, use the cash supplier's own ID, name and VAT No.
--   STEP 7  add the heading
--   STEP 8  give the rows back: Detail = every line, Summary = one row per document and VAT %
--
-- HEADINGS
--   Detail    "SUPPLIER INVOICE"
--   Summary   "SUPPLIER INVOICE WITH 15% VAT"
--
-- Called from the backend:  Backend/services/Finance/Report/VATReturn/rptVATReturnService.ts
--   CALL dbo.sp_rptvatreturnpurchase('01', 0, 'JD', NULL, 1, '2027-01-01', '2027-01-31', 'cur_rptvatreturn');
-- =====================================================================

-- removed first, so running this file again never fails
DROP PROCEDURE IF EXISTS dbo.sp_rptvatreturnpurchase(character varying, integer, character varying, character varying[], integer, date, date, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptvatreturnpurchase(
    IN    p_pstrcoid        character varying,     -- company, e.g. '01'
    IN    p_rdgbranch       integer,               -- 0 = One Branch, 1 = All Branches
    IN    p_lkpbranch       character varying,     -- the branch, for One Branch
    IN    p_userbranches    character varying[],   -- the user's branches, for All Branches
    IN    p_rdgdetorsum     integer,               -- 0 = Detail, 1 = Summary
    IN    p_dtpfromdate     date,                  -- From Date
    IN    p_dtptodate       date,                  -- To Date
    INOUT p_cursor          refcursor)             -- the rows are read from this cursor
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    -- STEP 1: an empty working table (it is removed by itself when the report is finished)
    DROP TABLE IF EXISTS tmp_vatpurchase;

    CREATE TEMP TABLE tmp_vatpurchase (
        fgroupno          integer,    -- 1 Supplier Invoice, 2 Supplier Credit Note, 3 Debit Note
        fgroupname        varchar,    -- the heading
        fbrid             varchar,
        fdoctype          varchar,
        fdocno            varchar,    -- our document number
        finvno            varchar,    -- "Invoice No." on the report
        fdate             date,
        fslno             integer,    -- the line number
        faccountid        varchar,    -- the supplier
        fmisccsaccountid  varchar,    -- the cash supplier, if it is a cash purchase
        faccountname      varchar,
        fvatno            varchar,
        fvatper           numeric,    -- VAT %
        famtexvat         numeric,    -- amount without VAT
        fvatamt           numeric     -- VAT amount
    ) ON COMMIT DROP;


    -- STEP 2: Supplier Invoices
    INSERT INTO tmp_vatpurchase (fgroupno, fbrid, fdoctype, fdocno, finvno, fdate, fslno, faccountid, fmisccsaccountid,
                                 fvatper, famtexvat, fvatamt)
    SELECT 1, fbrid, fdoctype, fdocno,
           COALESCE(NULLIF(TRIM(fsupplierinvno), ''), fdocno),   -- the supplier's invoice number, else ours
           fdate, fslno, fsupplierid,
           CASE WHEN fmisccs THEN fmisccsaccountid END,
           COALESCE(fvatper, 0),
           COALESCE(famtexvat, 0),
           COALESCE(fvatamt, 0)
      FROM dbo.tblsupplierinvoice
     WHERE fcoid = p_pstrcoid
       AND fdoctype = 'SINV'
       AND fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND (   (p_rdgbranch = 0 AND fbrid = p_lkpbranch)
            OR (p_rdgbranch = 1 AND fbrid = ANY (p_userbranches)));


    -- STEP 3: Supplier Credit Notes (same table as Supplier Invoices; "* -1" shows them as a minus)
    INSERT INTO tmp_vatpurchase (fgroupno, fbrid, fdoctype, fdocno, finvno, fdate, fslno, faccountid, fmisccsaccountid,
                                 fvatper, famtexvat, fvatamt)
    SELECT 2, fbrid, fdoctype, fdocno,
           COALESCE(NULLIF(TRIM(fsupplierinvno), ''), fdocno),
           fdate, fslno, fsupplierid,
           CASE WHEN fmisccs THEN fmisccsaccountid END,
           COALESCE(fvatper, 0),
           COALESCE(famtexvat, 0) * -1,
           COALESCE(fvatamt, 0)   * -1
      FROM dbo.tblsupplierinvoice
     WHERE fcoid = p_pstrcoid
       AND fdoctype = 'SCN'
       AND fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND (   (p_rdgbranch = 0 AND fbrid = p_lkpbranch)
            OR (p_rdgbranch = 1 AND fbrid = ANY (p_userbranches)));


    -- STEP 4: Debit Notes to a supplier (also a minus)
    INSERT INTO tmp_vatpurchase (fgroupno, fbrid, fdoctype, fdocno, finvno, fdate, fslno, faccountid,
                                 fvatper, famtexvat, fvatamt)
    SELECT 3, t.fbrid, t.fdoctype, t.fdocno, t.fdocno, t.fdate, t.fslno, t.faccountid,
           COALESCE(t.fvatper, 0),
           COALESCE(t.ftaxableamt, 0) * -1,
           COALESCE(t.fvatamt, 0)     * -1
      FROM dbo.tblfintrans t
     WHERE t.fcoid = p_pstrcoid
       AND t.fdoctype = 'DN'
       AND t.forigin = 'UI'                 -- only the lines the user typed
       AND t.fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND (   (p_rdgbranch = 0 AND t.fbrid = p_lkpbranch)
            OR (p_rdgbranch = 1 AND t.fbrid = ANY (p_userbranches)))
       AND EXISTS (SELECT 1                 -- the account is a supplier
                     FROM dbo.tblaccountcs c
                    WHERE c.fcoid = p_pstrcoid
                      AND c.fcsaccountid = t.faccountid
                      AND c.fcs = 'S');


    -- STEP 5: supplier name and VAT No. (if there is no supplier name, the account name)
    UPDATE tmp_vatpurchase t
       SET faccountname = COALESCE(
               (SELECT c.fcsaccountname FROM dbo.tblaccountcs c
                 WHERE c.fcoid = p_pstrcoid AND c.fcsaccountid = t.faccountid LIMIT 1),
               (SELECT a.faccountname FROM dbo.tblaccount a
                 WHERE a.fcoid = p_pstrcoid AND a.faccountid = t.faccountid LIMIT 1)),
           fvatno = (SELECT c.fvatno FROM dbo.tblaccountcs c
                      WHERE c.fcoid = p_pstrcoid AND c.fcsaccountid = t.faccountid LIMIT 1);


    -- STEP 6: a cash supplier shows its own ID, name and VAT No.
    UPDATE tmp_vatpurchase t
       SET faccountid   = m.fmisccsaccountid,
           faccountname = COALESCE(m.fmisccsaccountname, t.faccountname),
           fvatno       = m.fmisccsvatno
      FROM dbo.tblaccountmisccs m
     WHERE m.fcoid = p_pstrcoid
       AND m.fmisccsaccountid = t.fmisccsaccountid;


    -- STEP 7: the heading  (trim_scale writes 15.00 as 15)
    UPDATE tmp_vatpurchase
       SET fgroupname = CASE fgroupno
                             WHEN 1 THEN 'SUPPLIER INVOICE'
                             WHEN 2 THEN 'SUPPLIER CREDIT NOTE'
                             ELSE 'DEBIT NOTE'
                        END;

    -- the Summary heading also says the VAT %
    IF p_rdgdetorsum = 1 THEN
        UPDATE tmp_vatpurchase
           SET fgroupname = fgroupname || ' WITH ' || trim_scale(round(fvatper, 2)) || '% VAT';
    END IF;


    -- STEP 8: give the rows back, in the order of the report
    IF p_rdgdetorsum = 0 THEN

        -- Detail: every line
        OPEN p_cursor FOR
        SELECT fgroupname,
               fbrid,
               fdoctype,
               fdocno,
               finvno,
               fdate,
               fslno,
               faccountid,
               faccountname,
               fvatno,
               fvatper::numeric(18,2)    AS fvatper,
               famtexvat::numeric(18,2)  AS famtexvat,
               fvatamt::numeric(18,2)    AS fvatamt
          FROM tmp_vatpurchase
         ORDER BY fgroupno, faccountid, fdate, fdocno, fbrid, fslno;

    ELSE

        -- Summary: the lines of a document with the same VAT % added into one row
        OPEN p_cursor FOR
        SELECT fgroupname,
               fbrid,
               fdoctype,
               fdocno,
               MAX(finvno)::varchar            AS finvno,
               MAX(fdate)                      AS fdate,
               0                               AS fslno,
               faccountid,
               MAX(faccountname)::varchar      AS faccountname,
               MAX(fvatno)::varchar            AS fvatno,
               fvatper::numeric(18,2)          AS fvatper,
               SUM(famtexvat)::numeric(18,2)   AS famtexvat,
               SUM(fvatamt)::numeric(18,2)     AS fvatamt
          FROM tmp_vatpurchase
         GROUP BY fgroupno, fgroupname, fbrid, fdoctype, fdocno, faccountid, fvatper
         ORDER BY fgroupno, fvatper DESC, fdate, fdocno, fbrid;

    END IF;

END;
$procedure$;

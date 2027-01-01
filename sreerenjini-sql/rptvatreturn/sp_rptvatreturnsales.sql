-- =====================================================================
-- dbo.sp_rptvatreturnsales   (VAT Return report, SALES)
-- The Print button with "Sales" chosen, Detail and Summary.
--
-- HOW IT WORKS
--   STEP 1  make an empty working table
--   STEP 2  put the Invoices in it
--   STEP 3  put the Credit Notes in it (as a minus)
--   STEP 4  put the Debit Notes to customers in it
--   STEP 5  add the customer's name and VAT No.
--   STEP 6  add the heading  ("INVOICE WITH 15% VAT")
--   STEP 7  give the rows back: Detail = every line, Summary = one row per document and VAT %
--
-- The customer's country is not checked (as the old report).
--
-- Called from the backend:  Backend/services/Finance/Report/VATReturn/rptVATReturnService.ts
--   CALL dbo.sp_rptvatreturnsales('01', 0, 'JD', NULL, 1, '2027-01-01', '2027-01-31', 'cur_rptvatreturn');
-- =====================================================================

-- the one procedure for Sales and Purchase (dbo.sp_rptvatreturn) is replaced by two: it is removed
DROP PROCEDURE IF EXISTS dbo.sp_rptvatreturn(character varying, integer, character varying, character varying[], character varying, integer, date, date, refcursor);
DROP PROCEDURE IF EXISTS dbo.sp_rptvatreturn(character varying, integer, character varying, character varying[], integer, integer, date, date, refcursor);
-- this procedure is removed first too, so running this file again never fails
DROP PROCEDURE IF EXISTS dbo.sp_rptvatreturnsales(character varying, integer, character varying, character varying[], integer, date, date, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_rptvatreturnsales(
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
    DROP TABLE IF EXISTS tmp_vatsales;

    CREATE TEMP TABLE tmp_vatsales (
        fgroupno      integer,    -- 1 Invoice, 2 Credit Note, 3 Debit Note (the order on the report)
        fgroupname    varchar,    -- the heading
        fbrid         varchar,
        fdoctype      varchar,
        fdocno        varchar,
        fdate         date,
        fslno         integer,    -- the line number
        faccountid    varchar,    -- the customer
        faccountname  varchar,
        fvatno        varchar,
        fvatper       numeric,    -- VAT %
        famtexvat     numeric,    -- amount without VAT
        fvatamt       numeric     -- VAT amount
    ) ON COMMIT DROP;


    -- STEP 2: Invoices
    INSERT INTO tmp_vatsales (fgroupno, fbrid, fdoctype, fdocno, fdate, fslno, faccountid, fvatper, famtexvat, fvatamt)
    SELECT 1, fbrid, fdoctype, fdocno, fdate, fslno, fcustomerid,
           COALESCE(fvatper, 0),
           COALESCE(famtexvat, 0),
           COALESCE(fvatamt, 0)
      FROM dbo.tblinvoice
     WHERE fcoid = p_pstrcoid
       AND fdoctype = 'INV'
       AND fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND (   (p_rdgbranch = 0 AND fbrid = p_lkpbranch)
            OR (p_rdgbranch = 1 AND fbrid = ANY (p_userbranches)));


    -- STEP 3: Credit Notes (same table as Invoices; "* -1" shows them as a minus)
    INSERT INTO tmp_vatsales (fgroupno, fbrid, fdoctype, fdocno, fdate, fslno, faccountid, fvatper, famtexvat, fvatamt)
    SELECT 2, fbrid, fdoctype, fdocno, fdate, fslno, fcustomerid,
           COALESCE(fvatper, 0),
           COALESCE(famtexvat, 0) * -1,
           COALESCE(fvatamt, 0)   * -1
      FROM dbo.tblinvoice
     WHERE fcoid = p_pstrcoid
       AND fdoctype = 'INVR'
       AND fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND (   (p_rdgbranch = 0 AND fbrid = p_lkpbranch)
            OR (p_rdgbranch = 1 AND fbrid = ANY (p_userbranches)));


    -- STEP 4: Debit Notes to a customer
    INSERT INTO tmp_vatsales (fgroupno, fbrid, fdoctype, fdocno, fdate, fslno, faccountid, fvatper, famtexvat, fvatamt)
    SELECT 3, t.fbrid, t.fdoctype, t.fdocno, t.fdate, t.fslno, t.faccountid,
           COALESCE(t.fvatper, 0),
           COALESCE(t.ftaxableamt, 0),
           COALESCE(t.fvatamt, 0)
      FROM dbo.tblfintrans t
     WHERE t.fcoid = p_pstrcoid
       AND t.fdoctype = 'DN'
       AND t.forigin = 'UI'                 -- only the lines the user typed
       AND t.fdate::date BETWEEN p_dtpfromdate AND p_dtptodate
       AND (   (p_rdgbranch = 0 AND t.fbrid = p_lkpbranch)
            OR (p_rdgbranch = 1 AND t.fbrid = ANY (p_userbranches)))
       AND EXISTS (SELECT 1                 -- the account is a customer
                     FROM dbo.tblaccountcs c
                    WHERE c.fcoid = p_pstrcoid
                      AND c.fcsaccountid = t.faccountid
                      AND c.fcs = 'C');


    -- STEP 5: customer name and VAT No. (if there is no customer name, the account name)
    UPDATE tmp_vatsales t
       SET faccountname = COALESCE(
               (SELECT c.fcsaccountname FROM dbo.tblaccountcs c
                 WHERE c.fcoid = p_pstrcoid AND c.fcsaccountid = t.faccountid LIMIT 1),
               (SELECT a.faccountname FROM dbo.tblaccount a
                 WHERE a.fcoid = p_pstrcoid AND a.faccountid = t.faccountid LIMIT 1)),
           fvatno = (SELECT c.fvatno FROM dbo.tblaccountcs c
                      WHERE c.fcoid = p_pstrcoid AND c.fcsaccountid = t.faccountid LIMIT 1);


    -- STEP 6: the heading  (trim_scale writes 15.00 as 15)
    UPDATE tmp_vatsales
       SET fgroupname = CASE fgroupno
                             WHEN 1 THEN 'INVOICE'
                             WHEN 2 THEN 'CREDIT NOTE'
                             ELSE 'DEBIT NOTE'
                        END
                        || ' WITH ' || trim_scale(round(fvatper, 2)) || '% VAT';


    -- STEP 7: give the rows back, in the order of the report
    IF p_rdgdetorsum = 0 THEN

        -- Detail: every line
        OPEN p_cursor FOR
        SELECT fgroupname,
               fbrid,
               fdoctype,
               fdocno,
               fdocno                    AS finvno,      -- "Invoice No."
               fdate,
               fslno,
               faccountid,
               faccountname,
               fvatno,
               fvatper::numeric(18,2)    AS fvatper,
               famtexvat::numeric(18,2)  AS famtexvat,
               fvatamt::numeric(18,2)    AS fvatamt
          FROM tmp_vatsales
         ORDER BY fgroupno, fvatper DESC, fdate, fdocno, fbrid, fslno;

    ELSE

        -- Summary: the lines of a document with the same VAT % added into one row
        OPEN p_cursor FOR
        SELECT fgroupname,
               fbrid,
               fdoctype,
               fdocno,
               fdocno                          AS finvno,
               MAX(fdate)                      AS fdate,
               0                               AS fslno,
               faccountid,
               MAX(faccountname)::varchar      AS faccountname,
               MAX(fvatno)::varchar            AS fvatno,
               fvatper::numeric(18,2)          AS fvatper,
               SUM(famtexvat)::numeric(18,2)   AS famtexvat,
               SUM(fvatamt)::numeric(18,2)     AS fvatamt
          FROM tmp_vatsales
         GROUP BY fgroupno, fgroupname, fbrid, fdoctype, fdocno, faccountid, fvatper
         ORDER BY fgroupno, fvatper DESC, fdate, fdocno, fbrid;

    END IF;

END;
$procedure$;

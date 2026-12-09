-- dbo.sp_rptcustomersales - the Customer Sales report (port of the SQL Server SP_rptCustomerSales, used by the old
-- reports rptCustomerSalesDetRpt, rptCustomerSalesCashSumRpt, rptCustomerSalesCreditSumRpt, rptCustomerSalesRpt and
-- rptCustomerSalesOrderByAmtRpt). Run it yourself; it only creates a procedure.
--
-- WHAT IT SHOWS: the Sales Invoices (SI) and Sales Returns (SR) of the period. A Sales Return counts as MINUS
-- (quantity, unit price, discount, total price and the document amount), as the old one did.
--
--   p_rdgdetorsum = 'D'  Detailed : every line of every document, with the item name
--   p_rdgdetorsum = 'S1' Summary1 : one row per customer with the total of its documents
--                                   p_rdgcash 0 = the cash summary (Type C bills), 1 = every bill by customer account
--   p_rdgdetorsum = 'S2' Summary2 : one row per document (date, type, number, amount), with the total of its customer
--
-- CASH OR CREDIT (the old fInvoiceType 'C' / 'R'):
--   a cash bill is one saved with Type C (tblstocktrans.fpisitype = 'C', as the old fInvoiceType); every other bill
--   is credit. Cash ticked = only the Type C bills; not ticked = cash and credit.
--
-- THE CUSTOMER NAME (the old fCashCustomerName):
--   cash bill   -> the Misc. Customer's name when one is on the bill (tblaccountmisccs.fmisccsaccountname, in capitals,
--                  the old UPPER(fAccountName)), else the customer's name (tblaccountcs, else tblaccount)
--   credit bill -> the customer's name (tblaccountcs.fcsaccountname)
-- fcsaccountid of a cash bill is the account the bill posts to (the branch's cash sales account, or the customer picked
-- on the bill); its name is the old fAccountName: tblaccountcs, else tblaccount.
--
-- Call (CALL and FETCH in one transaction):
--   BEGIN;
--   CALL dbo.sp_rptcustomersales('S2', '01', true, NULL, 2::smallint, true, NULL, false, NULL, 2::smallint, NULL, NULL, NULL,
--                                '2026-12-01', '2026-12-31', 1::smallint, 'cur_rptcustomersales');
--   FETCH ALL FROM "cur_rptcustomersales";
--   COMMIT;
--
-- Parameters (the old @name -> p_name, lower case; the two dates are DATE now, the old ones were dd/mm/yyyy text):
--   @rdgDetOrSum     -> p_rdgdetorsum      'D' Detailed, 'S1' Summary1, 'S2' Summary2
--   @gstrCoID        -> p_pstrcoid         the logged-in company
--   @rdgBranch       -> p_rdgbranch        false One Branch, true All Branch
--   @strBrID         -> p_strbrid          the branch (One Branch)
--   @cboPostStatus   -> p_cbopoststatus    0 Not Posted, 1 Posted, 2 All
--   @rdgCustomer     -> p_rdgcustomer      false One Customer, true All Customer
--   @strCustomerID   -> p_strcustomerid    the customer (One Customer)
--   @blnCash         -> p_blncash          Cash ticked = only the Type C bills; not ticked = cash + credit (One and All Customer)
--   @strCustomerName -> p_strcustomername  NOT USED any more (the customer is picked from the same list with Cash too);
--                                         kept so that the call does not change
--   @rdgItem         -> p_rdgitem          0 One Item, 1 Range Item, 2 All Item
--   @strItemID       -> p_stritemid        the item (One Item)
--   @strFromItemID   -> p_strfromitemid    Range Item: from
--   @strToItemID     -> p_strtoitemid      Range Item: to
--   @strFromDate     -> p_dtpfromdate      DATE, the whole of that day counts
--   @strToDate       -> p_dtptodate        DATE, the whole of that day counts
--   @rdgCash         -> p_rdgcash          Summary1 only: 0 the cash summary, 1 every bill by customer account
--   (@blnOrderByAmount is not taken: the old procedure did not use it either; the report sorts by the total)
--
-- Result columns
--   'D'  : fbrid, fdoctype, fdocno, fdoctypeno, finvoicetype, fdate, faccountid, faccountname, fcashcustomername, fslno, fitemid,
--          fitemname, funit, fqty, funitprice, fdiscamt, ftotalprice, fnetdocamt, forderby, fphone
--          ordered by forderby (cash first), the customer, the date
--   'S1' : faccountid, faccountname, fcashcustomername, fphone, fnetdocamt
--          ordered by the account, the name
--   'S2' : fbrid, fdoctype, fdocno, fdoctypeno, finvoicetype, fdate, faccountid, faccountname, fcashcustomername, fnetdocamt,
--          forderby, fnetdocamt_sum, fphone
--          ordered by forderby (cash first), the customer, the date
--   fdoctypeno = the Document No. of the report: tblstocktrans.fdoctypeno ('SI JD-2600001'); when it is empty (older
--                rows) the type + the number, as the purchase reports do
--
-- Kept from the old procedure on purpose:
--   * the summaries take the AMOUNT OF THE WHOLE DOCUMENT (its net amount, once) even when an item is chosen:
--     the item only decides which documents are in;
--   * Summary2 phone: the phone typed on the bill, else the phone of the customer account;
--   * (changed) Cash with One Customer: the customer is picked from the same customer list, its Type C bills are
--     shown (the old one typed the cash name and searched it with "contains"); not ticked = all its bills.
-- Differences from the SQL Server procedure - forced by our tables, or for safety:
--   * cash / credit, the customer and its name as described above;
--   * the documents are exactly 'SI' and 'SR' (the old LIKE 'SI%' would also take 'SINV' = Supplier Invoice);
--   * a document is told apart by branch + year + type + number (the old one ignored the year);
--   * a cash customer is one name (as the old report showed it), a credit customer one account;
--     fnetdocamt_sum is the customer's total over the whole report (the old one added it up per branch);
--   * the filters are parameters, no dynamic SQL, no temporary tables.

CREATE OR REPLACE PROCEDURE dbo.sp_rptcustomersales(
	IN p_rdgdetorsum character varying,      -- 'D' Detailed, 'S1' Summary1, 'S2' Summary2
	IN p_pstrcoid character varying,         -- the logged-in company
	IN p_rdgbranch boolean,                  -- false = One Branch, true = All Branch
	IN p_strbrid character varying,          -- the branch (One Branch)
	IN p_cbopoststatus smallint,             -- 0 Not Posted, 1 Posted, 2 All
	IN p_rdgcustomer boolean,                -- false = One Customer, true = All Customer
	IN p_strcustomerid character varying,    -- the customer (One Customer), with Cash too
	IN p_blncash boolean,                    -- true = Cash ticked: only the Type C bills; false = cash and credit
	IN p_strcustomername character varying,  -- not used any more (kept so that the call does not change)
	IN p_rdgitem smallint,                   -- 0 One Item, 1 Range Item, 2 All Item
	IN p_stritemid character varying,        -- One Item
	IN p_strfromitemid character varying,    -- Range Item: from
	IN p_strtoitemid character varying,      -- Range Item: to
	IN p_dtpfromdate date,                   -- from this date (the whole day counts)
	IN p_dtptodate date,                     -- to this date (the whole day counts)
	IN p_rdgcash smallint,                   -- Summary1: 0 the cash summary, 1 every bill by customer account
	INOUT p_result_cursor refcursor
)
LANGUAGE plpgsql
AS $procedure$
BEGIN
	IF p_rdgdetorsum = 'D' THEN
		OPEN p_result_cursor FOR
			WITH lines AS (
				SELECT t.fcoid, t.fyear, t.fbrid, t.fdoctype, t.fdocno, t.fdate, t.fslno, t.fitemid, t.funit,
				       CASE WHEN t.fpisitype = 'C' THEN 'C' ELSE 'R' END             AS finvoicetype,
				       t.fcsaccountid                                                       AS faccountid,
				       COALESCE(cs.fcsaccountname, ac.faccountname)                         AS faccountname,
				       CASE WHEN t.fpisitype = 'C'
				            THEN COALESCE(UPPER(m.fmisccsaccountname), cs.fcsaccountname, ac.faccountname)
				            ELSE cs.fcsaccountname END                                      AS fcashcustomername,
				       CASE WHEN t.fdoctype = 'SR' THEN -1 ELSE 1 END                       AS fsign,
				       t.fqtyin, t.fqtyout, t.funitprice, t.fdiscamt, t.ftotalprice, t.fnetdocamt, t.fphone,
				       t.fdoctypeno
				  FROM dbo.tblstocktrans t
				  LEFT JOIN dbo.tblaccountmisccs m ON m.fcoid = t.fcoid AND m.fmisccsaccountid = t.fmisccsaccountid
				  LEFT JOIN dbo.tblaccountcs cs    ON cs.fcoid = t.fcoid AND cs.fcsaccountid = t.fcsaccountid
				  LEFT JOIN dbo.tblaccount ac      ON ac.fcoid = t.fcoid AND ac.faccountid = t.fcsaccountid
				 WHERE t.fcoid = p_pstrcoid
				   AND t.fdoctype IN ('SI', 'SR')
				   AND (p_rdgbranch OR t.fbrid = p_strbrid)
				   -- the customer: all, or the one picked
				   AND (p_rdgcustomer OR t.fcsaccountid = p_strcustomerid)
				   -- Cash ticked: only the Type C bills; not ticked: cash and credit
				   AND (NOT p_blncash OR t.fpisitype = 'C')
				   AND (p_rdgitem = 2
				        OR (p_rdgitem = 0 AND t.fitemid = p_stritemid)
				        OR (p_rdgitem = 1 AND t.fitemid >= p_strfromitemid AND t.fitemid <= p_strtoitemid))
				   AND t.fdate >= p_dtpfromdate
				   AND t.fdate <  p_dtptodate + 1
				   AND (p_cbopoststatus = 2
				        OR (p_cbopoststatus = 0 AND NOT COALESCE(t.fpost, false))
				        OR (p_cbopoststatus = 1 AND COALESCE(t.fpost, false)))
			)
			SELECT l.fbrid, l.fdoctype, l.fdocno,
			       -- Document No.: fdoctypeno ('SI JD-2600001'); when empty, the type + the number
			       COALESCE(NULLIF(TRIM(l.fdoctypeno), ''),
				       CASE WHEN TRIM(l.fdoctype) = TRIM(l.fdocno) THEN TRIM(l.fdoctype)
				            ELSE CONCAT_WS(' ', NULLIF(TRIM(l.fdoctype), ''), NULLIF(TRIM(l.fdocno), '')) END)::varchar AS fdoctypeno,
			       l.finvoicetype, l.fdate, l.faccountid, l.faccountname,
			       l.fcashcustomername, l.fslno, l.fitemid, i.fitemname, l.funit,
			       -- a Sales Invoice line is what went out, a Sales Return line what came back (minus)
			       CASE WHEN l.fdoctype = 'SR' THEN -COALESCE(l.fqtyin, 0) ELSE COALESCE(l.fqtyout, 0) END AS fqty,
			       COALESCE(l.funitprice, 0)  * l.fsign AS funitprice,
			       COALESCE(l.fdiscamt, 0)    * l.fsign AS fdiscamt,
			       COALESCE(l.ftotalprice, 0) * l.fsign AS ftotalprice,
			       COALESCE(l.fnetdocamt, 0)  * l.fsign AS fnetdocamt,
			       CASE WHEN l.finvoicetype = 'C' THEN 0 ELSE 1 END AS forderby,
			       l.fphone
			  FROM lines l
			  LEFT JOIN dbo.tblitemhd i ON i.fcoid = l.fcoid AND i.fitemid = l.fitemid
			 ORDER BY forderby,
			          CASE WHEN l.finvoicetype = 'C' THEN '' ELSE l.faccountid END,
			          l.fcashcustomername, l.fdate, l.fbrid, l.fdocno, l.fslno;

	ELSE
		-- Summary1 / Summary2: one row per document first (its net amount once, as the old Max(fNetDocAmt))
		OPEN p_result_cursor FOR
			WITH docs AS (
				SELECT t.fcoid, t.fyear, t.fbrid, t.fdoctype, t.fdocno,
				       MIN(t.fdate)                                                                 AS fdate,
				       CASE WHEN BOOL_OR(t.fpisitype = 'C') THEN 'C' ELSE 'R' END          AS finvoicetype,
				       MAX(t.fcsaccountid)                                                          AS faccountid,
				       MAX(t.fmisccsaccountid)                                                      AS fmiscid,
				       MAX(COALESCE(t.fnetdocamt, 0)) * CASE WHEN t.fdoctype = 'SR' THEN -1 ELSE 1 END AS fnetdocamt,
				       MAX(t.fphone)                                                                AS fphone,
				       MAX(t.fdoctypeno)                                                            AS fdoctypeno
				  FROM dbo.tblstocktrans t
				 WHERE t.fcoid = p_pstrcoid
				   AND t.fdoctype IN ('SI', 'SR')
				   AND (p_rdgbranch OR t.fbrid = p_strbrid)
				   -- the customer: all, or the one picked
				   AND (p_rdgcustomer OR t.fcsaccountid = p_strcustomerid)
				   -- Cash ticked: only the Type C bills; not ticked: cash and credit
				   AND (NOT p_blncash OR t.fpisitype = 'C')
				   AND (p_rdgitem = 2
				        OR (p_rdgitem = 0 AND t.fitemid = p_stritemid)
				        OR (p_rdgitem = 1 AND t.fitemid >= p_strfromitemid AND t.fitemid <= p_strtoitemid))
				   AND t.fdate >= p_dtpfromdate
				   AND t.fdate <  p_dtptodate + 1
				   AND (p_cbopoststatus = 2
				        OR (p_cbopoststatus = 0 AND NOT COALESCE(t.fpost, false))
				        OR (p_cbopoststatus = 1 AND COALESCE(t.fpost, false)))
				 GROUP BY t.fcoid, t.fyear, t.fbrid, t.fdoctype, t.fdocno
			),
			named AS (
				SELECT d.*,
				       COALESCE(cs.fcsaccountname, ac.faccountname)                     AS faccountname,
				       CASE WHEN d.finvoicetype = 'C'
				            THEN COALESCE(UPPER(m.fmisccsaccountname), cs.fcsaccountname, ac.faccountname)
				            ELSE cs.fcsaccountname END                                  AS fcashcustomername,
				       cs.fphone                                                        AS faccountphone,
				       CASE WHEN d.finvoicetype = 'C' THEN 0 ELSE 1 END                 AS forderby
				  FROM docs d
				  LEFT JOIN dbo.tblaccountmisccs m ON m.fcoid = d.fcoid AND m.fmisccsaccountid = d.fmiscid
				  LEFT JOIN dbo.tblaccountcs cs    ON cs.fcoid = d.fcoid AND cs.fcsaccountid = d.faccountid
				  LEFT JOIN dbo.tblaccount ac      ON ac.fcoid = d.fcoid AND ac.faccountid = d.faccountid
			)
			SELECT x.* FROM (
			-- Summary1: one row per customer (cash: per account and name; credit: per account)
			SELECT n.faccountid,
			       MAX(n.faccountname)                                     AS faccountname,
			       MAX(n.fcashcustomername)                                AS fcashcustomername,
			       MAX(n.fphone)                                           AS fphone,
			       SUM(n.fnetdocamt)                                       AS fnetdocamt,
			       NULL::varchar AS fbrid, NULL::varchar AS fdoctype, NULL::varchar AS fdocno, NULL::varchar AS fdoctypeno,
			       NULL::varchar AS finvoicetype, NULL::timestamp AS fdate,
			       NULL::integer AS forderby, NULL::numeric AS fnetdocamt_sum
			  FROM named n
			 WHERE p_rdgdetorsum = 'S1'
			   -- 0 (Cash ticked): the cash summary, only the Type C bills; 1: every bill, by customer account
			   AND (p_rdgcash = 1 OR n.finvoicetype = 'C')
			 GROUP BY n.faccountid, CASE WHEN p_rdgcash = 0 THEN n.fcashcustomername ELSE '' END
			UNION ALL
			-- Summary2: one row per document, with the total of its customer
			SELECT n.faccountid, n.faccountname, n.fcashcustomername,
			       COALESCE(NULLIF(TRIM(n.fphone), ''), n.faccountphone, '') AS fphone,
			       n.fnetdocamt,
			       n.fbrid, n.fdoctype, n.fdocno,
			       -- Document No.: fdoctypeno; when empty, the type + the number
			       COALESCE(NULLIF(TRIM(n.fdoctypeno), ''),
				       CASE WHEN TRIM(n.fdoctype) = TRIM(n.fdocno) THEN TRIM(n.fdoctype)
				            ELSE CONCAT_WS(' ', NULLIF(TRIM(n.fdoctype), ''), NULLIF(TRIM(n.fdocno), '')) END)::varchar AS fdoctypeno,
			       n.finvoicetype, n.fdate, n.forderby,
			       SUM(n.fnetdocamt) OVER (
			           PARTITION BY n.forderby,
			                        CASE WHEN n.finvoicetype = 'C' THEN n.fcashcustomername ELSE n.faccountid END
			       )                                                       AS fnetdocamt_sum
			  FROM named n
			 WHERE p_rdgdetorsum = 'S2'
			) x
			-- cash first, then credit; a cash customer is its name, a credit customer its account
			ORDER BY x.forderby NULLS FIRST,
			         CASE WHEN x.finvoicetype = 'C' THEN '' ELSE x.faccountid END,
			         x.fcashcustomername, x.fdate, x.fbrid, x.fdocno;
	END IF;
END;
$procedure$;

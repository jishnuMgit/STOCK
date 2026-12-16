-- sp_pagejvcopy : tblfintrans column list corrected to match
-- the real dbo.tblfintrans (create script supplied 16-12-2026).
--
-- Removed (columns that do not exist in tblfintrans):
--   fpaytypeid, fref, fdrvatamt, fcrvatamt, fcbccid, fchequedate, fchequeno,
--   fuserid, fuserdate, fsuserid, fsuserdate, fdocument, fdoxname, fdoxtype, fjvtypeid
-- Renamed:
--   fref        -> freference
--   fuserid/fuserdate   -> fcuserid/fcuserdate
--   fsuserid/fsuserdate -> (dropped; creator is fcuserid/fcuserdate)
--   fjvtypeid   -> fjvtype
--   fdrvatamt   -> fvatamt  (+ fvatper, famountexclvat copied as they exist in the table)
-- Added (exist in the table, were not copied before):
--   freference, fdivid, fvatamt, fvatper, famountexclvat, fcbamt, fapplyyear,
--   ftaxableamt, finvrcntype, fjvtype
-- fmuserid / fmuserdate are NOT set on a copy: the document is created, not modified.
-- Not copied on purpose (take their table defaults): fmatch, fadjdocamt,
--   fzatcacleared, fdatabeforezatca
-- tblarap and tblfindocumentattach corrected the same way (create scripts supplied):
--   tblarap: fcheckin, fsuserid, fsuserdate do not exist -> removed;
--            fcuserid/fcuserdate added (fuserid/fuserdate kept, they exist);
--            copied extra columns: fapplyyear, fduedate, faccountid_orig, frefno, fdebitdivid,
--            fcreditdivid, finvrcnno, finvrcndate, fdi, finvrcntype, ffileno, fdebitcredit.
--            match columns (fmatch*, fpdoc*, fsplitamt ...) are NOT copied: the copy starts unmatched.
--   tblfindocumentattach: column names are quoted mixed-case ("fCoID" ...), "fYear" is smallint
--            (compared to p_gintyear directly) and it has fcUserID/fcUserDate (fMUser* left empty), not fsuserid.

CREATE OR REPLACE PROCEDURE dbo.sp_pagejvcopy(
	IN p_gstrcoid character varying,
	IN p_gintyear smallint,
	IN p_strbrid character varying,
	IN p_strdocno character varying,
	IN p_intdocno integer,
	IN p_strsourcebrid character varying,
	IN p_strsourcedocno character varying,
	IN p_dtpdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
	IN p_gstruserid character varying DEFAULT NULL::character varying,
	IN p_strmenuname character varying DEFAULT NULL::character varying)
LANGUAGE 'plpgsql'
AS $BODY$
DECLARE
    v_strdoctype    varchar(5) := 'JV';
BEGIN

    -- CALL dbo.sp_pagejvcopy('01', 2026::smallint, '01', 'JV000002', 2, '01', 'JV000001', '2026-04-30', 'admin', 'frmJV');

    -- Copy Financial Transactions
    INSERT INTO dbo.tblfintrans
    (
        fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fdoctypeno,
        fdate, fapplydate, fapplyyear,
        fcbaccountid, freceivedfrompaidto, freference, fnote,
        faccountid, fgcs, fcsaccountid, fgaccountid, fdivid, fccid, fdescription,
        fdebit, fcredit, fdebitcredit, fdocamt,
        forigin, fpost, fyearclose,
        fbank, fbankdate,
        fcbamt, fvatslab, fvatamt, fvatper, famountexclvat, ftaxableamt,
        finvrcntype, fjvtype,
        fcuserid, fcuserdate,
        fcopied
    )
    SELECT
        fcoid, fyear, p_strbrid, fdoctype, p_strdocno, fslno, fdoctype || ' ' || p_strdocno,
        p_dtpdate, p_dtpdate, fapplyyear,
        fcbaccountid, freceivedfrompaidto, freference, fnote,
        faccountid, fgcs, fcsaccountid, fgaccountid, fdivid, fccid, fdescription,
        fdebit, fcredit, fdebitcredit, fdocamt,
        forigin, FALSE, fyearclose,
        fbank, fbankdate,
        fcbamt, fvatslab, fvatamt, fvatper, famountexclvat, ftaxableamt,
        finvrcntype, fjvtype,
        p_gstruserid, CURRENT_TIMESTAMP,
        TRUE
    FROM dbo.tblfintrans
    WHERE fcoid = p_gstrcoid
      AND fyear = p_gintyear::VARCHAR(4)
      AND fbrid = p_strsourcebrid
      AND fdoctype = v_strdoctype
      AND fdocno = p_strsourcedocno;

    -- Copy Accounts Receivable / Payable
    INSERT INTO dbo.tblarap
    (
        fcoid, fyear, fbrid, fdoctype, fdocno, fslno, fslnosub, fdoctypeno,
        fdate, fapplydate, fapplyyear, fduedate,
        faccountid, faccountid_orig, fgcs, fgaccountid, fcsaccountid, fdivid, fccid,
        fdescription, frefno, fdocamt, fdebit, fcredit, fdebitcredit,
        fdebitdivid, fcreditdivid,
        finvrcnno, finvrcndate, fdi, finvrcntype, ffileno,
        fstatus, fpost,
        fuserid, fuserdate, fcuserid, fcuserdate
    )
    SELECT
        fcoid, fyear, p_strbrid, fdoctype, p_strdocno, fslno, fslnosub, fdoctype || ' ' || p_strdocno,
        p_dtpdate, p_dtpdate, fapplyyear, fduedate,
        faccountid, faccountid_orig, fgcs, fgaccountid, fcsaccountid, fdivid, fccid,
        fdescription, frefno, fdocamt, fdebit, fcredit, fdebitcredit,
        fdebitdivid, fcreditdivid,
        finvrcnno, finvrcndate, fdi, finvrcntype, ffileno,
        'U', FALSE,
        p_gstruserid, CURRENT_TIMESTAMP, p_gstruserid, CURRENT_TIMESTAMP
    FROM dbo.tblarap
    WHERE fcoid = p_gstrcoid
      AND fyear = p_gintyear::VARCHAR(4)
      AND fbrid = p_strsourcebrid
      AND fdoctype = v_strdoctype
      AND fdocno = p_strsourcedocno
      AND dbo.isarap(fcoid, faccountid);

    -- Copy Document Attachments (tblfindocumentattach has quoted mixed-case column names)
    INSERT INTO dbo.tblfindocumentattach
    (
        "fCoID", "fYear", "fBrID", "fDocType", "fDocNo", "fSlNo",
        "fNote", "fDoxName", "fDox", "fDoxType",
        "fcUserID", "fcUserDate"
    )
    SELECT
        "fCoID", "fYear", p_strbrid, "fDocType", p_strdocno, "fSlNo",
        "fNote", "fDoxName", "fDox", "fDoxType",
        p_gstruserid, CURRENT_TIMESTAMP
    FROM dbo.tblfindocumentattach
    WHERE "fCoID" = p_gstrcoid
      AND "fYear" = p_gintyear
      AND "fBrID" = p_strsourcebrid
      AND "fDocType" = v_strdoctype
      AND "fDocNo" = p_strsourcedocno;

END;
$BODY$;

ALTER PROCEDURE dbo.sp_pagejvcopy(character varying, smallint, character varying, character varying, integer, character varying, character varying, timestamp without time zone, character varying, character varying)
    OWNER TO postgres;

-- fdoctypeno standardisation (17-12-2026): Receipt copy (tblfintrans, tblarap)
-- Built from the LIVE definition supplied 17-12-2026.
-- The value is built ONCE, on the frontend (utils/docTypeNo.ts getDocTypeNo -> "DOCTYPE/DOCNO"),
-- passed unchanged by the backend as p_strdoctypeno and stored here. No concatenation in SQL any more.
-- New last parameter => new signature: the old one is dropped first.

DROP PROCEDURE IF EXISTS dbo.sp_pagervscopy(character varying, smallint, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, character varying, character varying);

CREATE OR REPLACE PROCEDURE dbo.sp_pagervscopy(
	IN p_gstrcoid character varying,
	IN p_gintyear smallint,
	IN p_strbrid character varying,
	IN p_strdocno character varying,
	IN p_strsourcebrid character varying,
	IN p_strdoctype character varying,
	IN p_strsourcedocno character varying,
	IN p_dtpdate timestamp without time zone DEFAULT NULL::timestamp without time zone,
	IN p_gstruserid character varying DEFAULT NULL::character varying,
	IN p_strmenuname character varying DEFAULT NULL::character varying,
	IN p_strdoctypeno character varying DEFAULT NULL::character varying)
LANGUAGE 'plpgsql'
AS $BODY$
BEGIN

    IF NULLIF(TRIM(p_strdoctypeno), '') IS NULL THEN
        RAISE EXCEPTION 'sp_pagervscopy: p_strdoctypeno is required';
    END IF;

    -- Copy Financial Transactions
    INSERT INTO dbo.tblfintrans
    (
        fcoid, fyear, fbrid, fdoctype, fdocno, fslno,
        fdoctypeno, fdate, fcbaccountid, freceivedfrompaidto,
        freference, fnote, faccountid, fgcs, fcsaccountid,
        fgaccountid, fdivid, fccid, fdescription, fdebit,
        fcredit, forigin, fpost, fyearclose, fbank, fbankdate,
        fcuserid, fcuserdate,
        fvatslab, fapplydate, fcopied, fdocamt, fdebitcredit
    )
    SELECT
        fcoid, fyear, p_strbrid, fdoctype, p_strdocno, fslno,
        NULLIF(TRIM(p_strdoctypeno), ''), p_dtpdate, fcbaccountid, freceivedfrompaidto,
        freference, fnote, faccountid, fgcs, fcsaccountid,
        fgaccountid, fdivid, fccid, fdescription, fdebit,
        fcredit, forigin, FALSE, fyearclose, fbank, fbankdate,
        p_gstruserid, CURRENT_TIMESTAMP,
        fvatslab, p_dtpdate, TRUE, fdocamt, fdebitcredit
    FROM dbo.tblfintrans
    WHERE fcoid = p_gstrcoid
      AND fyear = p_gintyear::VARCHAR(4)
      AND fbrid = p_strsourcebrid
      AND fdoctype = p_strdoctype
      AND fdocno = p_strsourcedocno;

    -- Copy Accounts Receivable / Payable
    INSERT INTO dbo.tblarap
    (
        fcoid, fbrid, fdoctype, fdocno, fslno, fslnosub,
        fdoctypeno, fdate, faccountid, fgcs, fgaccountid,
        fcsaccountid, fccid, fdescription, fdocamt, fdebit,
        fcredit, fstatus, fpost, fuserid, fuserdate,
        fcuserid, fcuserdate,
        fdivid, fapplydate, fdebitcredit, fyear
    )
    SELECT
        fcoid, p_strbrid, fdoctype, p_strdocno, fslno, fslnosub,
        NULLIF(TRIM(p_strdoctypeno), ''), p_dtpdate, faccountid, fgcs, fgaccountid,
        fcsaccountid, fccid, fdescription, fdocamt, fdebit,
        fcredit, 'U', FALSE, p_gstruserid, CURRENT_TIMESTAMP,
        p_gstruserid, CURRENT_TIMESTAMP,
        fdivid, p_dtpdate, fdebitcredit, fyear
    FROM dbo.tblarap
    WHERE fcoid = p_gstrcoid
      AND fyear = p_gintyear::VARCHAR(10)
      AND fbrid = p_strsourcebrid
      AND fdoctype = p_strdoctype
      AND fdocno = p_strsourcedocno;

END;
$BODY$;
ALTER PROCEDURE dbo.sp_pagervscopy(character varying, smallint, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, character varying, character varying, character varying)
    OWNER TO postgres;

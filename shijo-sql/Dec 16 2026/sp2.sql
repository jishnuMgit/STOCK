
DROP PROCEDURE IF EXISTS dbo.sp_pagervscopy(character varying, smallint, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, character varying, character varying);
CREATE OR REPLACE PROCEDURE dbo.sp_pagervscopy
(
    IN p_gstrcoid       VARCHAR(3),
    IN p_gintyear       SMALLINT,
    IN p_strbrid        VARCHAR(3),
    IN p_strdocno       VARCHAR(14),
    IN p_strsourcebrid  VARCHAR(3),
    IN p_strdoctype     VARCHAR(5),
    IN p_strsourcedocno VARCHAR(14),
    IN p_dtpdate        TIMESTAMP WITHOUT TIME ZONE DEFAULT NULL,
    IN p_gstruserid     VARCHAR(20) DEFAULT NULL,
    IN p_strmenuname    VARCHAR(50) DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
BEGIN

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
        fdoctype || ' ' || p_strdocno, p_dtpdate, fcbaccountid, freceivedfrompaidto,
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
        fdoctype || ' ' || p_strdocno, p_dtpdate, faccountid, fgcs, fgaccountid,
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
$$;
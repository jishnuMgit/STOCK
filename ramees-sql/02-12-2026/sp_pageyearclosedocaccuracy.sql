-- PROCEDURE: dbo.sp_pageyearclosedocaccuracy(character varying, character varying, character varying, refcursor)

-- DROP PROCEDURE IF EXISTS dbo.sp_pageyearclosedocaccuracy(character varying, character varying, character varying, refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pageyearclosedocaccuracy(
	IN pstrcoid character varying,
	IN stryear character varying,
	IN strbrid character varying,
	INOUT ref refcursor DEFAULT 'yearclosedocaccuracy'::refcursor)
LANGUAGE 'plpgsql'
AS $BODY$
BEGIN

    OPEN ref FOR
        SELECT
            fDocType,
            fDocNo,
            MAX(fDate) AS fDate,
            SUM(COALESCE(fDebit, 0)) AS fDebit,
            SUM(COALESCE(fCredit, 0)) AS fCredit,
            SUM(COALESCE(fDebit, 0) - COALESCE(fCredit, 0)) AS fDrCr
        FROM dbo.tblFinTrans
        WHERE fCoID = pstrcoid
          AND fYear = stryear
          AND fBrID = strbrid
          AND fDocType NOT IN ('BG', 'OP')
        GROUP BY
            fCoID,
            fBrID,
            fDocType,
            fDocNo
        HAVING SUM(
            COALESCE(fDebit, 0) - COALESCE(fCredit, 0)
        ) <> 0
        ORDER BY
            fDocType,
            fDocNo,
            MAX(fDate);

END;
$BODY$;
ALTER PROCEDURE dbo.sp_pageyearclosedocaccuracy(character varying, character varying, character varying, refcursor)
    OWNER TO postgres;


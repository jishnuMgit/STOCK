
DROP PROCEDURE IF EXISTS dbo.sp_frmYearCloseDocAccuracy(VARCHAR, SMALLINT, VARCHAR);

CREATE OR REPLACE PROCEDURE dbo.sp_frmYearCloseDocAccuracy
(
    IN gstrCoID VARCHAR(3),
    IN intYear SMALLINT,
    IN strBrID VARCHAR(3),
    INOUT ref refcursor DEFAULT 'yearclosedocaccuracy'
)
LANGUAGE plpgsql
AS $$
BEGIN

    OPEN ref FOR
        SELECT
            fDocType,
            fDocNo,
            MAX(fDate) AS fDate,
            SUM(COALESCE(fDebit, 0)) AS fDebit,
            SUM(COALESCE(fCredit, 0)) AS fCredit,
            SUM(COALESCE(fDebit, 0) - COALESCE(fCredit, 0)) AS fDrCr
        FROM tblFinTrans
        WHERE fCoID = gstrCoID
          AND fYear = intYear
          AND fBrID = strBrID
          AND fDocType NOT IN ('BG', 'OP')
        GROUP BY
            fCoID,
            fBrID,
            fDocType,
            fDocNo
        HAVING SUM(COALESCE(fDebit, 0) - COALESCE(fCredit, 0)) <> 0
        ORDER BY
            fDocType,
            fDocNo,
            MAX(fDate);

END;
$$;

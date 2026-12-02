
CREATE OR REPLACE PROCEDURE dbo.sp_frmYearClose
(
    IN gstrCoID VARCHAR(3),
    IN intYear SMALLINT,
    IN strBrID VARCHAR(3),
    IN strYearCloseStatus VARCHAR(20),
    IN strYearCloseStatusID VARCHAR(2),
    IN gstrUserID VARCHAR(20)
)
LANGUAGE plpgsql
AS $$
DECLARE
    intNextYear SMALLINT;
    strRPLAccountID VARCHAR(12);
    numPreviousProfit NUMERIC(18,2);
    numProfit NUMERIC(18,2);
    numOPBal NUMERIC(18,2);
    strYCMT VARCHAR(2);
    strUserInfo VARCHAR(50);
BEGIN

    -- Get Year Closing Method
    strYCMT := dbo.GetYCMethod(gstrCoID);

    -- Get Retained Profit/Loss Account
    strRPLAccountID := dbo.GetRPLAccountID(gstrCoID);

    -- Calculate Profit/Loss
    SELECT COALESCE(
        SUM(COALESCE(fDebit, 0) - COALESCE(fCredit, 0)),
        0
    )
    INTO numProfit
    FROM tblFinTrans
    WHERE fCoID = gstrCoID
      AND fYear = intYear
      AND (
          dbo.IsIncome(gstrCoID, fAccountID) = 1
          OR dbo.IsExpense(gstrCoID, fAccountID) = 1
      );

    intNextYear := intYear + 1;

    -- Temporary Table
    CREATE TEMP TABLE IF NOT EXISTS tblYearCloseBal
    (
        fCoID VARCHAR(3),
        fYear SMALLINT,
        fBrID VARCHAR(3),
        fSlNo SMALLINT DEFAULT 0,
        fDate TIMESTAMP,
        fAccountID VARCHAR(12),
        fCCID VARCHAR(8) DEFAULT '',
        fDebit NUMERIC(18,2) DEFAULT 0,
        fCredit NUMERIC(18,2) DEFAULT 0,
        fDrCr NUMERIC(18,2) DEFAULT 0
    ) ON COMMIT DROP;

    TRUNCATE TABLE tblYearCloseBal;

    -- Get Asset and Liability Opening Balances
    INSERT INTO tblYearCloseBal
    (
        fCoID,
        fYear,
        fBrID,
        fDate,
        fAccountID,
        fDrCr
    )
    SELECT
        gstrCoID,
        intNextYear,
        strBrID,
        MAKE_DATE(intNextYear, 1, 1),
        fAccountID,
        SUM(COALESCE(fDebit, 0) - COALESCE(fCredit, 0))
    FROM tblFinTrans
    WHERE fCoID = gstrCoID
      AND fYear = intYear
      AND (
          dbo.IsAsset(gstrCoID, fAccountID) = 1
          OR dbo.IsLiability(gstrCoID, fAccountID) = 1
      )
    GROUP BY fCoID, fAccountID
    HAVING SUM(COALESCE(fDebit, 0) - COALESCE(fCredit, 0)) <> 0;

    -- Get Previous Retained Profit
    SELECT COALESCE(fDrCr, 0)
    INTO numPreviousProfit
    FROM tblYearCloseBal
    WHERE fCoID = gstrCoID
      AND fYear = intNextYear
      AND fAccountID = strRPLAccountID;

    numPreviousProfit := COALESCE(numPreviousProfit, 0);

    -- Remove Existing Retained Profit Account
    DELETE FROM tblYearCloseBal
    WHERE fCoID = gstrCoID
      AND fYear = intNextYear
      AND fAccountID = strRPLAccountID;

    -- Add Previous Profit and Current Profit
    numProfit := numPreviousProfit + numProfit;

    IF numProfit <> 0 THEN

        INSERT INTO tblYearCloseBal
        (
            fCoID,
            fYear,
            fBrID,
            fDate,
            fAccountID,
            fDrCr
        )
        VALUES
        (
            gstrCoID,
            intNextYear,
            strBrID,
            MAKE_DATE(intNextYear, 1, 1),
            strRPLAccountID,
            numProfit
        );

    END IF;

    -- Separate Debit and Credit
    UPDATE tblYearCloseBal
    SET fDebit = fDrCr
    WHERE fDrCr >= 0;

    UPDATE tblYearCloseBal
    SET fCredit = ABS(fDrCr)
    WHERE fDrCr < 0;

    UPDATE tblYearCloseBal
    SET fCCID = ''
    WHERE fCCID IS NULL;

    -- Generate Serial Numbers
    WITH SerialNumbers AS
    (
        SELECT
            ctid,
            ROW_NUMBER() OVER (ORDER BY fAccountID) AS SlNo
        FROM tblYearCloseBal
    )
    UPDATE tblYearCloseBal t
    SET fSlNo = s.SlNo
    FROM SerialNumbers s
    WHERE t.ctid = s.ctid;

    -- User Information
    strUserInfo := TO_CHAR(CURRENT_TIMESTAMP, 'DD-MM-YYYY HH24:MI:SS')
                   || '-' || gstrUserID;

    -- Remove Previous Opening Balances
    DELETE FROM tblFinTrans
    WHERE fCoID = gstrCoID
      AND fYear = intNextYear
      AND fBrID = strBrID
      AND fDocType = 'OP';

    -- Insert Opening Balances
    INSERT INTO tblFinTrans
    (
        fCoID,
        fYear,
        fBrID,
        fDocType,
        fDocNo,
        fIntDocNo,
        fSlNo,
        fDate,
        fAccountID,
        fCCID,
        fDescription,
        fDebit,
        fCredit,
        fPost,
        fYearClose,
        fOrigin,
        fUserID,
        fUserDate
    )
    SELECT
        fCoID,
        fYear,
        fBrID,
        'OP',
        'OP',
        0,
        fSlNo,
        fDate,
        fAccountID,
        fCCID,
        'Opening Balance',
        fDebit,
        fCredit,
        1,
        0,
        'GS',
        gstrUserID,
        CURRENT_TIMESTAMP
    FROM tblYearCloseBal;

    -- Update Year Closing Status
    IF strYCMT = 'C' THEN

        UPDATE tblYear
        SET
            fYearCloseStatus = strYearCloseStatus,
            fYearCloseStatusID = strYearCloseStatusID
        WHERE fCoID = gstrCoID
          AND fYear = intYear;

    ELSIF strYCMT = 'B' THEN

        UPDATE tblYear
        SET
            fYearCloseStatus = strYearCloseStatus,
            fYearCloseStatusID = strYearCloseStatusID
        WHERE fCoID = gstrCoID
          AND fYear = intYear
          AND fBrID = strBrID;

    END IF;

    -- Mark Transactions as Year Closed
    UPDATE tblFinTrans
    SET fYearClose = 1
    WHERE fCoID = gstrCoID
      AND fYear = intYear
      AND fPost = 1;

    RAISE NOTICE 'Year Closed';

END;
$$;

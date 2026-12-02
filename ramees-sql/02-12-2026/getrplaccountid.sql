DROP FUNCTION IF EXISTS dbo.getrplaccountid(VARCHAR);

CREATE OR REPLACE FUNCTION dbo.getrplaccountid
(
    gstrCoID VARCHAR(3)
)
RETURNS VARCHAR(12)
LANGUAGE plpgsql
AS $$
DECLARE
    strResult VARCHAR(12);
BEGIN

    SELECT fAccountID
    INTO strResult
    FROM tblFinSetting
    WHERE fCoID = gstrCoID
      AND fType = 'RP&L'
      AND fGroupOrHead = 'H';

    RETURN strResult;

END;
$$;
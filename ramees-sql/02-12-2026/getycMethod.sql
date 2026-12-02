DROP FUNCTION IF EXISTS dbo.getycMethod(VARCHAR);

CREATE OR REPLACE FUNCTION dbo.getycMethod
(
    gstrCoID VARCHAR(3)
)
RETURNS VARCHAR(100)
LANGUAGE plpgsql
AS $$
DECLARE
    strResult VARCHAR(2);
BEGIN

    SELECT fYCMethod
    INTO strResult
    FROM tblCompany
    WHERE fCoID = gstrCoID;

    RETURN COALESCE(strResult, 'C');

END;
$$;
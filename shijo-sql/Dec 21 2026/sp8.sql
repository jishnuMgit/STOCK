CREATE OR REPLACE FUNCTION dbo.getcompanystamp(
    p_fcoid VARCHAR(3)
)
RETURNS BYTEA
LANGUAGE plpgsql
AS $$
DECLARE
    v_stamp BYTEA;
BEGIN
    SELECT fcostamp
    INTO v_stamp
    FROM dbo.tblcompany
    WHERE fcoid = p_fcoid;

    RETURN v_stamp;
END;
$$;
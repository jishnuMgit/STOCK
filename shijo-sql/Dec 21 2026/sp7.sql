CREATE OR REPLACE FUNCTION dbo.getcompanysignature(
    p_fcoid VARCHAR(3)
)
RETURNS BYTEA
LANGUAGE plpgsql
AS $$
DECLARE
    v_signature BYTEA;
BEGIN
    SELECT fcosignature
    INTO v_signature
    FROM dbo.tblcompany
    WHERE fcoid = p_fcoid;

    RETURN v_signature;
END;
$$;
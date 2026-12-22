CREATE OR REPLACE FUNCTION dbo.getcompanylogo(
    p_fcoid VARCHAR(3)
)
RETURNS BYTEA
LANGUAGE plpgsql
AS $$
DECLARE
    v_logo BYTEA;
BEGIN
    SELECT fcologo
    INTO v_logo
    FROM dbo.tblcompany
    WHERE fcoid = p_fcoid;

    RETURN v_logo;
END;
$$;
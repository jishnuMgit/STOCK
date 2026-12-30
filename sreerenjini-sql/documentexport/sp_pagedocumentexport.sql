-- Finance > Reports > Document Export: the Export Path (dbo.tblappsetting.fdocexportpath).
-- p_mode 'G' = get it, 'S' = save it. The other columns of tblappsetting (the backup paths) are not touched.
-- A browser gives a page only the NAME of the chosen folder, so that is what is saved.
CREATE OR REPLACE PROCEDURE dbo.sp_pagedocumentexport(
    IN    p_mode              varchar,
    IN    p_strdocexportpath  varchar,
    INOUT p_result_cursor     refcursor
)
LANGUAGE plpgsql
AS $$
BEGIN

    IF upper(p_mode) = 'S' THEN
        UPDATE dbo.tblappsetting
           SET fdocexportpath = p_strdocexportpath;

        IF NOT FOUND THEN
            INSERT INTO dbo.tblappsetting (fdocexportpath)
            VALUES (p_strdocexportpath);
        END IF;
    END IF;

    OPEN p_result_cursor FOR
        SELECT s.fdocexportpath
          FROM dbo.tblappsetting s
         LIMIT 1;

END;
$$;

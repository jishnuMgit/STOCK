CREATE OR REPLACE PROCEDURE dbo.sp_userrightcopy(
    IN p_strcoid           character varying,
    IN p_strcopytouserid   character varying,
    IN p_strsourceuserid   character varying,
    IN p_pstruserid        character varying DEFAULT NULL::character varying,
    IN p_dtpserverdate     timestamp without time zone DEFAULT NULL::timestamp without time zone)
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    IF p_strcopytouserid = p_strsourceuserid THEN
        RAISE EXCEPTION 'Cannot copy the rights of a user to the same user';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM dbo.tbluserpermission
                    WHERE fcoid = p_strcoid AND fuserid = p_strsourceuserid) THEN
        RAISE EXCEPTION 'No records for copying';
    END IF;

    DELETE FROM dbo.tbluserpermission
     WHERE fcoid = p_strcoid
       AND fuserid = p_strcopytouserid;

    INSERT INTO dbo.tbluserpermission (fcoid, fuserid, fmenuid, fuserbuttons, fcuserid, fcuserdate)
    SELECT fcoid, p_strcopytouserid, fmenuid, fuserbuttons, p_pstruserid, COALESCE(p_dtpserverdate, now())
      FROM dbo.tbluserpermission
     WHERE fcoid = p_strcoid
       AND fuserid = p_strsourceuserid;

END;
$procedure$;
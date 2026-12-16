-- =====================================================================
-- PROCEDURE: dbo.sp_userrightcopy
--   (Postgres port of the SQL Server SP_frmUserRightCopy - User Permission - Menu, the Copy button)
--
-- Copies the menu rights of p_strsourceuserid to p_strcopytouserid, in this company only. What the target user
-- already had is REPLACED (the page asks before that): those rows are deleted and the copied rows are written new,
-- so fcuserid = the logged in user (p_pstruserid) on every one of them, fcuserdate = p_dtpserverdate (the database
-- server's time, passed by the page; NULL = now()). fmuserid / fmuserdate stay empty until a later Save.
--
-- Nothing is deleted when the source user has no rights, or when both users are the same.
--
-- Run sp_pageuserpermissionmenu.sql too: it adds the columns fcuserid, fcuserdate, fmuserid, fmuserdate.
-- Safe to run more than once.
-- =====================================================================

-- renamed from sp_frmuserrightcopy: the old name is removed
DROP PROCEDURE IF EXISTS dbo.sp_frmuserrightcopy(character varying, character varying, character varying, character varying, timestamp without time zone);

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

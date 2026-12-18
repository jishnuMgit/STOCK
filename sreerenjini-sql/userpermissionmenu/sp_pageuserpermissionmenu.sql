-- CHANGED: every row keeps who wrote it and when (the four columns are added here):
--   fcuserid / fcuserdate = who first gave the menu to the user, and when. They stay as they are on later saves.
--   fmuserid / fmuserdate = who saved it again, and when. Empty until the first change.
--   p_pstruserid = the logged in user; p_dtpserverdate = the database server's time, passed by the page (NULL = now()).
--   Mode S therefore UPDATES a row that is already there and inserts only a new one; mode R removes one menu the user
--   no longer has; mode D (the Delete button) removes them all.
--   The signature changed (two new arguments), so the earlier version is dropped first.
-- PROCEDURE: dbo.sp_pageuserpermissionmenu(IN p_strmode character varying, IN p_strcoid character varying, IN p_struserid character varying, IN p_strmenuid character varying, IN p_struserbuttons character varying, IN p_pstruserid character varying, IN p_dtpserverdate timestamp without time zone, INOUT p_result refcursor)

ALTER TABLE dbo.tbluserpermission
    ADD COLUMN IF NOT EXISTS fcuserid   character varying(30),
    ADD COLUMN IF NOT EXISTS fcuserdate timestamp without time zone,
    ADD COLUMN IF NOT EXISTS fmuserid   character varying(30),
    ADD COLUMN IF NOT EXISTS fmuserdate timestamp without time zone;

DROP PROCEDURE IF EXISTS dbo.sp_pageuserpermissionmenu(character varying, character varying, character varying, character varying, character varying, refcursor);

-- DROP PROCEDURE IF EXISTS dbo.sp_pageuserpermissionmenu(IN p_strmode character varying, IN p_strcoid character varying, IN p_struserid character varying, IN p_strmenuid character varying, IN p_struserbuttons character varying, INOUT p_result refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pageuserpermissionmenu(IN p_strmode character varying, IN p_strcoid character varying, IN p_struserid character varying, IN p_strmenuid character varying DEFAULT NULL::character varying, IN p_struserbuttons character varying DEFAULT NULL::character varying, IN p_pstruserid character varying DEFAULT NULL::character varying, IN p_dtpserverdate timestamp without time zone DEFAULT NULL::timestamp without time zone, INOUT p_result refcursor DEFAULT ('permission_cursor'::character varying)::refcursor)
 LANGUAGE plpgsql
AS $procedure$
BEGIN

    -- GET USER RIGHTS (for this company only)
    IF p_strmode = 'G' THEN

        OPEN p_result FOR
        SELECT
            m.fmenuid::TEXT AS fmenuid,
            MAX(m.fmenuname)::TEXT AS fmenuname,
            m.fmenucaption::TEXT AS fmenucaption,
            m.fmenubuttons::TEXT AS fmenubuttons,
            p_struserid::TEXT AS fuserid,
            COALESCE(up.fuserbuttons::TEXT, '0') AS fuserbuttons,
            LEFT(
                m.fmenuid::TEXT,
                GREATEST(LENGTH(m.fmenuid::TEXT) - 2, 0)
            ) AS fparentid,
            COUNT(up.fuserid)::BIGINT AS fright
        FROM dbo.tblmenu m
        LEFT JOIN dbo.tbluserpermission up
            ON m.fmenuid = up.fmenuid
           AND up.fuserid = p_struserid
           AND up.fcoid = p_strcoid
        GROUP BY
            m.fmenuid,
            m.fmenucaption,
            m.fmenubuttons,
            up.fuserbuttons;

    -- SAVE USER RIGHT (for this company only)
    ELSIF p_strmode = 'S' THEN

        UPDATE dbo.tbluserpermission
           SET fuserbuttons = COALESCE(p_struserbuttons, '0'),
               fmuserid     = p_pstruserid,
               fmuserdate   = COALESCE(p_dtpserverdate, now())
         WHERE fcoid = p_strcoid
           AND fuserid = p_struserid
           AND fmenuid = p_strmenuid;

        IF NOT FOUND THEN
        INSERT INTO dbo.tbluserpermission (
            fcoid,
            fuserid,
            fmenuid,
            fuserbuttons,
            fcuserid,
            fcuserdate
        )
        VALUES (
            p_strcoid,
            p_struserid,
            p_strmenuid,
            COALESCE(p_struserbuttons, '0'),
            p_pstruserid,
            COALESCE(p_dtpserverdate, now())
        );
        END IF;

    -- REMOVE ONE MENU the user no longer has (Save)
    ELSIF p_strmode = 'R' THEN

        DELETE FROM dbo.tbluserpermission
        WHERE fcoid = p_strcoid
          AND fuserid = p_struserid
          AND fmenuid = p_strmenuid;

    -- DELETE USER RIGHTS (for this company only)
    ELSIF p_strmode = 'D' THEN

        DELETE FROM dbo.tbluserpermission
        WHERE fuserid = p_struserid
          AND fcoid = p_strcoid;

    ELSE
        RAISE EXCEPTION 'Invalid permission mode: %', p_strmode;
    END IF;

END;
$procedure$;

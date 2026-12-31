-- =====================================================================
-- User Audit of Asset Setting (Assets > Setting). Run it once, after useraudit_newtable.sql.
--   * new argument p_pstryear: the login year is saved (before: empty)
--   * fdoctypeno is left empty (there is no document); the note names the asset account, on Modify too
--   * the note can be 500 long (150 was too short when all three accounts changed)
-- The signature changed, so the earlier version is dropped first.
-- The page is not connected to the server yet: whoever connects it passes p_pstryear = the login year and
-- p_strscreenname = 'Asset Setting'.
-- =====================================================================

DROP PROCEDURE IF EXISTS dbo.sp_pageassetting(IN p_strmode character varying, IN p_pstrcoid character varying, IN p_strassetaccountid character varying, IN p_straccudepraccountid character varying, IN p_strdeprexpaccountid character varying, IN p_original_strassetaccountid character varying, IN p_original_straccudepraccountid character varying, IN p_original_strdeprexpaccountid character varying, IN p_strdeprstartdate character varying, IN p_strdeprgenstartdate character varying, IN p_strscreenname character varying, IN p_strmoduleid character varying, IN p_pstruserid character varying, INOUT p_result refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pageassetting(IN p_strmode character varying, IN p_pstrcoid character varying, IN p_strassetaccountid character varying DEFAULT NULL::character varying, IN p_straccudepraccountid character varying DEFAULT NULL::character varying, IN p_strdeprexpaccountid character varying DEFAULT NULL::character varying, IN p_original_strassetaccountid character varying DEFAULT NULL::character varying, IN p_original_straccudepraccountid character varying DEFAULT NULL::character varying, IN p_original_strdeprexpaccountid character varying DEFAULT NULL::character varying, IN p_strdeprstartdate character varying DEFAULT NULL::character varying, IN p_strdeprgenstartdate character varying DEFAULT NULL::character varying, IN p_strscreenname character varying DEFAULT NULL::character varying, IN p_strmoduleid character varying DEFAULT NULL::character varying, IN p_pstruserid character varying DEFAULT NULL::character varying, IN p_pstryear character varying DEFAULT ''::character varying, INOUT p_result refcursor DEFAULT 'assetting_cursor'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_auditnote varchar(500);
BEGIN
    p_strdeprstartdate := NULLIF(p_strdeprstartdate, '');
    p_strdeprgenstartdate := NULLIF(p_strdeprgenstartdate, '');

    v_auditnote := 'Asset Account : ' || COALESCE(p_strassetaccountid, '');

    -- GET SETTINGS
    IF p_strmode = 'G' THEN

        OPEN p_result FOR
        SELECT
            fassetaccountid,
            faccudepraccountid,
            fdeprexpaccountid
        FROM dbo.tblasetting
        WHERE fcoid = p_pstrcoid
          AND fassetaccountid <> 'DEPR.START';

    -- SAVE SETTINGS
    ELSIF p_strmode = 'S' THEN

        INSERT INTO dbo.tblasetting
        (
            fcoid,
            fassetaccountid,
            faccudepraccountid,
            fdeprexpaccountid,
            fuserid,
            fuserdate
        )
        VALUES
        (
            p_pstrcoid,
            p_strassetaccountid,
            p_straccudepraccountid,
            p_strdeprexpaccountid,
            p_pstruserid,
            CURRENT_TIMESTAMP
        );

        v_auditnote := 'Asset Account : ' ||
                       COALESCE(p_strassetaccountid, '');

        

		 CALL dbo.sp_useraudit(
		     p_pstrcoid,
		     p_pstryear,   -- the login year
			 '',
			 '',
			 '',   -- no document, so no number (the note names the asset account)            
             p_strscreenname,
			 'S',            
              v_auditnote,
             p_pstruserid
        );

    -- MODIFY SETTINGS
    ELSIF p_strmode = 'M' THEN

        UPDATE dbo.tblasetting
        SET
            fassetaccountid = p_strassetaccountid,
            faccudepraccountid = p_straccudepraccountid,
            fdeprexpaccountid = p_strdeprexpaccountid,
            fuserid = p_pstruserid,
            fuserdate = CURRENT_TIMESTAMP
        WHERE fcoid = p_pstrcoid
          AND fassetaccountid = p_original_strassetaccountid;

        v_auditnote := '';

        IF p_strassetaccountid IS DISTINCT FROM
           p_original_strassetaccountid THEN

            v_auditnote := v_auditnote ||
                'Asset Account : Changed from ' ||
                COALESCE(p_original_strassetaccountid, '') ||
                ' to ' || COALESCE(p_strassetaccountid, '') ||
                CHR(13) || CHR(10);
        END IF;

        IF p_straccudepraccountid IS DISTINCT FROM
           p_original_straccudepraccountid THEN

            v_auditnote := v_auditnote ||
                'Accumulated Depreciation Account : Changed from ' ||
                COALESCE(p_original_straccudepraccountid, '') ||
                ' to ' || COALESCE(p_straccudepraccountid, '') ||
                CHR(13) || CHR(10);
        END IF;

        IF p_strdeprexpaccountid IS DISTINCT FROM
           p_original_strdeprexpaccountid THEN

            v_auditnote := v_auditnote ||
                'Depreciation Expense Account : Changed from ' ||
                COALESCE(p_original_strdeprexpaccountid, '') ||
                ' to ' || COALESCE(p_strdeprexpaccountid, '') ||
                CHR(13) || CHR(10);
        END IF;

       
        IF p_strassetaccountid IS NOT DISTINCT FROM p_original_strassetaccountid THEN
            v_auditnote := 'Asset Account : ' || COALESCE(p_strassetaccountid, '') || CHR(13) || CHR(10) || v_auditnote;
        END IF;

		 CALL dbo.sp_useraudit(
		     p_pstrcoid,
		     p_pstryear,   -- the login year
			 '',
			 '',
			 '',   -- no document, so no number (the note names the asset account)            
             p_strscreenname,
			 'M',            
              v_auditnote,
             p_pstruserid
        );

    -- DELETE SETTINGS
    ELSIF p_strmode = 'D' THEN

        DELETE FROM dbo.tblasetting
        WHERE fcoid = p_pstrcoid
          AND fassetaccountid = p_original_strassetaccountid;

        v_auditnote :=
            'Asset Account : ' ||
            COALESCE(p_original_strassetaccountid, '') ||
            CHR(13) || CHR(10) ||
            'Accumulated Depreciation Account : ' ||
            COALESCE(p_original_straccudepraccountid, '') ||
            CHR(13) || CHR(10) ||
            'Depreciation Expense Account : ' ||
            COALESCE(p_original_strdeprexpaccountid, '');

       
		 CALL dbo.sp_useraudit(
		     p_pstrcoid,
		     p_pstryear,   -- the login year
			 '',
			 '',
			 '',   -- no document, so no number (the note names the asset account)            
             p_strscreenname,
			 'D',            
              v_auditnote,
             p_pstruserid
        );

    -- DEPRECIATION DATE SETTINGS
    ELSIF p_strmode = 'DEPR.' THEN

        DELETE FROM dbo.tblasetting
        WHERE fcoid = p_pstrcoid
          AND fassetaccountid = 'DEPR.START';

        INSERT INTO dbo.tblasetting
        (
            fcoid,
            fassetaccountid,
            fdeprstartdate,
            fdeprgenstartdate,
            fuserid,
            fuserdate
        )
        VALUES
        (
            p_pstrcoid,
            'DEPR.START',
            CASE
                WHEN p_strdeprstartdate IS NULL THEN NULL
                ELSE TO_DATE(p_strdeprstartdate, 'DD/MM/YYYY')
            END,
            CASE
                WHEN p_strdeprgenstartdate IS NULL THEN NULL
                ELSE TO_DATE(p_strdeprgenstartdate, 'DD/MM/YYYY')
            END,
            p_pstruserid,
            CURRENT_TIMESTAMP
        );

    END IF;
END;
$procedure$;

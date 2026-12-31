-- =====================================================================
-- User Audit of Customer Division and Customer/Supplier Country:
--   fyear      = the login year (it was saved blank)
--   fdoctypeno = empty (these screens have no document); the note names the division / country
--
-- Run it once, BEFORE using the two screens with the new backend code: the code sends p_pstryear,
-- and without this file their Save / Modify / Delete fail.
-- Needs useraudit_newtable.sql first. Running an older copy of these two procedures afterwards removes this change.
-- =====================================================================

DROP PROCEDURE IF EXISTS dbo.sp_pagecustomerdivision(character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, INOUT refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pagecustomerdivision(IN p_strmode character varying, IN p_pstrcoid character varying, IN p_lkpcsaccountid character varying DEFAULT NULL::character varying, IN p_txtdivisionid character varying DEFAULT NULL::character varying, IN p_txtdivisionname character varying DEFAULT NULL::character varying, IN p_txtdivisionname_ar character varying DEFAULT NULL::character varying, IN p_txtoriginaldivisionid character varying DEFAULT NULL::character varying, IN p_txtoriginaldivisionname character varying DEFAULT NULL::character varying, IN p_txtoriginaldivisionname_ar character varying DEFAULT NULL::character varying, IN p_pstrscreenname character varying DEFAULT NULL::character varying, IN p_pstruserid character varying DEFAULT NULL::character varying, IN p_dtpserverdate timestamp without time zone DEFAULT NULL::timestamp without time zone, IN p_pstryear character varying DEFAULT ''::character varying, INOUT p_result refcursor DEFAULT 'custdivision_cursor'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_id      text := BTRIM(p_txtdivisionid);
    v_name    text := NULLIF(BTRIM(p_txtdivisionname), '');
    v_name_ar  text := NULLIF(BTRIM(p_txtdivisionname_ar), '');
    v_note    varchar(2000);
BEGIN

    -- the lengths of the columns: a message, not a database error
    IF p_strmode IN ('S', 'M') THEN
        IF LENGTH(v_id) > 8 THEN
            RAISE EXCEPTION 'Division ID can be 8 characters at most';
        END IF;
        IF LENGTH(v_name) > 60 THEN
            RAISE EXCEPTION 'Division Name can be 60 characters at most';
        END IF;
        IF LENGTH(v_name_ar) > 60 THEN
            RAISE EXCEPTION 'Division Name (Arabic) can be 60 characters at most';
        END IF;
    END IF;

    -- ---------------------------------------------------------------- GET
    IF p_strmode = 'G' THEN

        OPEN p_result FOR
        SELECT d.fdivid,
               d.fdivname,
               d.fdivname_ar
          FROM dbo.tblcustdivision AS d
         WHERE d.fcoid = p_pstrcoid
           AND d.fcustomerid = p_lkpcsaccountid
         ORDER BY d.fdivid;

    -- --------------------------------------------------------------- SAVE
    ELSIF p_strmode = 'S' THEN

        IF COALESCE(BTRIM(p_lkpcsaccountid), '') = '' THEN
            RAISE EXCEPTION 'Please select ''Customer''';
        END IF;
        IF COALESCE(BTRIM(p_txtdivisionid), '') = '' OR v_name IS NULL THEN
            RAISE EXCEPTION 'Division ID and Division Name are both required';
        END IF;

        IF EXISTS (SELECT 1 FROM dbo.tblcustdivision
                    WHERE fcoid = p_pstrcoid AND fcustomerid = p_lkpcsaccountid AND fdivid = p_txtdivisionid) THEN
            RAISE EXCEPTION '''Division ID'' already exists (%)', p_txtdivisionid;
        END IF;
        IF EXISTS (SELECT 1 FROM dbo.tblcustdivision
                    WHERE fcoid = p_pstrcoid AND fcustomerid = p_lkpcsaccountid AND LOWER(fdivname) = LOWER(v_name)) THEN
            RAISE EXCEPTION '''Division Name'' already exists (%)', v_name;
        END IF;

        INSERT INTO dbo.tblcustdivision
               (fcoid, fcustomerid, fdivid, fdivname, fdivname_ar, fcuserid, fcuserdate)
        VALUES (p_pstrcoid, p_lkpcsaccountid, p_txtdivisionid, v_name, v_name_ar, p_pstruserid, COALESCE(p_dtpserverdate, now()));

        v_note := 'Customer ID : ' || p_lkpcsaccountid
               || CHR(13) || CHR(10) || 'Division ID : ' || p_txtdivisionid
               || CHR(13) || CHR(10) || 'Division Name : ' || COALESCE(v_name, '')
               || CHR(13) || CHR(10) || 'Division Name (Arabic) : ' || COALESCE(v_name_ar, '');

        CALL dbo.sp_useraudit(
            p_pstrcoid,
            p_pstryear,   -- the login year
            '',
            '',
            '',           -- no document, so no number
            p_pstrscreenname, 'S', v_note, p_pstruserid);

    -- ------------------------------------------------------------- MODIFY
    ELSIF p_strmode = 'M' THEN

        IF COALESCE(BTRIM(p_txtdivisionid), '') = '' OR v_name IS NULL THEN
            RAISE EXCEPTION 'Division ID and Division Name are both required';
        END IF;

        IF NOT EXISTS (SELECT 1 FROM dbo.tblcustdivision
                        WHERE fcoid = p_pstrcoid AND fcustomerid = p_lkpcsaccountid AND fdivid = p_txtoriginaldivisionid) THEN
            RAISE EXCEPTION 'Division ''%'' was changed or removed by someone else. Cancel and try again', p_txtoriginaldivisionid;
        END IF;

        -- the ID itself: not taken by another division, and not changed when transactions use it
        IF p_txtdivisionid IS DISTINCT FROM p_txtoriginaldivisionid THEN
            IF EXISTS (SELECT 1 FROM dbo.tblcustdivision
                        WHERE fcoid = p_pstrcoid AND fcustomerid = p_lkpcsaccountid AND fdivid = p_txtdivisionid) THEN
                RAISE EXCEPTION '''Division ID'' already exists (%)', p_txtdivisionid;
            END IF;
            IF dbo.havecustomerdivisiontrans(p_pstrcoid, p_lkpcsaccountid, p_txtoriginaldivisionid) THEN
                RAISE EXCEPTION 'You can''t modify the ''Division ID''. Some transactions already entered with this ''Division'' (%)', p_txtoriginaldivisionid;
            END IF;
        END IF;

        IF EXISTS (SELECT 1 FROM dbo.tblcustdivision
                    WHERE fcoid = p_pstrcoid AND fcustomerid = p_lkpcsaccountid
                      AND fdivid <> p_txtoriginaldivisionid AND LOWER(fdivname) = LOWER(v_name)) THEN
            RAISE EXCEPTION '''Division Name'' already exists (%)', v_name;
        END IF;

        UPDATE dbo.tblcustdivision
           SET fdivid     = p_txtdivisionid,
               fdivname   = v_name,
               fdivname_ar = v_name_ar,
               fmuserid   = p_pstruserid,
               fmuserdate = COALESCE(p_dtpserverdate, now())
         WHERE fcoid = p_pstrcoid
           AND fcustomerid = p_lkpcsaccountid
           AND fdivid = p_txtoriginaldivisionid;

        v_note := 'Customer ID : ' || COALESCE(p_lkpcsaccountid, '') || CHR(13) || CHR(10);

        -- name the division when its ID stays the same (a changed ID is written below)
        IF p_txtdivisionid IS NOT DISTINCT FROM p_txtoriginaldivisionid THEN
            v_note := v_note || 'Division ID : ' || COALESCE(p_txtdivisionid, '') || CHR(13) || CHR(10);
        END IF;

        IF p_txtdivisionid IS DISTINCT FROM p_txtoriginaldivisionid THEN
            v_note := v_note || 'Division ID : Changed from ' || COALESCE(p_txtoriginaldivisionid, '')
                             || ' to ' || COALESCE(p_txtdivisionid, '') || CHR(13) || CHR(10);
        END IF;
        IF v_name IS DISTINCT FROM NULLIF(BTRIM(p_txtoriginaldivisionname), '') THEN
            v_note := v_note || 'Division Name : Changed from ' || COALESCE(p_txtoriginaldivisionname, '')
                             || ' to ' || COALESCE(v_name, '') || CHR(13) || CHR(10);
        END IF;
        IF v_name_ar IS DISTINCT FROM NULLIF(BTRIM(p_txtoriginaldivisionname_ar), '') THEN
            v_note := v_note || 'Division Name (Arabic) : Changed from ' || COALESCE(p_txtoriginaldivisionname_ar, '')
                             || ' to ' || COALESCE(v_name_ar, '') || CHR(13) || CHR(10);
        END IF;

        CALL dbo.sp_useraudit(
            p_pstrcoid,
            p_pstryear,   -- the login year
            '',
            '',
            '',           -- no document, so no number
            p_pstrscreenname, 'M', v_note, p_pstruserid);

    -- ------------------------------------------------------------- DELETE
    ELSIF p_strmode = 'D' THEN

        IF dbo.havecustomerdivisiontrans(p_pstrcoid, p_lkpcsaccountid, p_txtoriginaldivisionid) THEN
            RAISE EXCEPTION 'You can''t delete. Some transactions already entered with this ''Division'' (%)', p_txtoriginaldivisionid;
        END IF;

        DELETE FROM dbo.tblcustdivision
         WHERE fcoid = p_pstrcoid
           AND fcustomerid = p_lkpcsaccountid
           AND fdivid = p_txtoriginaldivisionid;

        v_note := 'Customer ID : ' || COALESCE(p_lkpcsaccountid, '')
               || CHR(13) || CHR(10) || 'Division ID : ' || COALESCE(p_txtoriginaldivisionid, '')
               || CHR(13) || CHR(10) || 'Division Name : ' || COALESCE(p_txtoriginaldivisionname, '')
               || CHR(13) || CHR(10) || 'Division Name (Arabic) : ' || COALESCE(p_txtoriginaldivisionname_ar, '');

        CALL dbo.sp_useraudit(
            p_pstrcoid,
            p_pstryear,   -- the login year
            '',
            '',
            '',           -- no document, so no number
            p_pstrscreenname, 'D', v_note, p_pstruserid);

    ELSE
        RAISE EXCEPTION 'invalid mode: %', p_strmode;
    END IF;
END;
$procedure$;


DROP PROCEDURE IF EXISTS dbo.sp_pagecustsupcountry(character varying, character varying, character varying, character varying, character varying, smallint, character varying, character varying, character varying, character varying, character varying, character varying, character varying, INOUT refcursor);

CREATE OR REPLACE PROCEDURE dbo.sp_pagecustsupcountry(IN p_strmode character varying, IN p_pstrcoid character varying, IN p_strcountryid character varying DEFAULT NULL::character varying, IN p_strcountryname character varying DEFAULT NULL::character varying, IN p_strcountryname_a character varying DEFAULT NULL::character varying, IN p_intposition smallint DEFAULT 0, IN p_orginal_countryid character varying DEFAULT NULL::character varying, IN p_orginal_countryname character varying DEFAULT NULL::character varying, IN p_orginal_countryname_a character varying DEFAULT NULL::character varying, IN p_pstruserid character varying DEFAULT NULL::character varying, IN p_strmenuname character varying DEFAULT NULL::character varying, IN p_strscreenname character varying DEFAULT NULL::character varying, IN p_strmoduleid character varying DEFAULT NULL::character varying, IN p_pstryear character varying DEFAULT ''::character varying, INOUT p_result refcursor DEFAULT 'country_cursor'::refcursor)
 LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_auditnote varchar(2000);
    v_keyid varchar(50);
BEGIN
    v_auditnote :=
        'Country ID : ' || COALESCE(p_strcountryid, '');

    IF p_strmode = 'G' THEN

        OPEN p_result FOR
        SELECT
            fcountryid,
            fcountryname,
            fcountryname_a,
            fpositionno
        FROM dbo.tblcustsupcountry
        WHERE fcoid = p_pstrcoid
        ORDER BY fpositionno, fcountryid;

    ELSIF p_strmode = 'S' THEN

        INSERT INTO dbo.tblcustsupcountry
        (
            fcoid,
            fcountryid,
            fcountryname,
            fcountryname_a,
            fpositionno,
            fuserid,
            fuserdate
        )
        VALUES
        (
            p_pstrcoid,
            p_strcountryid,
            p_strcountryname,
            p_strcountryname_a,
            COALESCE(p_intposition, 0),
            p_pstruserid,
            CURRENT_TIMESTAMP
        );

        v_auditnote :=
            'Customer/Supplier Country ID : '
            || COALESCE(p_strcountryid, '')
            || CHR(13) || CHR(10)
            || 'Customer/Supplier Country Name : '
            || COALESCE(p_strcountryname, '')
            || 'Customer/Supplier Country Name(Arabic) : '
            || COALESCE(p_strcountryname_a, '');

        

		 CALL dbo.sp_useraudit(
            p_pstrcoid,
            p_pstryear,   -- the login year
            '',
            '',
            '',           -- no document, so no number
            p_strscreenname,
			 'S',            
              v_auditnote,
             p_pstruserid
        );

    ELSIF p_strmode = 'M' THEN

        UPDATE dbo.tblcustsupcountry
        SET
            fcountryid = p_strcountryid,
            fcountryname = p_strcountryname,
            fcountryname_a = p_strcountryname_a,
            fpositionno = COALESCE(p_intposition, 0),
            fuserid = p_pstruserid,
            fuserdate = CURRENT_TIMESTAMP
        WHERE fcoid = p_pstrcoid
          AND fcountryid = p_orginal_countryid;

        v_auditnote := '';

        -- name the country when its ID stays the same (a changed ID is written below)
        IF p_strcountryid IS NOT DISTINCT FROM p_orginal_countryid THEN
            v_auditnote := 'Country ID : ' || COALESCE(p_strcountryid, '') || CHR(13) || CHR(10);
        END IF;

        IF p_strcountryid IS DISTINCT FROM p_orginal_countryid THEN
            v_auditnote :=
                'Country ID : Changed from '
                || COALESCE(p_orginal_countryid, '')
                || ' to '
                || COALESCE(p_strcountryid, '')
                || CHR(13) || CHR(10);
        END IF;

        IF p_strcountryname IS DISTINCT FROM p_orginal_countryname THEN
            v_auditnote := v_auditnote
                || 'Country Name : Changed from '
                || COALESCE(p_orginal_countryname, '')
                || ' to '
                || COALESCE(p_strcountryname, '')
                || CHR(13) || CHR(10);
        END IF;

         CALL dbo.sp_useraudit(
            p_pstrcoid,
            p_pstryear,   -- the login year
            '',
            '',
            '',           -- no document, so no number
            p_strscreenname,
			 'M',            
              v_auditnote,
             p_pstruserid
        );

    ELSIF p_strmode = 'D' THEN

        v_keyid := p_orginal_countryid;

        DELETE FROM dbo.tblcustsupcountry
        WHERE fcoid = p_pstrcoid
          AND fcountryid = p_orginal_countryid;

        v_auditnote :=
            'Country ID : '
            || COALESCE(p_orginal_countryid, '')
            || CHR(13) || CHR(10)
            || 'Country Name : '
            || COALESCE(p_orginal_countryname, '')
            || 'Customer/Supplier Country Name : '
            || COALESCE(p_orginal_countryname_a, '');

        CALL dbo.sp_useraudit(
            p_pstrcoid,
            p_pstryear,   -- the login year
            '',
            '',
            '',           -- no document, so no number
            p_strscreenname,
			 'D',            
             v_auditnote,
             p_pstruserid
        );

    ELSE
        RAISE EXCEPTION 'invalid mode: %', p_strmode;
    END IF;
END;
$procedure$;

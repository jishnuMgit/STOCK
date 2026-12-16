-- =====================================================================
-- User Login - Print (Security > User Login, mnuUserLogin)
--
-- 1. dbo.tbluserlogin gets the same four columns as the other tables: fcuserid / fcuserdate (who added the user, and when)
--    and fmuserid / fmuserdate (who last changed the user, and when). The backend fills them on Save; the print shows
--    fcuserid as "Created By". Users added before this stay empty (who added them was never recorded).
-- 2. The User Login menu gets the Print right ("P"), so the Print button is enabled.
--
-- Safe to run more than once.
-- =====================================================================


ALTER TABLE dbo.tbluserlogin
    ADD COLUMN IF NOT EXISTS fcuserid   character varying(30),
    ADD COLUMN IF NOT EXISTS fcuserdate timestamp without time zone,
    ADD COLUMN IF NOT EXISTS fmuserid   character varying(30),
    ADD COLUMN IF NOT EXISTS fmuserdate timestamp without time zone;


UPDATE dbo.tblmenu
   SET fmenubuttons = COALESCE(fmenubuttons, '') || 'P'
 WHERE fmenuname = 'mnuUserLogin'
   AND position('P' IN COALESCE(fmenubuttons, '')) = 0;

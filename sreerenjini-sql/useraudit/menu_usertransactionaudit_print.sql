-- Security > User Transaction Audit (menu 9305): give the screen its Print button, as User Audit (9304) has.
-- It was "0" (no buttons), so Print stayed disabled for everyone, Admin users too.
UPDATE dbo.tblmenu
   SET fmenubuttons = 'P'
 WHERE fmenuid = '9305';

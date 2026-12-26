-- C/S Beginning Balance List: move it under Finance > Reports > A/R & A/P, above Balance Confirmation.
--   C/S Beginning Balance List   110115   -> 11030606
--   Balance Confirmation         11030606 -> 11030607
-- The users' button rights (tbluserpermission) move with their menus. Safe to run again: it does nothing the second time.

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM dbo.tblmenu WHERE fmenuid = '110115' AND fmenuname = 'mnuCSBeginningBalanceList') THEN

        -- Balance Confirmation first, so that 11030606 is free
        UPDATE dbo.tbluserpermission SET fmenuid = '11030607' WHERE fmenuid = '11030606';
        UPDATE dbo.tblmenu           SET fmenuid = '11030607' WHERE fmenuid = '11030606';

        UPDATE dbo.tbluserpermission SET fmenuid = '11030606' WHERE fmenuid = '110115';
        UPDATE dbo.tblmenu           SET fmenuid = '11030606' WHERE fmenuid = '110115';

    END IF;
END $$;

SELECT fmenuid, fmenucaption
  FROM dbo.tblmenu
 WHERE fmenuid LIKE '110306%'
 ORDER BY fmenuid;

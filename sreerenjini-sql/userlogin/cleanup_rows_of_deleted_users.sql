-- ONE-OFF CLEANUP - rows of users that were deleted from User Login before sp_pageuserlogin (mode D1) started to delete them.
-- NOT run by Claude - you run it, in pgAdmin. Look first (the three SELECTs), then run the three DELETEs.
-- A user that is not in dbo.tbluserlogin of its company has no business in these tables. dbo.tbluseraudit (history) is NOT touched.

-- 1. LOOK
SELECT 'tbldefaultbranch' AS tbl, d.fcoid, d.fuserid FROM dbo.tbldefaultbranch d
WHERE NOT EXISTS (SELECT 1 FROM dbo.tbluserlogin u WHERE u.fcoid = d.fcoid AND u.fuserid = d.fuserid);

SELECT 'tbluserpermissionbranch' AS tbl, p.fcoid, p.fuserid FROM dbo.tbluserpermissionbranch p
WHERE NOT EXISTS (SELECT 1 FROM dbo.tbluserlogin u WHERE u.fcoid = p.fcoid AND u.fuserid = p.fuserid);

SELECT 'tbluserpermission' AS tbl, p.fcoid, p.fuserid FROM dbo.tbluserpermission p
WHERE NOT EXISTS (SELECT 1 FROM dbo.tbluserlogin u WHERE u.fcoid = p.fcoid AND u.fuserid = p.fuserid);

-- 2. DELETE
DELETE FROM dbo.tbldefaultbranch d
WHERE NOT EXISTS (SELECT 1 FROM dbo.tbluserlogin u WHERE u.fcoid = d.fcoid AND u.fuserid = d.fuserid);

DELETE FROM dbo.tbluserpermissionbranch p
WHERE NOT EXISTS (SELECT 1 FROM dbo.tbluserlogin u WHERE u.fcoid = p.fcoid AND u.fuserid = p.fuserid);

DELETE FROM dbo.tbluserpermission p
WHERE NOT EXISTS (SELECT 1 FROM dbo.tbluserlogin u WHERE u.fcoid = p.fcoid AND u.fuserid = p.fuserid);

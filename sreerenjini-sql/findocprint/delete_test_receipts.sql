-- Removes the 30 TEST Bank Receipts added on 19-12-2026 to try Document Print batches
-- (Branch JD, year 2026, JD-26000008 .. JD-26000037, Reference 'TESTPRINT'). Your own receipts are not touched.
-- Run it only when you have finished testing.

BEGIN;

DELETE FROM dbo.tblarap a
 WHERE a.fcoid = '01' AND a.fyear = '2026' AND a.fbrid = 'JD' AND a.fdoctype = 'BR'
   AND EXISTS (SELECT 1
                 FROM dbo.tblfintrans t
                WHERE t.fcoid = a.fcoid AND t.fyear = a.fyear AND t.fbrid = a.fbrid
                  AND t.fdoctype = a.fdoctype AND t.fdocno = a.fdocno
                  AND t.freference = 'TESTPRINT');

DELETE FROM dbo.tblfintrans
 WHERE fcoid = '01' AND fyear = '2026' AND fbrid = 'JD' AND fdoctype = 'BR'
   AND freference = 'TESTPRINT';

COMMIT;

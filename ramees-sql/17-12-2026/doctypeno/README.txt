fdoctypeno = DOCTYPE/DOCNO  (e.g. BR/JD-26000003)

Built ONCE on the frontend: Frontend/stock/src/utils/docTypeNo.ts -> getDocTypeNo(docType, docNo).
Sent to the backend (txtDocTypeNo / docTypeNo / strDocTypeNo), passed on unchanged, stored by the procedures
as the new last parameter p_strdoctypeno (strdoctypeno in sp_pagesi).

Run in pgAdmin (each file DROPs the old signature, then CREATEs the new one). Deploy ALL of them together with the
new backend, because a procedure now refuses a save that has no p_strdoctypeno, and the new backend sends it:

  sp_pagesreceipt_det.sql   Receipt
  sp_pagespayment_det.sql   Payment
  sp_pagejv.sql             Journal
  sp_pagervscopy.sql        Receipt copy
  sp_pagepvscopy.sql        Payment copy
  sp_pagejvcopy.sql         Journal copy
  sp_pagesi.sql             Sales Invoice
  sp_pagepi.sql             Purchase Invoice
  sp_pagepiexp.sql          Purchase Invoice expenses
  sp_pageinvoice.sql        Finance Invoice (also contains the tblarap fix of 17-12-2026/sp_pageinvoice.sql)

Not touched: Stock Transfer, Stock Adjustment (not requested), getnextdocno.

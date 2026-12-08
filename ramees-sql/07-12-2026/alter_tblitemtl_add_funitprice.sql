-- Add the selling unit price to the branch item table.
-- Used by sp_pagesalespricelist, sp_pageitemenquiry, sp_rptpricelist and the
-- Sales Invoice "getItemUnitPrice" lookup.
ALTER TABLE dbo.tblitemtl
    ADD COLUMN IF NOT EXISTS funitprice numeric(18,2) NOT NULL DEFAULT 0;

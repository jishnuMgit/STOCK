import express from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  calcSalesInvoice,
  getCashCustomers,
  getNextCashCustomerId,
  saveCashCustomer,
  deleteSalesInvoice,
  getSalesInvoice,
  getSalesInvoiceLookups,
  getSalesInvoiceTypes,
  getSalesItemStock,
  getSalesItemStockDetails,
  getSalesItemUnitPrice,
  postSalesInvoice,
  saveSalesInvoice,
} from "../../../../controller/Sales/Transaction/SalesInvoice/SalesInvoiceController.js";
import { getNextDocNo } from "../../../../controller/Sales/Transaction/SalesInvoice/SalesInvoiceController.js";

const router = express.Router();

router.use(authenticate);

// invoice CRUD
router.get("/", getSalesInvoice);
router.post("/", saveSalesInvoice);
router.delete("/", deleteSalesInvoice);
router.get("/item-stock", getSalesItemStock);
router.get("/item-stock-details", getSalesItemStockDetails);
router.get("/getItemUnitPrice", getSalesItemUnitPrice);

// post
router.post("/post", postSalesInvoice);

// totals calculation (server-side port of CalcTotalPriceInclVAT)
router.post("/calc", calcSalesInvoice);

// next invoice no.
router.get("/next-doc-no", getNextDocNo);

//invoice types
router.get("/invoice-types", getSalesInvoiceTypes);

// combos: customers, discount types, price levels, items
router.get("/lookups", getSalesInvoiceLookups);

// misc (cash) customer
router.get("/cash-customer", getCashCustomers);
router.get("/cash-customer/next-id", getNextCashCustomerId);
router.post("/cash-customer", saveCashCustomer);

export default router;

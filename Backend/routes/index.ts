import express from "express";
import ReceiptRouter from "./ReceiptRouter.js";
import PaymentRouter from "./Finance/Transaction/Payment/PaymentRouter.js";
import JournalRouter from "./Finance/Transaction/Journal/JournalRouter.js"
import MatchRouter from "./Finance/Transaction/MatchRouter.js";
import MatchReversalRouter from "./Finance/Transaction/MatchReversalRouter.js";
import MatchEnquiryRouter from "./Finance/Transaction/MatchEnquiryRouter.js";
import LoginRouter from "./AuthRouter.js";
import CompanyRouter from "./CompanyRouter.js";
import YearRouter from "./YearRouter.js";
import CompanyInfoRouter from "./SettingRoutes/SetcompanyinfoRouter.js";
import SetAuditorInfoRouter from "./SettingRoutes/SetAuditorInfoRouter.js";
import SetDocumentNoRouter from "./SettingRoutes/SetdocumentnoRouter.js";
import SetBranchInfoRouter from "./SettingRoutes/SetBranchInfoRouter.js";
import SetPostingAccountRouter from "./SettingRoutes/SetPostingAccountRouter.js";
import SetChartOfAccountRouter from "./SettingRoutes/SetChartOfAccountRouter.js";
import SetDefaultBranchRouter from "./SettingRoutes/SetDefaultBranchRouter.js";
import SetActivePeriodRouter from "./SettingRoutes/SetActivePeriodRouter.js";
import SetReceivableAgeingPeriodRouter from "./SettingRoutes/SetReceivableAgeingPeriodRouter.js";
import customerRouter from "./CustomerRoute.js";
import miscAccountRouter from "./MiscAccountRoute.js";
import menuRoutes from "./MenuRoute.js";
import ItemRouter from "./Purchase/Setup/ItemRouter.js";
import ItemGroupRouter from "./Purchase/Setup/ItemGroupRouter.js";
import UnitRouter from "./Purchase/Setup/UnitRouter.js";
import StaffRouter from "./Purchase/Setup/StaffRouter.js";
import UserLoginRouter from "./SecurityRoutes/UserLoginRouter.js";
import UserAuditRouter from "./SecurityRoutes/UserAuditRouter.js";
import userpermission from "./SecurityRoutes/UserPermissionMenuRouter.js";
import userpermissionBranch from "./SecurityRoutes/UserPermissionBranchRouter.js";
import purchaseInvoiceRouter from "./Purchase/Transaction/PurchaseInvoiceRouter.js";
import salesInvoiceRouter from "./Sales/Transaction/SalesInvoice/SalesInvoiceRouter.js";
import invoiceRouter from "./Finance/Transaction/Invoice/InvoiceRouter.js";
import supplierInvoiceRouter from "./Finance/Transaction/SupplierInvoice/SupplierInvoiceRouter.js";
import BeginningStockRouter from "./Purchase/Transaction/BeginningStockRouter.js";
import ItemEnquiryRouter from "./Sales/Setup/ItemEnquiryRouter.js";
import SalesPriceListRouter from "./Sales/Setup/SalesPriceListRouter.js";
import AdministrationBranchRouter from "./Administration/BranchRouter.js";
import AdministrationYearRouter from "./Administration/YearRouter.js";
import AdministrationDocumentRouter from "./Administration/DocumentRouter.js";
import GLBeginningBalanceRouter from "./Finance/Transaction/GLBeginningBalance/GLBeginningBalanceRouter.js";
import CSBeginningBalanceRouter from "./Finance/Transaction/CSBeginningBalance/CSBeginningBalanceRouter.js";
import StockTransferRouter from "./Sales/Transaction/StockTransferRouter.js";
import StockAdjustmentRouter from "./Sales/Transaction/StockAdjustmentRouter.js";
import StockDocumentPostRouter from "./Sales/Transaction/StockDocumentPostRouter.js";
import StockDocumentUnPostRouter from "./Sales/Transaction/StockDocumentUnPostRouter.js";
import DocumentPostRouter from "./Finance/Transaction/DocumentPostRouter.js";
import DocumentUnPostRouter from "./Finance/Transaction/DocumentUnPostRouter.js";
import DocumentPrintRouter from "./Finance/Transaction/DocumentPrintRouter.js";
import StockDocumentRePostRouter from "./Sales/Transaction/StockDocumentRePostRouter.js";
import branchRouter from "./common/BranchRouter.js";
import chartOfAccountRouter from "./Finance/Setup/COARouter.js";
import CostCenterRouter from "./Finance/Setup/CostCenterRouter.js";
import InactivateAccountRouter from "./Finance/Setup/InactivateAccountRouter.js";
import CustomerSupplierCountryRouter from "./Finance/Setup/CustomerSupplierCountryRouter.js";
import CustomerDivisionRouter from "./Finance/Setup/CustomerDivisionRouter.js";
import CurrencyRouter from "./Purchase/Setup/CurrencyRouter.js";
import SupplierRouter from "./Finance/Setup/Supplier/SupplierRoute.js";
import SuppliersRouter from "./common/SupplierRouter.js";
import RptCOARouter from "./Finance/Report/ChartOfAccount/RptChartOfAccountRouter.js";
import RptCustomerListRouter from "./Finance/Report/CustomerList/RptCustomerListRouter.js";
import RptSupplierListRouter from "./Finance/Report/SupplierList/RptSupplierListRouter.js";
import RptItemHistoryRouter from "./Purchase/Report/RptItemHistoryRouter.js";
import RptItemListRouter from "./Purchase/Report/RptItemListRouter.js";
import RptTBRouter from "./Finance/Report/FinalAccounts/RptTBRouter.js";
import RptBSRouter from "./Finance/Report/FinalAccounts/RptBSRouter.js";
import RptPLRouter from "./Finance/Report/FinalAccounts/RptPLRouter.js";
import RptSalesPriceListRouter from "./Purchase/Report/RptSalesPriceListRouter.js";
import RptSOARouter from "./Finance/Report/A_RandA_P/RptSOARouter.js";
import RptStockReportRouter from "./Purchase/Report/RptStockReportRouter.js";
import RptStockValuationRouter from "./Purchase/Report/RptStockValuationRouter.js";
import RptStockVerificationRouter from "./Purchase/Report/RptStockVerificationRouter.js";
import RptStockAgeingRouter from "./Purchase/Report/RptStockAgeingRouter.js";
import RptItemMovementRouter from "./Purchase/Report/RptItemMovementRouter.js";
import RptSupplierPurchaseRouter from "./Purchase/Report/RptSupplierPurchaseRouter.js";
import RptCustomerSalesRouter from "./Sales/Report/RptCustomerSalesRouter.js";
import RptItemPurchaseRouter from "./Purchase/Report/RptItemPurchaseRouter.js";
import RptIncomeSumRouter from "./Finance/Report/IncomeSummary/RptIncomeSumRouter.js";
import RptExpenseSumRouter from "./Finance/Report/ExpenseSummary/RptExpenseSumRouter.js";
import RptRVPVSumRouter from "./Finance/Report/RVPVSum/RptRVPVSumRouter.js";
import RptFinDocListRouter from "./Finance/Report/DocumentList/RptFinDocListRouter.js";
import RptFinYearCloseBalRouter from "./Finance/Report/YearCloseBalance/RptFinYearCloseBalRouter.js";
import RptAuditJournalRouter from "./Finance/Report/GeneralLedger/RptAuditJournalRouter.js";
import RptReceivablesRouter from "./Finance/Report/A_RandA_P/RptReceivablesRouter.js";
import RptBalConfirmationRouter from "./Finance/Report/A_RandA_P/RptBalConfirmationRouter.js";
import TransactionDeleteRouter from "./TransactionDeleteRouter.js";

import RptPayablesRouter from "./Finance/Report/A_RandA_P/RptPayablesRouter.js";
import RptGLRouter from "./Finance/Report/GeneralLedger/RptGLRouter.js";
import RptGLGroupRouter from "./Finance/Report/GeneralLedger/RptGLGroupRouter.js";
import ZATCASubmissionRouter from "./ZATCA/Transaction/ZATCASubmissionRouter.js";
import ZATCADocumentStatusRouter from "./ZATCA/Transaction/ZATCADocumentStatusRouter.js";
import ZATCAPDFA3PendingRouter from "./ZATCA/Transaction/ZATCAPDFA3PendingRouter.js";
import ZATCADocumentPathRouter from "./ZATCA/Setup/ZATCADocumentPathRouter.js";
import DateTimeRouter from "./common/DateTimeRouter.js";
import YearClosRouter from "./Tools/YearCloseRouter.js";
import YearCloseStatusRouter from "./Tools/YearCloseStatusRouter.js";
import RptAgeingReceivablesRouter from "./Finance/Report/RptAgeingReceivablesRouter.js"

const router = express.Router();

router.use("/RptStockValuation", RptStockValuationRouter);
router.use("/Receipt", ReceiptRouter);
router.use("/payment", PaymentRouter)
router.use("/journal", JournalRouter)
router.use("/Match", MatchRouter);
router.use("/MatchReversal", MatchReversalRouter);
router.use("/MatchEnquiry", MatchEnquiryRouter);
router.use("/auth", LoginRouter);
router.use("/companies", CompanyRouter);
router.use("/years", YearRouter);
router.use("/CompanyInfo", CompanyInfoRouter);
router.use("/AuditorInfo", SetAuditorInfoRouter);
router.use("/DocumentNo", SetDocumentNoRouter);
router.use("/BranchInfo", SetBranchInfoRouter);
router.use("/PostingAccount", SetPostingAccountRouter);
router.use("/SetChartOfAccount", SetChartOfAccountRouter);
router.use("/DefaultBranch", SetDefaultBranchRouter);
router.use("/ActivePeriod", SetActivePeriodRouter);
router.use("/SetReceivableAgeingPeriod", SetReceivableAgeingPeriodRouter);
router.use("/menu", menuRoutes);
router.use("/Item", ItemRouter);
router.use("/ItemGroup", ItemGroupRouter);
router.use("/Unit", UnitRouter);
router.use("/Staff", StaffRouter);
router.use("/customer", customerRouter);
router.use("/misc-account", miscAccountRouter);
router.use("/UserLogin", UserLoginRouter);
router.use("/UserAudit", UserAuditRouter);
router.use("/user-permission", userpermission);
router.use("/user-permission-branch", userpermissionBranch);
router.use("/purchase-invoice", purchaseInvoiceRouter);
router.use("/sales-invoice", salesInvoiceRouter);
router.use("/invoice", invoiceRouter);
router.use("/supplier-invoice", supplierInvoiceRouter);
router.use("/BeginningStock", BeginningStockRouter);
router.use("/ItemEnquiry", ItemEnquiryRouter);
router.use("/SalesPriceList", SalesPriceListRouter);
router.use("/AdministrationBranch", AdministrationBranchRouter);
router.use("/AdministrationYear", AdministrationYearRouter);
router.use("/AdministrationDocument", AdministrationDocumentRouter);
router.use("/GLBeginningBalance", GLBeginningBalanceRouter);
router.use("/CSBeginningBalance", CSBeginningBalanceRouter);
router.use("/StockTransfer", StockTransferRouter);
router.use("/StockAdjustment", StockAdjustmentRouter);
router.use("/StockDocumentPost", StockDocumentPostRouter);
router.use("/StockDocumentUnPost", StockDocumentUnPostRouter);
router.use("/DocumentPost", DocumentPostRouter);
router.use("/UnPostDocuments", DocumentUnPostRouter);
router.use("/DocumentPrint", DocumentPrintRouter);
router.use("/StockDocumentRePost", StockDocumentRePostRouter);
router.use("/branch", branchRouter);
router.use("/coa", chartOfAccountRouter);
router.use("/CostCenter", CostCenterRouter);
router.use("/InactivateAccount", InactivateAccountRouter);
router.use("/CustomerSupplierCountry", CustomerSupplierCountryRouter);
router.use("/Currency", CurrencyRouter);
router.use("/supplier", SupplierRouter);
router.use("/suppliers", SuppliersRouter);
router.use("/RptChartOfAccount", RptCOARouter);
router.use("/RptCustomerList", RptCustomerListRouter);
router.use("/RptSupplierList", RptSupplierListRouter);
router.use("/RptItemHistory", RptItemHistoryRouter);
router.use("/RptItemList", RptItemListRouter);
router.use("/RptTB", RptTBRouter); // Trial Balance report
router.use("/RptBS", RptBSRouter); // Balance Sheet report
router.use("/RptPL", RptPLRouter); // Profit & Loss report
router.use("/RptSalesPriceList", RptSalesPriceListRouter);
router.use("/RptSOA", RptSOARouter);
router.use("/RptStockReport", RptStockReportRouter);
router.use("/RptStockVerification", RptStockVerificationRouter);
router.use("/RptStockAgeing", RptStockAgeingRouter);
router.use("/RptItemMovement", RptItemMovementRouter);
router.use("/RptSupplierPurchase", RptSupplierPurchaseRouter);
router.use("/RptCustomerSales", RptCustomerSalesRouter);
router.use("/RptItemPurchase", RptItemPurchaseRouter);
router.use("/RptIncomeSum", RptIncomeSumRouter); // Income Summary report
router.use("/RptExpenseSum", RptExpenseSumRouter); // Expense Summary report
router.use("/RptRVPVSum", RptRVPVSumRouter); // Receipt / Payment Summary report
router.use("/RptFinDocList", RptFinDocListRouter); // Document List report
router.use("/RptFinYearCloseBal", RptFinYearCloseBalRouter); // Beginning / Year Close Balance report
router.use("/RptAuditJournal", RptAuditJournalRouter); // Audit Journal report
router.use("/CustomerDivision", CustomerDivisionRouter); // Customer Division (Finance > Setup)
router.use("/RptReceivables", RptReceivablesRouter);
router.use("/RptBalConfirmation", RptBalConfirmationRouter);
router.use("/transaction-delete", TransactionDeleteRouter);
router.use("/RptPayables", RptPayablesRouter);
router.use("/RptGL", RptGLRouter);
router.use("/RptGLGroup", RptGLGroupRouter); // General Ledger - Group report
router.use("/zatca-submission", ZATCASubmissionRouter);
router.use("/zatca-document-status", ZATCADocumentStatusRouter);
router.use("/zatca-pdfa3-pending", ZATCAPDFA3PendingRouter);
router.use("/zatca-file-path", ZATCADocumentPathRouter);
router.use("/datetime", DateTimeRouter);
router.use("/year-close", YearClosRouter)
router.use("/year-close-status", YearCloseStatusRouter);
router.use("/RptAgeingReceivables",RptAgeingReceivablesRouter)

export default router;

import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import SetDocumentNo from "../pages/Settings/SetDocumentNoPage";
import ProtectedRoute from "./ProtectedRoutes";
import SetBranchInfo from "../pages/Settings/SetBranchInfoPage";
import PublicRoute from "./PublicRoute";
import CustomerList from "../pages/Finance/Setup/CustomerListPage";
import ChartOfAccountList from "../pages/Finance/Setup/COAListPage";
import UserLogin from "../pages/Security/UserLogin/UserLoginPage";
import SetChartOfAccount from "../pages/Settings/SetChartOfAccountPage";
import UserPermission from "../pages/Security/UserPermissionMenu/UserPermissionMenuPage";
import BeginningStockPage from "../pages/Purchase/Transaction/BeginningStockPage";
import UserPermissionBranchPage from "../pages/Security/UserPermissionBranch/UserPermissionBranchPage";
import SetPostingAccountPage from "../pages/Settings/SetPostingAccountPage";
import PurchaseInvoicePage from "../pages/Purchase/Transaction/PurchaseInvoicePage";
import PurchaseExpense from "../components/Transaction/PurchaseInvoice/PurchaseInvoiceExpense";
import SalesInvoice from "../pages/Sales/Transaction/SalesInvoicePage";
import StockTransfer from "../pages/Sales/Transaction/stock/StockTransferPage";
import GLBeginningBalance from "../pages/Finance/Transaction/GLBeginningBalance/GLBeginningBalancePage";
import ItemGroupPage from "../pages/Purchase/Setup/ItemGroupPage";
import CompanyPage from "../pages/Administration/CompanyPage";
import SuperAdminRoute from "./SuperAdminRoute";
import StockAdjustmentPage from "../pages/Sales/Transaction/stock/StockAdjustmentPage";
import SetDefaultBranch from "../pages/Settings/SetDefaultBranchPage";
import SetActivePeriod from "../pages/Settings/SetActivePeriodPage";
import ItemEnquiryPage from "../pages/Sales/Setup/ItemEnquiryPage";
import UnitPage from "../pages/Purchase/Setup/UnitPage";
import StaffPage from "../pages/Purchase/Setup/StaffPage";
import UserAudit from "../pages/Security/UserAudit/UserAuditPage";
import UserTransactionAudit from "../pages/Security/UserTransactionAudit/UserTransactionAuditPage";
import StockDocumentPostPage from "../pages/Sales/Transaction/stock/StockDocumentPostPage";
import StockDocumentPostCancel from "../pages/Sales/Transaction/stock/StockDocumentPostCancel";
import StockDocumentRePost from "../pages/Sales/Transaction/stock/StockDocumentRePostPage";
import RptGLPage from "../pages/Finance/Report/GeneralLedger/GeneralLedger/RptGLPage";
import MatchingPage from "../pages/Finance/Transaction/Match/MatchPage";
import UnMatchPage from "../pages/Finance/Transaction/MatchReversal/MatchReversalPage";
import CostCenterPage from "../pages/Finance/Setup/CostCenterPage";
import MatchEnquiryPage from "../pages/Finance/Transaction/MatchEnquiry/MatchEnquiryPage";
import RptTBPage from "../pages/Finance/Report/FinalAccounts/TrialBalance/RptTBPage";
import RptStockReportPage from "../pages/Purchase/Report/RptStockReport/RptStockReportPage";
import RptStockValuePage from "../pages/Sales/Report/RptSVPage";
import RptCustomerSalesPage from "../pages/Sales/Report/RptCustomerSalesPage";
import RptItemSalesPage from "../pages/Sales/Report/RptItemSalesPage";
import CustomerSupplierCountryPage from "../pages/Finance/Setup/CustomerSupplierCountryPage";
import InactivateAccountPage from "../pages/Finance/Setup/InactivateAccountPage";
import CustomerDivisionPage from "../pages/Finance/Setup/CustomerDivisionPage";
import CurrencyPage from "../pages/Purchase/Setup/CurrencyPage";
import RptReceivablesPage from "../pages/Finance/Report/A-R_and_A-P/Receivables/RptReceivablesPage";
import RptAgeingReceivablesPage from "../pages/Finance/Report/A-R_and_A-P/AgeingOfReceivables/AgeingOfReceivablesPage";
import RptPayablesPage from "../pages/Finance/Report/A-R_and_A-P/Payables/RptPayablesPage";
import RptAgeingOfPayablesPage from "../pages/Finance/Report/A-R_and_A-P/AgeingOfPayables/RptAgeingOfPayablesPage";
import RptPLPage from "../pages/Finance/Report/FinalAccounts/ProfitLoss/RptPLPage";
import RptBalanceSheetPage from "../pages/Finance/Report/FinalAccounts/BalanceSheet/RptBalanceSheetPage";
import RptChartOfAccountPage from "../pages/Finance/Report/ChartOfAccount/RptChartOfAccountPage";
import RptCustomerListPage from "../pages/Finance/Report/CustomerList/RptCustomerListPage";
import RptSupplierListPage from "../pages/Finance/Report/SupplierList/RptSupplierListPage";
import RptSupplierPurchasePage from "../pages/Purchase/Report/SupplierPurchase/RptSupplierPurchasePage";
import RptItemPurchasePage from "../pages/Purchase/Report/ItemPurchase/RptItemPurchasePage";
import RptPOSummaryPage from "../pages/Purchase/Report/POSummary/RptPOSummaryPage";
import RptStaffSalesPage from "../pages/Purchase/Report/StaffSales/RptStaffSalesPage";
import RptSalesSummaryPage from "../pages/Purchase/Report/SalesSummary/RptSalesSummaryPage";
import RptItemMovementPage from "../pages/Purchase/Report/ItemMovement/RptItemMovementPage";
import RptInvoicewiseProfitPage from "../pages/Purchase/Report/InvoicewiseProfit/RptInvoicewiseProfitPage";
import RptStockValuationPage from "../pages/Purchase/Report/StockValue/RptStockValuationPage";
import RptStockVerificationPage from "../pages/Purchase/Report/StockVerification/RptStockVerificationPage";
import RptStockAgeingPage from "../pages/Purchase/Report/StockAgeing/RptStockAgeingPage";
import RptDocumentListPage from "../pages/Purchase/Report/DocumentList/RptDocumentListPage";
import RptSalesPriceListPage from "../pages/Purchase/Report/SalesPriceList/RptSalesPriceListPage";
import RptItemListPage from "../pages/Purchase/Report/ItemList/RptItemListPage";
import RptItemHistoryPage from "../pages/Purchase/Report/ItemHistory/RptItemHistoryPage";
import RptGeneralLedgerGroup from "../pages/Finance/Report/GeneralLedger/GeneralLedgerGroup/RptGeneralLedgerGroupPage";
import RptFinYearCloseBalPage from "../pages/Finance/Report/YearCloseBalance/RptFinYearCloseBalPage";
import RptGeneralLedgerSummaryPage from "../pages/Finance/Report/GeneralLedger/GeneralLedgerSummary/RptGeneralLedgerSummaryPage";
import DocumentPostPage from "../pages/Finance/Transaction/DocumentPost/DocumentPostPage";
import RptDocumentPrintPage from "../pages/Finance/Transaction/DocumentPrint/RptDocumentPrintPage";
import RptExpenseSumPage from "../pages/Finance/Report/ExpenseSummary/RptExpenseSumPage";
import RptRVPVSumPage from "../pages/Finance/Report/RVPVSum/RptRVPVSumPage";
import RptFinDocList from "../pages/Finance/Report/DocumentsList/RptFinDocList";
import SalesPriceListPage from "../pages/Sales/Setup/SalesPriceListPage";
import RptIncomeSumPage from "../pages/Finance/Report/IncomeSummary/RptIncomeSumPage";
import RptDocumentExportPage from "../pages/Finance/Report/DocumentExportPage/RptDocumentExportPage";
import SetReceivableAgeingPeriod from "../pages/Settings/SetReceivableAgeingPeriodPage";
import SetDatabaseBackupPathPage from "../pages/Settings/SetDatabaseBackupPathPage";
import ChangeLoginYear from "../pages/Settings/ChangeLoginYearPage";
import FinanceYearClose from "../pages/Utility/FinanceYearClose";
import YearCloseStatusPage from "../pages/Utility/YearCloseStatusPage";
import RptVerifyDocAccuracyPage from "../pages/Utility/RptVerifyDocAccuracyPage";
import BranchPage from "../pages/Administration/BranchPage";
import YearPage from "../pages/Administration/YearPage";
import DocumentPage from "../pages/Administration/DocumentPage";
import RptDocumentsAfterYearClosePage from "../pages/Utility/RptDocumentsAfterYearClosePage";
import BackupPage from "../pages/Utility/BackupPage";
import InvoicePage from "../pages/Sales/Transaction/Invoice/InvoicePage";
import Deletepage from "../pages/Deletepage";
import AssetPurchasePage from "../pages/Assets/Transaction/AssetPurchasePage";
import AssetSchedulePage from "../pages/Assets/Reports/AssetSchedulePage";
import AssetItemListPage from "../pages/Assets/Reports/AssetItemListPage";
import DepreciationHistoryPage from "../pages/Assets/Reports/DepreciationHistoryPage";
import DepreciationSchedulePage from "../pages/Assets/Reports/DepreciationSchedulePage";
import DisposalSchedulePage from "../pages/Assets/Reports/DisposalSchedulePage";
import AssetDisposalPage from "../pages/Assets/Transaction/AssetDisposalPage";
import DepreciationGenerationPage from "../pages/Assets/Transaction/DepreciationGenerationPage";
import AssetSettingPage from "../pages/Assets/Setting/AssetSettingPage";
import DepreciationBeginningBalancePage from "../pages/Assets/Transaction/DepreciationBeginningBalancePage";
import DepreciationJournalListPage from "../pages/Assets/Transaction/DepreciationJournalList";
import ZATCASubmission from "../pages/ZATCA/Transaction/ZATCASubmissionPage";
import RptZatcaPdfA3Generation from "../pages/ZATCA/Transaction/RptZatcaPdfA3GenerationPage";
import RptZatcaDocumentStatus from "../pages/ZATCA/Transaction/RptZatcaDocumentStatusPage";
import SetZATCADocumentPath from "../pages/ZATCA/Setup/SetZATCADocumentPathPage";
import SupplierList from "../pages/Finance/Setup/Supplier/SupplierList";
import MiscCustomerSupplierList from "../pages/Finance/Setup/MiscCustomerSupplierListPage";
import SupplierPage from "../pages/Finance/Setup/Supplier/SupplierPage";
import Invoice1Page from "../pages/Finance/Transaction/Invoice/Invoice1Page";
import CreditNotePage from "../pages/Finance/Transaction/CreditNote/CreditNotePage";
import UnPostDocuments from "../pages/Finance/Transaction/UnPostDocuments/UnPostDocuments";
import StockDocumentUnPost from "../pages/Sales/Transaction/stock/StockDocumentUnPost";
import SupplierInvoicePage from "../pages/Finance/SupplierInvoicePage";
import SupplierCreditNotePage from "../pages/Finance/SupplierCreditNotePage";
import CSBeginningBalancePage from "../pages/Finance/Transaction/CSBeginningBalance/CSBeginningBalancePage";
import RptCSBeginningBalanceListPage from "../pages/Finance/Report/A-R_and_A-P/CSBeginningBalanceList/RptCSBeginningBalanceListPage";
import RptBalConfirmationPage from "../pages/Finance/Report/BalConfirmation/RptBalConfirmationPage";
import RptAuditJournalPage from "../pages/Finance/Report/GeneralLedger/AuditJournal/RptAuditJournalPage";
import DebitNotePage from "../pages/Finance/Transaction/DebitNote/DebitNotePage";

const Login = lazy(() => import("../pages/Auth/LoginPage"));
const ReceiptPage = lazy(
  () => import("../pages/Finance/Transaction/Receipt/ReceiptPage"),
);
const PaymentPage = lazy(
  () => import("../pages/Finance/Transaction/Payment/PaymentPage"),
);
const Journalpage = lazy(
  () => import("../pages/Finance/Transaction/Journal/Journalpage"),
);
const Matching = lazy(
  () => import("../pages/Finance/Transaction/Match/MatchPage"),
);
const MatchReversal = lazy(
  () => import("../pages/Finance/Transaction/MatchReversal/MatchReversalPage"),
);

// Finance - Setup
const CustomerPage = lazy(() => import("../pages/Finance/Setup/CustomerPage"));

// Purchase - Setup
const ItemPage = lazy(() => import("../pages/Purchase/Setup/ItemPage"));

// Settings
const SetCompanyInfo = lazy(
  () => import("../pages/Settings/SetCompanyInfoPage"),
);
const SetAuditorInfo = lazy(
  () => import("../pages/Settings/SetAuditorInfoPage"),
);

// Finance - Reports
const RptSOAPage = lazy(
  () =>
    import("../pages/Finance/Report/A-R_and_A-P/StatementOfAccount/RptSOAPage"),
);

const PageLoader = () => (
  <div className="flex h-full min-h-75 items-center justify-center text-[13px] text-slate-600">
    Loading...
  </div>
);


const AppRoutes = () => {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Public */}
        <Route element={<PublicRoute />}>
          <Route path="/login" element={<Login />} />
        </Route>

        {/* Protected - everything below requires login */}
        <Route element={<ProtectedRoute />}>
          {/* Home */}
          <Route path="/" element={<div className="h-full w-full bg-slate-100" />} />

          <Route path="/dev/delete" element={<Deletepage />} />

          {/* ================= FINANCE - TRANSACTION ================= */}
          <Route
            path="/Finance/Transaction/Receipt"
            element={<ReceiptPage />}
          />
          <Route
            path="/Finance/Transaction/Payment"
            element={<PaymentPage />}
          />
          <Route
            path="/Finance/Transaction/journal"
            element={<Journalpage />}
          />
          <Route
            path="/Finance/Transaction/Transaction-matching"
            element={<Matching />}
          />
          <Route
            path="/Finance/Transaction/Transaction-matching-reversal"
            element={<MatchReversal />}
          />
          <Route
            path="/Finance/Transaction/Transaction-match-enquiry"
            element={<MatchEnquiryPage />}
          />

          <Route
            path="/Finance/Transaction/GLBeginningBalance"
            element={<GLBeginningBalance />}
          />
          <Route
            path="/Finance/Transaction/FinDocPost"
            element={<DocumentPostPage />}
          />
          <Route
            path="/Finance/Transaction/FinDocPrint"
            element={<RptDocumentPrintPage />}
          />
          <Route
            path="/Finance/Transaction/UnPostDocuments"
            element={<UnPostDocuments />}
          />
            <Route
          path="/Finance/CSBeginningBalance"
          element={<CSBeginningBalancePage/>}/>

          {/* ================= FINANCE - SETUP ================= */}

          <Route
            path="/Finance/Setup/CustomerPage"
            element={<CustomerList />}
          />
          <Route
            path="/Finance/Setup/Add/Customer"
            element={<CustomerPage />}
          />
          <Route
            path="/Finance/Setup/CustomerDivision"
            element={<CustomerDivisionPage />}
          />
          <Route
            path="/Finance/Setup/SupplierPage"
            element={<SupplierList />}
          />
          <Route
            path="/Finance/Setup/Add/Supplier"
            element={<SupplierPage />}
          />
          <Route
            path="/Finance/Setup/MiscCustomerSupplier"
            element={<MiscCustomerSupplierList />}
          />
          <Route
            path="/Finance/Setup/ChartOfAccountList"
            element={<ChartOfAccountList />}
          />
          <Route
            path="/Finance/Setup/CostCenter"
            element={<CostCenterPage />}
          />
          <Route
            path="/Finance/Setup/CustomerSupplierCountry"
            element={<CustomerSupplierCountryPage />}
          />
          <Route
            path="/Finance/Setup/InactivateAccount"
            element={<InactivateAccountPage />}
          />

          {/* ================= FINANCE - REPORTS ================= */}

          <Route path="/Finance/Reports/rptSOA" element={<RptSOAPage />} />
          <Route path="/Finance/Reports/rptGL" element={<RptGLPage />} />
          <Route path="/Finance/Reports/rptTB" element={<RptTBPage />} />
          <Route
            path="/Finance/Reports/RptAgeingDr"
            element={<RptAgeingReceivablesPage />}
          />
          <Route
            path="/Finance/Reports/RptReceivables"
            element={<RptReceivablesPage />}
          />
          <Route
            path="/Finance/Reports/RptPayables"
            element={<RptPayablesPage />}
          />
          <Route
            path="/Finance/Reports/RptAgeingCr"
            element={<RptAgeingOfPayablesPage />}
          />
          <Route path="/Finance/Reports/RptPL" element={<RptPLPage />} />
          <Route
            path="/Finance/Reports/RptBS"
            element={<RptBalanceSheetPage />}
          />
          <Route
            path="/Finance/Reports/RptChartOfAccount"
            element={<RptChartOfAccountPage />}
          />
          <Route
            path="/Finance/Reports/RptCustomerList"
            element={<RptCustomerListPage />}
          />
          <Route
            path="/Finance/Reports/RptSupplierList"
            element={<RptSupplierListPage />}
          />
          <Route
            path="/Finance/Reports/RptGLGroup"
            element={<RptGeneralLedgerGroup />}
          />
          <Route
            path="/Finance/Reports/RptFinYearCloseBal"
            element={<RptFinYearCloseBalPage />}
          />
          <Route
            path="/Finance/Reports/RptGLSum"
            element={<RptGeneralLedgerSummaryPage />}
          />
          <Route
            path="/Finance/Reports/RptExpenseSum"
            element={<RptExpenseSumPage />}
          />
          <Route
            path="/Finance/Reports/RptRVPVSum"
            element={<RptRVPVSumPage />}
          />
          <Route
            path="/Finance/Reports/RptFinDocList"
            element={<RptFinDocList />}
          />
          <Route
            path="/Finance/Reports/RptIncomeSum"
            element={<RptIncomeSumPage />}
          />
          <Route
            path="/Finance/Reports/RptDocumentExport"
            element={<RptDocumentExportPage />}
          />

<Route 
path="/Finance/Reports/RptCSBeginningBalanceList"
element={<RptCSBeginningBalanceListPage/>}/>

<Route 
path="/Finance/Reports/RptBalConfirmationPage"
element={<RptBalConfirmationPage/>}/>

<Route
path="/Finance/Reports/RptAuditJournalPage"
element={<RptAuditJournalPage/>}
/>
          {/* ================= SALES - TRANSACTION ================= */}

          <Route
            path="/Sales/Transaction/SalesInvoice"
            element={<SalesInvoice />}
          />

          <Route path="/Sales/Transaction/Invoice" element={<InvoicePage />} />

          <Route
            path="/Sales/Transaction/StockAdjustment"
            element={<StockAdjustmentPage />}
          />
          <Route
            path="/Sales/Transaction/StockTransferPage"
            element={<StockTransfer />}
          />
          <Route
            path="/Sales/Transaction/StockDocumentPost"
            element={<StockDocumentPostPage />}
          />
          <Route
            path="/Sales/Transaction/StockDocumentRePost"
            element={<StockDocumentRePost />}
          />
          <Route
          path="/Sales/Transaction/StockDocumentUnPost"
          element={<StockDocumentUnPost/>}
          />

          {/* ================= SALES - SETUP ================= */}

          <Route
            path="/Sales/Setup/ItemEnquiry"
            element={<ItemEnquiryPage />}
          />
          <Route
            path="/Sales/Setup/SalesPriceList"
            element={<SalesPriceListPage />}
          />

          {/* ================= SALES - REPORT ================= */}

          <Route
            path="/Sales/Reports/StockValue"
            element={<RptStockValuePage />}
          />
          <Route
            path="/Sales/Reports/RptCustomerSales"
            element={<RptCustomerSalesPage />}
          />
          <Route
            path="/Sales/Reports/RptItemSales"
            element={<RptItemSalesPage />}
          />

          {/* ================= PURCHASE - TRANSACTION ================= */}

          <Route
            path="/Purchase/Transaction/PurchaseInvoicePage"
            element={<PurchaseInvoicePage />}
          />
          <Route
            path="/Purchase/Transaction/BeginningStockPage"
            element={<BeginningStockPage />}
          />
          <Route path="/Purchase/Setup/UnitPage" element={<UnitPage />} />
          <Route path="/Purchase/Setup/StaffPage" element={<StaffPage />} />

          {/* ================= PURCHASE - SETUP ================= */}

          <Route path="/Purchase/Setup/ItemPage" element={<ItemPage />} />
          <Route
            path="/Purchase/Setup/ItemGroupPage"
            element={<ItemGroupPage />}
          />
          <Route path="/Purchase/Setup/Currency" element={<CurrencyPage />} />

          {/* ================= PURCHASE - REPORT ================= */}

          <Route
            path="/Purchase/Report/RptSupplierPurchase"
            element={<RptSupplierPurchasePage />}
          />
          <Route
            path="/Purchase/Report/RptItemPurchase"
            element={<RptItemPurchasePage />}
          />
          <Route
            path="/Purchase/Report/RptPOSummary"
            element={<RptPOSummaryPage />}
          />
          <Route
            path="/Purchase/Report/RptStaffSales"
            element={<RptStaffSalesPage />}
          />
          <Route
            path="/Purchase/Report/RptSalesSummary"
            element={<RptSalesSummaryPage />}
          />
          <Route
            path="/Purchase/Report/RptItemMovement"
            element={<RptItemMovementPage />}
          />
          <Route
            path="/Purchase/Report/RptInvoicewiseProfit"
            element={<RptInvoicewiseProfitPage />}
          />
          <Route
            path="/Purchase/Report/RptStockReport"
            element={<RptStockReportPage />}
          />
          <Route
            path="/Purchase/Report/RptStockValuation"
            element={<RptStockValuationPage />}
          />
          <Route
            path="/Purchase/Report/RptStockVerification"
            element={<RptStockVerificationPage />}
          />
          <Route
            path="/Purchase/Report/RptStockAgeing"
            element={<RptStockAgeingPage />}
          />
          <Route
            path="/Purchase/Report/RptDocumentList"
            element={<RptDocumentListPage />}
          />
          <Route
            path="/Purchase/Report/RptSalesPriceList"
            element={<RptSalesPriceListPage />}
          />
          <Route
            path="/Purchase/Report/RptItemList"
            element={<RptItemListPage />}
          />
          <Route
            path="/Purchase/Report/RptItemHistory"
            element={<RptItemHistoryPage />}
          />


          {/* ================= ZATCA ================= */}
          <Route path="/ZATCA/Transaction/ZATCASubmission" element={<ZATCASubmission />} />
          <Route path="/ZATCA/Transaction/RptZatcaPdfA3Generation" element={<RptZatcaPdfA3Generation />} />
          <Route path="/ZATCA/Transaction/RptZatcaDocumentStatus" element={<RptZatcaDocumentStatus />} />

          <Route path="/ZATCA/Setup/SetZATCADocumentPath" element={<SetZATCADocumentPath />} />


          {/* ================= ASSETS  ================= */}

          <Route path="/Assets/Reports/AssetSchedule" element={<AssetSchedulePage />} />
          <Route path="/Assets/Reports/AssetItemList" element={<AssetItemListPage />} />
          <Route path="/Assets/Reports/DepreciationHistory" element={<DepreciationHistoryPage />} />
          <Route path="/Assets/Reports/DepreciationSchedule" element={<DepreciationSchedulePage />} />
          <Route path="/Assets/Reports/DisposalSchedule" element={<DisposalSchedulePage />} />


          <Route path="Assets/Transaction/AssetPurchase" element={<AssetPurchasePage />} />
          <Route path="Assets/Transaction/AssetDisposal" element={<AssetDisposalPage />} />

          <Route path="Assets/Transaction/DepreciationGeneration" element={<DepreciationGenerationPage />} />
          <Route path="Assets/Setting/AssetSetting" element={<AssetSettingPage />} />
          <Route path="Assets/Transaction/DepreciationBeginningBalance" element={<DepreciationBeginningBalancePage />} />
          <Route path="Assets/Transaction/DepreciationJournalList" element={<DepreciationJournalListPage />} />



          {/* ================= SETTINGS ================= */}

          <Route path="/Settings/SetCompanyInfo" element={<SetCompanyInfo />} />
          <Route path="/Settings/SetAuditorInfo" element={<SetAuditorInfo />} />
          <Route path="/Settings/SetBranchInfo" element={<SetBranchInfo />} />
          <Route
            path="/Settings/SetChartOfAccount"
            element={<SetChartOfAccount />}
          />
          <Route
            path="/Setting/SetDefaultBranch"
            element={<SetDefaultBranch />}
          />
          <Route
            path="/Setting/SetActivePeriod"
            element={<SetActivePeriod />}
          />
          {/* the screen's earlier address - kept so old bookmarks still open it */}
          {/* <Route path="/Settings/ChartOfAccountSettings" element={<Navigate to="/Settings/SetChartOfAccount" replace />}
          /> */}
          <Route
            path="/Settings/SetPostingAccount"
            element={<SetPostingAccountPage />}
          />
          <Route
            path="/Setting/SetDrAgeingPeriod"
            element={<SetReceivableAgeingPeriod />}
          />
          <Route
            path="/Setting/SetDatabaseBackupPath"
            element={<SetDatabaseBackupPathPage />}
          />
          <Route
            path="/Setting/ChangeLoginYear"
            element={<ChangeLoginYear />}
          />

          {/* ================= DOCUMENT NUMBER ================= */}

          <Route path="/Settings/SetDocumentNo" element={<SetDocumentNo />} />

          {/* ================= SECURITY ================= */}

          <Route path="/Security/UserLogin" element={<UserLogin />} />
          <Route
            path="/Security/UserPermissionMenu"
            element={<UserPermission />}
          />
          <Route
            path="/Security/UserPermissionBranch"
            element={<UserPermissionBranchPage />}
          />
          <Route path="/Security/UserAudit" element={<UserAudit />} />
          <Route
            path="/Security/UserTransactionAudit"
            element={<UserTransactionAudit />}
          />
          {/* ================= Utility ================= */}

          <Route path="/Utility/FinYearClose" element={<FinanceYearClose />} />
          <Route
            path="/Utility/YearCloseStatus"
            element={<YearCloseStatusPage />}
          />
          <Route
            path="/Utility/RptVerifyDocAccuracy"
            element={<RptVerifyDocAccuracyPage />}
          />
          <Route
            path="/Utility/RptDocsAfterYearClose"
            element={<RptDocumentsAfterYearClosePage />}
          />
          <Route path="/Utility/DatabaseBackup" element={<BackupPage />} />

          {/* ================= ADMINISTRATION ================= */}

          <Route element={<SuperAdminRoute />}>
            <Route path="/Administration/CompanyPage" element={<CompanyPage />} />
            <Route path="/Administration/Branch" element={<BranchPage />} />
            <Route path="/Administration/Year" element={<YearPage />} />
            <Route path="/Administration/Document" element={<DocumentPage />} />
          </Route>

          {/* ================= DEV ================= */}

          <Route path="/dev/PurchaseExpense" element={<PurchaseExpense />} />
          <Route
            path="/dev/StockDocumentPostCancel"
            element={<StockDocumentPostCancel />}
          />
          <Route path="/dev/matchpage" element={<MatchingPage />} />
          <Route path="/dev/unmatchpage" element={<UnMatchPage />} />
          <Route
            path="/Finance/Transaction/Invoice"
            element={<Invoice1Page />}
          />
          <Route path="/Finance/Transaction/DebitNote" element={<DebitNotePage/>} />
          <Route path="/Finance/Transaction/CreditNote" element={<CreditNotePage />} />
          <Route 
          path="/Finance/Transaction/SupplierInvoice"
          element={<SupplierInvoicePage/>}
          />
          <Route path="/Finance/Transaction/SupplierCreditNote" element={<SupplierCreditNotePage />} />

        
          

          {/* <Route path="/dev/MatchEnquiryPage" element={<MatchEnquiryPage />} /> */}

          {/* Unknown URL -> back to "/" ("/" has its own element, so no loop) */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
};

export default AppRoutes;

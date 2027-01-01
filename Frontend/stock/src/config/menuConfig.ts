import React from "react";
import {
  Folder,
  ShoppingCart,
  TrendingUp,
  Wallet,
  Settings,
  Wrench,
  Lock,
  FileCheck,
  ShieldCheck,
} from "lucide-react";
import type { MenuNode } from "../types/menu";


/* =========================================================
   MENU ORDER

   The sidebar lists the menus of a folder by their fmenuid. A menu that has to be listed right after another one of the
   same folder (its own id sorts it later) is named here: fmenuname of the menu -> fmenuname of the menu it follows.
   Customer Division (110207) is listed right after Customer (110202).
========================================================= */

export const MENU_PLACED_AFTER: Record<string, string> = {
  mnuCustomerDivision: "mnuCustomer",
};

/* =========================================================
   ROUTE MAP

   Keyed by fmenuname (the stable, non-localized column),
   confirmed against the real GET /api/menu response.

   Only entries listed here are clickable — anything else
   renders as a disabled row ("isn't available yet"), since
   tblmenu covers far more modules than currently have pages
   built. Fill this in as pages ship.

   Still unresolved (no obvious counterpart in the real data,
   not guessed):
     - Transaction-matching / Transaction-unmatching
       (mnuFinDocPost / mnuFinDocUnPost are Document
       Post/UnPost, a different feature)
========================================================= */

/* =========================================================
   HIDDEN MENU ROWS

   tblmenu rows that exist in the database but must not show in the
   sidebar. The Stock report lives only under Purchase > Reports
   (mnuRptStockReport), so the Sales > Reports > Stock row
   (mnuRptStock) is left out of the menu.
========================================================= */

export const HIDDEN_MENU_NAMES: readonly string[] = [
  "mnuRptStock",
  // Dashboard and its submenu are not shown in the navigation
  "mnuDashboard",
  "mnuGeneralDashboard",
  "mnuSalesDashboard",
];

export const menuRouteMap: Record<string, string> = {
  /* =========================================================
     PURCHASE
  ========================================================= */
  /* =========================================================
     PURCHASE - TRANSACTION
  ========================================================= */

  mnuPurchaseInvoice: "/Purchase/Transaction/PurchaseInvoicePage",
  mnuBeginningStock: "/Purchase/Transaction/BeginningStockPage",

  /* =========================================================
     PURCHASE - SETUP
  ========================================================= */

  mnuItem: "/Purchase/Setup/ItemPage",
  mnuItemGroup: "/Purchase/Setup/ItemGroupPage",
  mnuUnit: "/Purchase/Setup/UnitPage",
  mnuStaff: "/Purchase/Setup/StaffPage",
  mnuCurrency: "/Purchase/Setup/Currency",
  /* =========================================================
     PURCHASE - REPORTS
  ========================================================= */

  "mnuRrptSupplier Purchase": "/Purchase/Report/RptSupplierPurchase",
  mnuRptItemPurchase: "/Purchase/Report/RptItemPurchase",
  mnuRptPOSummary: "/Purchase/Report/RptPOSummary",
  mnuRptStaffSales: "/Purchase/Report/RptStaffSales",
  mnuRptSalesSummary: "/Purchase/Report/RptSalesSummary",
  mnuRptItemMovement: "/Purchase/Report/RptItemMovement",
  irptRptInvoicewiseProfit: "/Purchase/Report/RptInvoicewiseProfit",
  mnuRptStockReport: "/Purchase/Report/RptStockReport",
  mnuRptStockValuation: "/Purchase/Report/RptStockValuation",
  mnuRptStockVerification: "/Purchase/Report/RptStockVerification",
  mnuRptStockAgeing: "/Purchase/Report/RptStockAgeing",
  mnuRptDocumentList: "/Purchase/Report/RptDocumentList",
  mnuRptSalesPriceList: "/Purchase/Report/RptSalesPriceList",
  mnuRptItemList: "/Purchase/Report/RptItemList",
  mnuRptItemHistory: "/Purchase/Report/RptItemHistory",

  /*============================================================
Sales-TRANSACTION
=============================================================*/

  mnuStockAdjustment: "/Sales/Transaction/StockAdjustment",
  mnuStockTransfer: "/Sales/Transaction/StockTransferPage",
  mnuStkDocumentPost: "/Sales/Transaction/StockDocumentPost",
  mnuStkDocumentRePost: "/Sales/Transaction/StockDocumentRePost",
  mnuSalesInvoice: "/Sales/Transaction/SalesInvoice",
  mnuStkDocumentUnPost:"/Sales/Transaction/StockDocumentUnPost",

  /*============================================================
Sales-SETUP
=============================================================*/

  mnuItemEnquiry: "/Sales/Setup/ItemEnquiry",
  mnuSalesPriceList: "/Sales/Setup/SalesPriceList",

  /*============================================================
Sales-REPORT
=============================================================*/
  "mnuRptStock Value": "/Sales/Reports/StockValue",
  mnuRptCustomerSales: "/Sales/Reports/RptCustomerSales",
  mnuRptItemSales: "/Sales/Reports/RptItemSales",


  // ZATCA
  mnuZATCADoxSubmission: "/ZATCA/Transaction/ZATCASubmission",
  mnuZATCAPDFA3Generation: "/ZATCA/Transaction/RptZatcaPdfA3Generation",
  mnurptZATCADoxStatus: "/ZATCA/Transaction/RptZatcaDocumentStatus",

  mnuZATCADoxPath: "/ZATCA/Setup/SetZATCADocumentPath",

  /* =========================================================
     FINANCE 
  ========================================================= */
  /* =========================================================
     FINANCE - TRANSACTION
  ========================================================= */


  mnuReceipt: "/Finance/Transaction/Receipt",
  mnuPayment: "/Finance/Transaction/Payment",
  mnuBeginningBalance: "/Finance/Transaction/GLBeginningBalance",
  mnuJournal: "/Finance/Transaction/journal",
  mnuInvoice: "/Finance/Transaction/Invoice",
  mnuSupplierInvoice: "/Finance/Transaction/SupplierInvoice",
  mnuSupplierInvoiceCreditNote: "/Finance/Transaction/SupplierCreditNote",
mnuDebitNote:"/Finance/Transaction/DebitNote",
  mnuCreditNote: "/Finance/Transaction/CreditNote",
  mnuFinDocPost: "/Finance/Transaction/FinDocPost",
  mnuFinDocPrint: "/Finance/Transaction/FinDocPrint",
  mnuMatching: "/Finance/Transaction/Transaction-matching",
  mnuUnMatching: "/Finance/Transaction/Transaction-matching-reversal",
  mnuMatchEnquiry: "/Finance/Transaction/Transaction-match-enquiry",
  mnuFinDocUnPost:"/Finance/Transaction/UnPostDocuments",
// 
  /* =========================================================
     FINANCE - SETUP
  ========================================================= */

  mnuCustomer: "/Finance/Setup/CustomerPage",
  mnuCustomerDivision: "/Finance/Setup/CustomerDivision",
  mnuSupplier: "/Finance/Setup/SupplierPage",
  mnuMiscCustomerorSupplier: "/Finance/Setup/MiscCustomerSupplier",
  mnuChartOfAccount: "/Finance/Setup/ChartOfAccountList",
  mnuCostCenter: "/Finance/Setup/CostCenter",
  "mnuCustomer/Supplier Country": "/Finance/Setup/CustomerSupplierCountry",
  mnuInactivateAccount: "/Finance/Setup/InactivateAccount",
  /* =========================================================
     FINANCE - REPORTS
  ========================================================= */

  mnuRptChartOfAccount: "/Finance/Reports/RptChartOfAccount",
  mnuRptCustomerList: "/Finance/Reports/RptCustomerList",
  mnuRptSupplierList: "/Finance/Reports/RptSupplierList",
  mnuRptFinYearCloseBal: "/Finance/Reports/RptFinYearCloseBal",
  mnuRptExpenseSum: "/Finance/Reports/RptExpenseSum",
  mnuRptRVPVSum: "/Finance/Reports/RptRVPVSum",
  mnuRptFinDocList: "/Finance/Reports/RptFinDocList",
  mnuRptIncomeSum: "/Finance/Reports/RptIncomeSum",
  mnuRptDocumentExport: "/Finance/Reports/RptDocumentExport",
  mnuRptVATReturn: "/Finance/Reports/RptVATReturn",
  mnuCustSuppBeginningBalance:"/Finance/CSBeginningBalance",
  mnuCSBeginningBalanceList: "/Finance/Reports/RptCSBeginningBalanceList",
  mnuRptBalanceConfirmation:"/Finance/Reports/RptBalConfirmationPage",
  mnuRptAuditJournal:"/Finance/Reports/RptAuditJournalPage",
  // FINANCE - REPORTS - A/R & A/P

  mnuRptSOA: "/Finance/Reports/rptSOA",
  mnuRptReceivables: "/Finance/Reports/RptReceivables",
  mnuRptAgeingDr: "/Finance/Reports/RptAgeingDr",
  mnuRptPayables: "/Finance/Reports/RptPayables",
  mnuRptAgeingCr: "/Finance/Reports/RptAgeingCr",

  // FINANCE - REPORTS - GENERAL LEDGER

  mnuRptGL: "/Finance/Reports/rptGL",
  mnuRptGLGroup: "/Finance/Reports/RptGLGroup",
  mnuRptGLSum: "/Finance/Reports/RptGLSum",

  // FINANCE - REPORTS - FINAL ACCOUNTS

  mnuRptTB: "/Finance/Reports/rptTB",
  mnuRptBS: "/Finance/Reports/RptBS",
  mnuRptPL: "/Finance/Reports/RptPL",


  /* =========================================================
     ASSETS
  ========================================================= */

  // ASSETS - TRANSACTION

  mnuAssetPurchase: "/Assets/Transaction/AssetPurchase",
  mnuAssetDisposal: "/Assets/Transaction/AssetDisposal",
  mnuDeprGeneration: "/Assets/Transaction/DepreciationGeneration",
  mnuDeprBeginningBalance: "/Assets/Transaction/DepreciationBeginningBalance",
  mnuDeprJournalList: "/Assets/Transaction/DepreciationJournalList",

  // ASSETS - REPORTS

  mnuAssetSchedule: "/Assets/Reports/AssetSchedule",
  mnuAssetItemList: "/Assets/Reports/AssetItemList",
  mnuDepreciationHistory: "/Assets/Reports/DepreciationHistory",
  mnuDepreciationSchedule: "/Assets/Reports/DepreciationSchedule",
  mnuDisposalSchedule: "/Assets/Reports/DisposalSchedule",

  // ASSETS - SETTING
  mnuSetAssetAccounts: "/Assets/Setting/SetAssetAccounts",
  mnu12Setting: "/Assets/Setting/AssetSetting",

  /* =========================================================
     SETTINGS
  ========================================================= */

  mnuSetDocumentNo: "/Settings/SetDocumentNo",
  mnuSetBranchInfo: "/Settings/SetBranchInfo",
  mnuSetCompanyInfo: "/Settings/SetCompanyInfo",
  mnuSetChartOfAccount: "/Settings/SetChartOfAccount",
  mnuSetStockPostingAccount: "/Settings/SetPostingAccount",
  mnuSetActivePeriod: "/Setting/SetActivePeriod",
  mnuSetDefaultBranch: "/Setting/SetDefaultBranch",
  mnuSetDrAgeingPeriod: "/Setting/SetDrAgeingPeriod",
  mnuSetDatabaseBackupPath: "/Setting/SetDatabaseBackupPath",
  mnuSetAuditorInfo: "/Settings/SetAuditorInfo",
  mnuChangeLoginYear: "/Setting/ChangeLoginYear",

  /* =========================================================
     SECURITY
  ========================================================= */

  mnuUserLogin: "/Security/UserLogin",
  mnuUserPermissionMenu: "/Security/UserPermissionMenu",
  mnuUserPermissionBranch: "/Security/UserPermissionBranch",
  mnuRptUserAudit: "/Security/UserAudit",
  mnuRptUserTransactionAudit: "/Security/UserTransactionAudit",

  /* =========================================================
     Utility
  ========================================================= */

  mnuFinYearClose: "/Utility/FinYearClose",
  mnuYearCloseStatus: "/Utility/YearCloseStatus",
  mnuRptVerifyDocAccuracy: "/Utility/RptVerifyDocAccuracy",
  mnuRptDocsAfterYearClose: "/Utility/RptDocsAfterYearClose",
  mnuDatabaseBackup: "/Utility/DatabaseBackup",

  /* =========================================================
     ADMINISTRATION
  ========================================================= */

  mnuAdministration: "/Administration",
  mnuCompany: "/Administration/CompanyPage",
  mnuBranch: "/Administration/Branch",
  mnuYear: "/Administration/Year",
  mnuDocument: "/Administration/Document",
};

/* =========================================================
   ADMINISTRATION (synthetic node)

   Not a row in tblmenu — injected into the tree at render
   time in SideNav, only when the logged-in user's userType
   is "AU". Defined here, next to the route/icon maps, so
   there's one place that owns everything about this entry.

   fmenuid "99" is out of tblmenu's real id space (real
   top-level ids are 2 digits starting at "01"), chosen so
   it can never collide with a real menu row.
========================================================= */

export const ADMINISTRATION_NODE: MenuNode = {
  fmenuid: "99",
  fmenuname: "mnuAdministration",
  fmenucaption: "Administration",
  fmenubuttons: "0",
  children: [
    {
      fmenuid: "9901",
      fmenuname: "mnuCompany",
      fmenucaption: "Company",
      fmenubuttons: "0",
      children: [],
    },
    {
      fmenuid: "9902",
      fmenuname: "mnuBranch",
      fmenucaption: "Branch",
      fmenubuttons: "0",
      children: [],
    },
    {
      fmenuid: "9903",
      fmenuname: "mnuYear",
      fmenucaption: "Year",
      fmenubuttons: "0",
      children: [],
    },
    {
      fmenuid: "9904",
      fmenuname: "mnuDocument",
      fmenucaption: "Document",
      fmenubuttons: "0",
      children: [],
    },
  ],
};

/* Rpt Statement of Account (synthetic node)
   Hardcoded in the frontend, injected as a child of
   Finance > Report (fmenuid "1103").
   "110399" is outside the real 1103xx id space (110301–110315). */
// export const RPT_STATEMENT_OF_ACCOUNT_NODE: MenuNode = {
//   fmenuid: "110399",
//   fmenuname: "mnuRptStatementOfAccount",
//   fmenucaption: "Rpt Statement of Account",
//   fmenubuttons: "OA",
//   children: [],
// };

/* Returns a new tree with `child` added under the node whose
   fmenuid is `parentId`. Does nothing if it's already there. */
export function injectChild(
  nodes: MenuNode[],
  parentId: string,
  child: MenuNode,
): MenuNode[] {
  return nodes.map((node) => {
    if (node.fmenuid === parentId) {
      const exists = node.children.some((c) => c.fmenuid === child.fmenuid);
      return exists ? node : { ...node, children: [...node.children, child] };
    }
    return { ...node, children: injectChild(node.children, parentId, child) };
  });
}

/* =========================================================
   ICON MAP

   Only applied at depth 0 (top-level categories). Keyed by
   fmenuname, matched against the real top-level rows seen
   so far: Purchase (01), Sales (02), Finance (11),
   Setting (91), Utility (92), Security (93). Falls back to
   a generic folder icon for anything not listed — add an
   entry here the first time a new top-level category shows
   up in a menu response.
========================================================= */

const topLevelIconMap: Record<string, React.ReactNode> = {
  mnuPurchase: React.createElement(ShoppingCart, { size: 18 }),
  mnuSales: React.createElement(TrendingUp, { size: 18 }),
  mnuZATCA: React.createElement(FileCheck, { size: 18 }),
  mnuFinance: React.createElement(Wallet, { size: 18 }),
  mnu91Setting: React.createElement(Settings, { size: 18 }),
  mnuTools: React.createElement(Wrench, { size: 18 }), // caption: "Utility"
  mnuSecurity: React.createElement(Lock, { size: 18 }),
  mnuAdministration: React.createElement(ShieldCheck, { size: 18 }),
};

const defaultTopLevelIcon = React.createElement(Folder, { size: 18 });

export function getMenuIcon(node: MenuNode, depth: number): React.ReactNode {
  if (depth !== 0) {
    return null;
  }

  return topLevelIconMap[node.fmenuname] ?? defaultTopLevelIcon;
}

export function getMenuRoute(node: MenuNode): string | undefined {
  return menuRouteMap[node.fmenuname];
}

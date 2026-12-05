import { buildHtml, type PrintReport } from "./components/Purchase/Report/RptStockReport/RptStockReportRpt";
import { buildStockReportPdf } from "./components/Purchase/Report/RptStockReport/RptStockReportPdf";
const l = (d: string | null, doc: string, i: number, o: number, b: number) => ({ txtDate: d, txtDocTypeNo: doc, txtTxnNo: "", txtUnitCost: d ? 0 : null, txtQtyIn: i, txtQtyOut: o, txtBalance: b });
const report: PrintReport = {
  txtMode: new URLSearchParams(location.search).get("m") === "S" ? "S" : "D", txtCoName: "Sample Company", txtHeading: "Stock Detail", txtBranch: "Branch : Jeddah", txtReportInfo: "user 05/12/2026",
  detail: [{ lkpBranch: "01", txtBranchName: "Jeddah", items: [{ lkpItemID: "2001", txtItemName: "AC Compressor", txtTotalIn: 111112222, txtTotalOut: 12, txtTotalBalance: 111112210,
    lines: [l(null, "OP", 1111, 0, 1111), l("2026-12-05", "ADJ JD-2600002", 111111111, 0, 111112222), l("2026-12-05", "ST JD-2600003", 0, 11, 111112211)] }] }],
  summary: { branches: [{ lkpBranch: "01", txtBranchName: "Jeddah", totals: { txtQtyOpening: 1105, txtQtyIn: 111111111, txtQtyOut: 12, txtQtyClosing: 111112204 }, lines: [{ lkpItemID: "2001", txtItemName: "AC Compressor", txtUnit: "BOX.", txtQtyOpening: 1111, txtQtyIn: 111111111, txtQtyOut: 12, txtQtyClosing: 111112210 }, { lkpItemID: "ACCSS-1.5MM-CABLE", txtItemName: "Flex Cable", txtUnit: "NOS.", txtQtyOpening: -6, txtQtyIn: 0, txtQtyOut: 0, txtQtyClosing: -6 }] }], totals: { txtQtyOpening: 1105, txtQtyIn: 111111111, txtQtyOut: 12, txtQtyClosing: 111112204 } },
};
(document.getElementById("a") as HTMLIFrameElement).srcdoc = buildHtml(report);
buildStockReportPdf(report).then((b) => { (document.getElementById("b") as HTMLIFrameElement).src = URL.createObjectURL(b); document.title = "pdf ok"; }).catch((e) => (document.title = "pdf error " + e));

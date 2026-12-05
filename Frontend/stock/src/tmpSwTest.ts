import { buildHtml } from "./components/Transaction/StockTransfer/RptStockTransfer";
import { buildStockTransferPdf } from "./components/Transaction/StockTransfer/StockTransferPdf";

const report: any = { txtCoName: "greenspectra", txtBranchName: "Jeddah", txtToBranchName: "Riyadh", txtDocNo: "JD-2600004", dtpDate: "2026-12-05", txtNote: "", txtReportInfo: "TEST",
  rows: [{ txtSlNo: 1, lkpItemID: "2001", lkpItemName: "AC Compressor", txtUnit: "BOX.", txtQty: "1", txtUnitCost: "0", txtTotalCost: "0" }] };
const f = document.createElement("iframe");
f.style.cssText = "width:1000px;height:400px;border:0";
f.srcdoc = buildHtml(report);
document.getElementById("root")!.appendChild(f);
buildStockTransferPdf(report).then((b) => { (window as any).pdf = b.size; }).catch((e) => { (window as any).pdf = String(e); });

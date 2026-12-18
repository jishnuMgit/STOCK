import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import logo from "../../../assets/Finance/Transaction/inovice.png";
import { saveFile } from "../../../pages/Finance/Report/ChartOfAccount/saveFile";
import type {
  InvoicePrintData,
  InvoicePrintRow,
  InvoiceParty,
} from "../../../types/invoicetypes";
import { useMessageModal } from "../../../hooks/useMessageModal";
import CloseButton from "../../common/CloseButton";
import {
  buildZatcaTlvBase64,
  generateQrDataUrl,
} from "../../../utils/qrGenerator";

/* ---------- pagination (counted in text lines) ---------- */
const CHARS_PER_LINE = 85;
const FIRST_PAGE_LINES = 12; // first page when more pages follow
const NEXT_PAGE_LINES = 38;
const FIRST_LAST_LINES = 6; // first page that also holds totals/bank/sign
const NEXT_LAST_LINES = 26; // later page that holds totals/bank/sign
const LINE_MM = 6.4;

const formatAmount = (n: number) =>
  Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const rowLines = (row: InvoicePrintRow) =>
  String(row.description || "")
    .split(/\r?\n/)
    .reduce(
      (s, p) => s + Math.max(1, Math.ceil(p.length / CHARS_PER_LINE)),
      0
    );

const splitIntoPages = (rows: InvoicePrintRow[]): InvoicePrintRow[][] => {
  const pages: InvoicePrintRow[][] = [[]];
  let used = 0;
  let cap = FIRST_PAGE_LINES;

  for (const row of rows) {
    const cost = rowLines(row);
    if (pages[pages.length - 1].length > 0 && used + cost > cap) {
      pages.push([]);
      used = 0;
      cap = NEXT_PAGE_LINES;
    }
    pages[pages.length - 1].push(row);
    used += cost;
  }

  // the last page must also fit totals + bank + sign-off
  const lastCap = pages.length === 1 ? FIRST_LAST_LINES : NEXT_LAST_LINES;
  if (used > lastCap) pages.push([]);

  return pages;
};

/* ---------- images ---------- */
const probeImage = (src: string) =>
  new Promise<boolean>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    image.src = src;
  });

const OptionalImage: React.FC<{ sources: string[]; className: string }> = ({
  sources,
  className,
}) => {
  const [resolved, setResolved] = useState<string | null | undefined>(
    undefined
  );
  const sourceKey = sources.join("|");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const s of sourceKey.split("|")) {
        if (await probeImage(s)) {
          if (!cancelled) setResolved(s);
          return;
        }
      }
      if (!cancelled) setResolved(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceKey]);

  if (resolved === undefined) return <span data-image-pending="true" />;
  if (resolved === null) return null;
  return <img src={resolved} alt="" className={className} />;
};

/* ---------- party block (Seller / Buyer) ---------- */
const PARTY_FIELDS: {
  en: string;
  ar: string;
  get: (p: InvoiceParty) => { en: string; ar: string };
}[] = [
  { en: "Name", ar: "الإسم", get: (p) => ({ en: p.name, ar: p.nameAr }) },
  { en: "Building No.", ar: "رقم المبنى", get: (p) => ({ en: p.buildingNo, ar: p.buildingNo }) },
  { en: "Street Name", ar: "اسم الشارع", get: (p) => ({ en: p.streetName, ar: p.streetNameAr }) },
  { en: "District", ar: "المنطقة", get: (p) => ({ en: p.district, ar: p.districtAr }) },
  { en: "City", ar: "المدينة", get: (p) => ({ en: p.city, ar: p.cityAr }) },
  { en: "Country", ar: "الدولة", get: (p) => ({ en: p.country, ar: p.countryAr }) },
  { en: "Postal Code", ar: "الرمز البريدى", get: (p) => ({ en: p.postalCode, ar: p.postalCode }) },
  { en: "Additional No.", ar: "الرقم الإضافي", get: (p) => ({ en: p.additionalNo, ar: p.additionalNo }) },
  { en: "VAT Number", ar: "الرقم الضريبي", get: (p) => ({ en: p.vatNumber, ar: p.vatNumber }) },
];

const PartyTable: React.FC<{
  party: InvoiceParty;
  enTitle: string;
  arTitle: string;
  otherEn: string;
  otherAr: string;
}> = ({ party, enTitle, arTitle, otherEn, otherAr }) => {
  const body = [
    ...PARTY_FIELDS.map((f) => ({
      label: f.en,
      labelAr: f.ar,
      ...f.get(party),
    })),
    {
      label: otherEn,
      labelAr: otherAr,
      en: party.otherId,
      ar: party.otherId,
    },
  ];

  return (
    <table className="inv-party">
      <colgroup>
        <col style={{ width: "21%" }} />
        <col style={{ width: "33%" }} />
        <col style={{ width: "33%" }} />
        <col style={{ width: "13%" }} />
      </colgroup>
      <thead>
        <tr>
          <th colSpan={2} className="inv-left">{enTitle}</th>
          <th colSpan={2} className="inv-right" dir="rtl">{arTitle}</th>
        </tr>
      </thead>
      <tbody>
        {body.map((r, i) => (
          <tr key={i}>
            <td className="inv-nowrap">{r.label}<span className="inv-colon">:</span></td>
            <td>{r.en}</td>
            <td dir="rtl" className="inv-right">{r.ar}</td>
            <td dir="rtl" className="inv-right inv-nowrap">
              <span className="inv-colon-ar">:</span>{r.labelAr}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

/* ---------- page top: info table + logo + QR ---------- */
const InvoiceTop: React.FC<{ data: InvoicePrintData; qr: string }> = ({
  data,
  qr,
}) => {
  const info = [
    { en: "Invoice Number", ar: "رقم الفاتورة", v: data.invoiceNo, big: true },
    { en: "Invoice Issue Time", ar: "وقت إصدار الفاتورة", v: data.issueTime },
    { en: "Invoice Issue Date", ar: "تاريخ إصدار الفاتورة", v: data.issueDate },
  ];

  return (
    <>
      <div className="inv-title">
        {data.heading || "TAX INVOICE - فاتورة ضريبية"}
      </div>

      <div className="inv-top">
        <table className="inv-info">
          <colgroup>
            <col style={{ width: "28%" }} />
            <col style={{ width: "37%" }} />
            <col style={{ width: "35%" }} />
          </colgroup>
          <tbody>
            {info.map((r) => (
              <tr key={r.en}>
                <td>{r.en}<span className="inv-colon">:</span></td>
                <td className={r.big ? "inv-docno" : ""}>{r.v}</td>
                <td dir="rtl" className="inv-right">
                  <span className="inv-colon-ar">:</span>{r.ar}
                </td>
              </tr>
            ))}
            <tr><td /><td /><td /></tr>
          </tbody>
        </table>

        <div className="inv-logo-box">
          <OptionalImage sources={[logo]} className="inv-logo" />
        </div>

        <div className="inv-qr-box">
          {qr ? (
            <img src={qr} alt="" className="inv-qr" />
          ) : (
            <span data-image-pending="true" />
          )}
        </div>
      </div>
    </>
  );
};

/* ---------- component ---------- */
interface InvoicePrintProps {
  data: InvoicePrintData;
  fileBase: string;
  buildPdf: (previewRoot: HTMLElement) => Promise<Blob>;
  onClose: () => void;
}

const InvoicePrint: React.FC<InvoicePrintProps> = ({
  data,
  fileBase,
  buildPdf,
  onClose,
}) => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const pages = splitIntoPages(data.rows);

  const frameRef = useRef<HTMLIFrameElement>(null);
  const downloading = useRef(false);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState("");
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);

  // QR (ZATCA TLV unless data.qrText is supplied)
  useEffect(() => {
    let cancelled = false;
    const text =
      data.qrText ||
      buildZatcaTlvBase64({
        sellerName: data.seller.name,
        vatNumber: data.seller.vatNumber,
        timestamp: data.issueTime,
        totalWithVat: data.totalDue,
        vatAmount: data.totalVat,
      });

    generateQrDataUrl(text)
      .then((url) => !cancelled && setQr(url))
      .catch((e) => console.error("QR error:", e));

    return () => {
      cancelled = true;
    };
  }, [data]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const frame = frameRef.current;
    const frameDoc = frame?.contentDocument;
    if (!frame || !frameDoc) return;

    frameDoc.open();
    frameDoc.write(
      '<!doctype html><html><head><meta charset="utf-8" />' +
        '<meta name="viewport" content="width=device-width, initial-scale=1.0" />' +
        "<title>Invoice Preview</title></head><body></body></html>"
    );
    frameDoc.close();
    setMountNode(frameDoc.body);

    return () => setMountNode(null);
  }, []);

  const waitForPreviewImages = async () => {
    const frameDoc = frameRef.current?.contentDocument;
    if (!frameDoc) throw new Error("The invoice preview is not ready.");

    await new Promise<void>((resolve) => {
      let attempts = 0;
      const timer = window.setInterval(() => {
        attempts += 1;
        const pending =
          frameDoc.querySelector("[data-image-pending]") !== null ||
          Array.from(frameDoc.images).some((i) => !i.complete);
        if ((!pending && attempts >= 3) || attempts >= 50) {
          window.clearInterval(timer);
          resolve();
        }
      }, 100);
    });
  };

  const handlePrint = async () => {
    const w = frameRef.current?.contentWindow;
    if (!w) return;
    await waitForPreviewImages();
    w.focus();
    w.print();
  };

  const handleDownload = async () => {
    if (busy || downloading.current) return;
    downloading.current = true;
    setBusy(true);

    try {
      await waitForPreviewImages();
      const root =
        frameRef.current?.contentDocument?.querySelector<HTMLElement>(
          ".inv-preview-root"
        );
      if (!root) throw new Error("The invoice preview is not ready.");

      const blob = await buildPdf(root);
      if (!blob) return;

      const saved = await saveFile(blob, `${fileBase}.pdf`, "pdf");
      if (saved) {
        notify.success("PDF file downloaded");
        onClose();
      }
    } catch (error) {
      console.error("Invoice download error:", error);
      notify.error("Could not create the PDF file.");
    } finally {
      downloading.current = false;
      setBusy(false);
    }
  };

  return (
    <div
      className="receipt-preview-overlay"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        background: "rgba(0, 0, 0, 0.45)",
      }}
    >
      {messageDialog}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Invoice Print Preview"
        style={{
          display: "flex",
          flexDirection: "column",
          width: "min(1100px, 96vw)",
          height: "min(850px, 90vh)",
          overflow: "hidden",
          border: "1px solid #9ca3af",
          background: "#ffffff",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.3)",
        }}
      >
        <header className="flex h-9 items-center border-b border-slate-300 bg-[#78d4a4] pr-2">
          <h1 data-message-title className="ml-2.5 text-[17px] font-semibold">
            Print Preview
          </h1>
          <div className="ml-auto">
            <CloseButton onClose={() => onClose()} />
          </div>
        </header>

        <iframe
          ref={frameRef}
          title="invoice-preview"
          style={{
            display: "block",
            flex: 1,
            width: "100%",
            minHeight: 0,
            border: 0,
            background: "#60656a",
          }}
        >
          {mountNode &&
            createPortal(
              <div className="inv-preview-root">
                <div className="inv-doc">
                  {pages.map((pageRows, pageIndex) => {
                    const isLast = pageIndex === pages.length - 1;

                    return (
                      <div className="inv-sheet" key={pageIndex}>
                        <section className="inv-page">
                          <InvoiceTop data={data} qr={qr} />

                          {pageIndex === 0 && (
                            <div className="inv-parties">
                              <PartyTable
                                party={data.seller}
                                enTitle="Seller"
                                arTitle="البائع"
                                otherEn="Other Seller ID"
                                otherAr="رقم البائع"
                              />
                              <PartyTable
                                party={data.buyer}
                                enTitle="Buyer"
                                arTitle="المشترى"
                                otherEn="Other Buyer ID"
                                otherAr="رقم المشترى"
                              />
                            </div>
                          )}

                          <table className="inv-lines">
                            <colgroup>
                              <col style={{ width: "6%" }} />
                              <col style={{ width: "44%" }} />
                              <col style={{ width: "14%" }} />
                              <col style={{ width: "10%" }} />
                              <col style={{ width: "12%" }} />
                              <col style={{ width: "14%" }} />
                            </colgroup>
                            <thead>
                              <tr>
                                <th className="inv-left">
                                  <div dir="rtl" className="inv-left">الرقم</div>
                                  <div>Line #</div>
                                </th>
                                <th className="inv-left">
                                  <div dir="rtl" className="inv-left">وصف المادة</div>
                                  <div>Description</div>
                                </th>
                                <th className="inv-right">
                                  <div dir="rtl">إجمالي باستثناء ضريبة القيمة</div>
                                  <div>Total Excl. VAT</div>
                                </th>
                                <th className="inv-right">
                                  <div dir="rtl">ضريبة %</div>
                                  <div>VAT %</div>
                                </th>
                                <th className="inv-right">
                                  <div dir="rtl">قيمة الضريبه</div>
                                  <div>VAT Amt.</div>
                                </th>
                                <th className="inv-right">
                                  <div dir="rtl">مبلغ الفواتير يشمل الضريبة</div>
                                  <div>Total Incl. VAT</div>
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {pageRows.map((row, i) => (
                                <tr
                                  key={`${row.lineNo}-${i}`}
                                  style={{ height: `${rowLines(row) * LINE_MM}mm` }}
                                >
                                  <td>{row.lineNo}</td>
                                  <td className="inv-pre">{row.description}</td>
                                  <td className="inv-right">{formatAmount(row.totalExclVat)}</td>
                                  <td className="inv-right">{formatAmount(row.vatPercent)}</td>
                                  <td className="inv-right">{formatAmount(row.vatAmount)}</td>
                                  <td className="inv-right">{formatAmount(row.totalInclVat)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>

                          {isLast && (
                            <>
                              <div className="inv-totals-wrap">
                                <table className="inv-totals">
                                  <colgroup>
                                    <col style={{ width: "22%" }} />
                                    <col style={{ width: "50%" }} />
                                    <col style={{ width: "28%" }} />
                                  </colgroup>
                                  <tbody>
                                    <tr className="inv-totals-head">
                                      <td>Total Amounts</td>
                                      <td colSpan={2} dir="rtl" className="inv-right">
                                        إجمالي المبالغ
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Total (Excluding VAT)</td>
                                      <td dir="rtl" className="inv-right">إجمالي باستثناء ضريبة القيمة</td>
                                      <td className="inv-right">{formatAmount(data.totalExclVat)}</td>
                                    </tr>
                                    <tr>
                                      <td>Total VAT</td>
                                      <td dir="rtl" className="inv-right">إجمالي مبلغ ضريبة القيمة المضافة</td>
                                      <td className="inv-right">{formatAmount(data.totalVat)}</td>
                                    </tr>
                                    <tr className="inv-due">
                                      <td>Total Amount Due in {data.currency}</td>
                                      <td dir="rtl" className="inv-right">المبلغ الإجمالي المستحق بالريال السعودي</td>
                                      <td className="inv-right">{formatAmount(data.totalDue)}</td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>

                              <div className="inv-words">
                                ({data.currency} : {data.amountInWords})
                              </div>

                              {data.bank && (
                                <table className="inv-bank">
                                  <thead>
                                    <tr>
                                      <th>Bank</th>
                                      <th>IBAN Number</th>
                                      <th>Account Number</th>
                                      <th>Branch</th>
                                      <th>Beneficiary Name</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    <tr>
                                      <td>{data.bank.bank}</td>
                                      <td>{data.bank.iban}</td>
                                      <td>{data.bank.accountNumber}</td>
                                      <td>{data.bank.branch}</td>
                                      <td>{data.bank.beneficiary}</td>
                                    </tr>
                                  </tbody>
                                </table>
                              )}

                              <div className="inv-signoff">
                                <div>
                                  Prepared By : <span>{data.preparedBy}</span>
                                </div>
                                <div className="inv-sign-mid" dir="rtl">
                                  تم الاعداد من قبل :
                                </div>
                                <div>Received By :</div>
                                <div dir="rtl">المستلم :</div>
                              </div>
                            </>
                          )}
                        </section>
                      </div>
                    );
                  })}
                </div>

                <style>{`
                  @page { size: A4; margin: 5mm 7.5mm 0 12mm; }

                  html, body { width: 100%; min-height: 100%; margin: 0; padding: 0; background: white; }
                  body { min-height: 100vh; overflow: auto; display: flex; justify-content: center; }

                  .inv-preview-root {
                    display: block; width: 210mm; margin: 0; padding: 16px 0 24px;
                    zoom: min(1, calc((100vw - 32px) / 793.7px));
                  }
                  .inv-sheet {
                    position: relative; width: 210mm; height: 297mm; margin: 0 auto 14px;
                    overflow: hidden; background: #fff; border: 0.25mm solid #42464a;
                    box-shadow: 0 1px 8px rgba(0,0,0,.35);
                    break-after: page; page-break-after: always;
                  }
                  .inv-sheet:last-child { break-after: auto; page-break-after: auto; }

                  .inv-doc {
                    width: 210mm; color: #000; font-family: "Segoe UI", Tahoma, Arial, sans-serif;
                    font-size: 8.5pt; line-height: 1.25;
                  }
                  .inv-doc * { box-sizing: border-box; }
                  .inv-page { position: relative; width: 190.5mm; margin: 5mm 0 0 12mm; }

                  .inv-left { text-align: left; }
                  .inv-right { text-align: right; }
                  .inv-nowrap { white-space: nowrap; }
                  .inv-pre { white-space: pre-wrap; }
                  .inv-colon { position: absolute; right: 1mm; }
                  .inv-colon-ar { position: absolute; left: 1mm; }

                  /* title bar */
                  .inv-title {
                    height: 9mm; display: flex; align-items: center; justify-content: center;
                    background: #dedede; font-size: 15pt;
                  }

                  /* top: info + logo + qr */
                  .inv-top {
                    display: grid; grid-template-columns: 48% 33% 19%;
                    height: 36mm; margin-top: 1.5mm; border: 0.25pt solid #cfcfcf;
                  }
                  .inv-info { width: 100%; height: 100%; border-collapse: collapse; table-layout: fixed; }
                  .inv-info td {
                    position: relative; padding: 0 2mm; border: 0.25pt solid #cfcfcf;
                    vertical-align: middle; font-size: 9pt;
                  }
                  .inv-docno { font-size: 14pt; }
                  .inv-logo-box { display: flex; align-items: center; justify-content: center; padding: 1mm; }
                  .inv-logo { max-width: 100%; max-height: 100%; object-fit: contain; }
                  .inv-qr-box { display: flex; align-items: flex-start; justify-content: center; padding: 1mm; }
                  .inv-qr { width: 30mm; height: 30mm; }

                  /* parties */
                  .inv-parties { display: grid; grid-template-columns: 1fr 1fr; margin-top: 1.5mm; }
                  .inv-party { width: 100%; border-collapse: collapse; table-layout: fixed; }
                  .inv-party th {
                    background: #dedede; padding: 1mm 2mm; font-size: 10pt; font-weight: bold;
                  }
                  .inv-party td {
                    position: relative; padding: 0.7mm 4mm 0.7mm 1.5mm; vertical-align: top;
                    border: 0.25pt solid #cfcfcf; overflow-wrap: anywhere;
                  }

                  /* lines */
                  .inv-lines { width: 100%; margin-top: 2mm; border-collapse: collapse; table-layout: fixed; }
                  .inv-lines th {
                    background: #dedede; padding: 1.5mm 2mm; font-weight: normal; vertical-align: bottom;
                  }
                  .inv-lines td { padding: 1.2mm 2mm 0; vertical-align: top; }

                  /* totals */
                  .inv-totals-wrap { display: flex; justify-content: flex-end; margin-top: 0.5mm; border: 0.25pt solid #cfcfcf; min-height: 36mm; }
                  .inv-totals { width: 66%; border-collapse: collapse; table-layout: fixed; margin-left: auto; }
                  .inv-totals td { position: relative; padding: 1.2mm 2mm; border: 0.25pt solid #cfcfcf; }
                  .inv-totals-head td { font-weight: bold; font-size: 11pt; }
                  .inv-due td:last-child { font-size: 11pt; }

                  .inv-words { margin: 5mm 0 0 1mm; font-size: 10pt; }

                  /* bank */
                  .inv-bank {
                    width: 100%; margin-top: 12mm; border-collapse: collapse;
                    border: 0.25pt solid #f0a050; text-align: center;
                  }
                  .inv-bank th { background: #dedede; font-weight: normal; padding: 1.5mm; border: 0.25pt solid #f0a050; }
                  .inv-bank td { padding: 1.5mm; border: 0.25pt solid #f0a050; }

                  /* sign-off */
                  .inv-signoff {
                    display: grid; grid-template-columns: 1fr 1fr 1fr 1fr;
                    margin-top: 14mm; font-size: 9pt;
                  }
                  .inv-sign-mid { text-align: right; padding-right: 2mm; }

                  @media print {
                    html, body { width: auto; height: auto; min-height: 0; overflow: visible; display: block; }
                    .inv-preview-root { width: 190.5mm; padding: 0; zoom: 1; }
                    .inv-doc { width: 190.5mm; }
                    .inv-sheet {
                      width: 190.5mm; height: 286mm; margin: 0; overflow: hidden;
                      border: 0; box-shadow: none; break-after: page; page-break-after: always; break-inside: avoid;
                    }
                    .inv-sheet:last-child { break-after: auto; page-break-after: auto; }
                    .inv-page { width: 190.5mm; margin: 0; }
                    .inv-top, .inv-parties, .inv-totals-wrap, .inv-bank, .inv-signoff { break-inside: avoid; }
                  }
                `}</style>
              </div>,
              mountNode
            )}
        </iframe>

        <div
          className="border-t border-gray-400"
          style={{
            minHeight: 56,
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexWrap: "wrap",
            gap: 16,
            padding: "8px 20px",
            background: "#ffffff",
            boxSizing: "border-box",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button type="button" className="btn-style" onClick={handlePrint} disabled={busy}>
              <u>P</u>rint
            </button>
            <button type="button" className="btn-style" onClick={handleDownload} disabled={busy}>
              <u>D</u>ownload
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default InvoicePrint;
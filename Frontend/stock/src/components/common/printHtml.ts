// printHtml.ts
// What the report print files (the Beginning Balance, Stock Transfer ... reports)
// share: the text escapers of their HTML, and the browser print dialog opened from a
// hidden iframe (no pop-up to be blocked).

export const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// "Branch : Jeddah" with the name in bold ("Branch : <b>Jeddah</b>"); a text without the " : " is only escaped
export const branchLineHtml = (text: unknown) => {
  const t = String(text ?? "");
  const i = t.indexOf(" : ");
  return i < 0 ? esc(t) : `${esc(t.slice(0, i))} : <b>${esc(t.slice(i + 3))}</b>`;
};

// text placed inside a CSS string ("...") in the print stylesheet
export const cssStr = (v: unknown) =>
  String(v ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/</g, "\\3C ")
    .replace(/[\r\n]+/g, " ");

// The Print Preview shows the page on screen, and a browser draws the @page margin boxes ("Page x / y", "Printed By : ...")
// only when it prints. So the preview shows the user and the time itself: this returns the preview's extra CSS and the
// line "Printed By : ..." (bottom right, in the font of the page's own margin box), taken from the page's @bottom-right rule.
// The line stays at the BOTTOM of the preview window (where the PDF and the printed page have it), also under a short report.
// Put the style before </head> and the line before </body>; a page without a "Printed By" rule gets nothing.
export const previewPrintedLine = (html: string): { css: string; line: string } => {
  const rule = /@bottom-right\s*\{\s*content:\s*"([A-Za-z ]+) : ((?:[^"\\]|\\.)*)";\s*font:\s*([^;}]+);/.exec(html);
  if (!rule) return { css: "", line: "" };

  // the word before the info: "Printed By", or "Created By" on a document that shows who saved it
  const label = rule[1];

  // undo cssStr(): \3C = "<", \" = ", \\ = \
  const text = rule[2]
    .replace(/\\3C /g, "<")
    .replace(/\\(["\\])/g, "$1");

  return {
    css: `body{padding-bottom:28px}.preview-printed{position:fixed;right:0;bottom:0;margin:0;padding:4px 20px;background:#fff;z-index:2;text-align:right;font:${rule[3]};color:#000}`,
    line: `<div class="preview-printed">${esc(label)} : ${esc(text)}</div>`,
  };
};

// The preview also shows "Page x of y" - a browser draws it (the page's @top-right margin box) only when it prints. This returns
// the label for the preview: at the right end of the Branch line - or of a line of its own (td.pagerow, between the heading and the Branch line) - the first td.pagerow / td.sub / td.info / td.br of the page - where the PDF
// and the printed page put it), in the font of the page's own margin box. The label starts as "Page 1 of 1"; the preview puts
// the real number of pages in it (the class "preview-page"). A page without a "Page" margin box gets nothing.
export const previewPageNumber = (html: string): { css: string; label: string; script: string } => {
  const rule = /@top-right\s*\{\s*content:\s*"Page "[^;]*;\s*font:\s*([^;}]+);/.exec(html);
  if (!rule) return { css: "", label: "", script: "" };

  return {
    css: `.preview-page{position:absolute;right:${html.includes('class="pagerow"') ? 32 : 20}px;top:0;visibility:hidden;font:${rule[1]};color:#000}`,
    label: `<div class="preview-page">Page 1 of 1</div>`,
    script:
      `<script>(function(){var p=document.querySelector('.preview-page');var e=document.querySelector('td.pagerow,td.sub,td.info,td.br');` +
      `if(!p||!e)return;p.style.top=(e.getBoundingClientRect().top+window.scrollY)+'px';p.style.visibility='visible';})();</script>`,
  };
};

// How many pages a PDF made by jsPDF has: every page object is "/Type /Page" (the page tree is "/Type /Pages")
export const countPdfPages = async (blob: Blob): Promise<number> => {
  const text = new TextDecoder("latin1").decode(await blob.arrayBuffer());
  return (text.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
};

// A report in the app font (Inter) loads it itself, in its own CSS. The print dialog must not open before the font is
// there, or the page would print in the fallback font: wait for the page to load, then for the font, but never longer than
// a few seconds (offline: the fallback font prints).
const FONT_WAIT_MS = 3000;

const whenWebFontReady = (win: Window): Promise<void> =>
  new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };

    setTimeout(finish, FONT_WAIT_MS);

    const waitForFonts = () => {
      const fonts = win.document.fonts;
      if (!fonts) return finish();

      Promise.all([fonts.load('9pt "Inter"'), fonts.load('bold 9pt "Inter"')])
        .then(() => fonts.ready)
        .then(finish, finish);
    };

    if (win.document.readyState === "complete") waitForFonts();
    else win.addEventListener("load", waitForFonts, { once: true });
  });

export const printHtmlDocument = (html: string): void => {
  const iframe = document.createElement("iframe");
  iframe.style.cssText =
    "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    throw new Error("Could not open the print view");
  }

  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => setTimeout(() => iframe.remove(), 500);
  win.addEventListener("afterprint", cleanup);

  const openPrintDialog = () => {
    win.focus();
    win.print();
    // some browsers never fire afterprint: remove it anyway after a minute
    setTimeout(() => iframe.remove(), 60000);
  };

  // let the iframe lay out before printing - and, for a page in the Inter font, let the font arrive
  setTimeout(() => {
    if (html.includes('"Inter"')) void whenWebFontReady(win).then(openPrintDialog);
    else openPrintDialog();
  }, 250);
};

// Prints a PDF file (what jsPDF made) through the browser's print window, from a hidden iframe. The PDF has the page
// number, the branch and the report info exactly where the report puts them (a browser can draw "Page x of y" only in
// the page margin when it prints a web page, never on the branch line).
export const printPdfBlob = (blob: Blob): Promise<void> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";

    const cleanup = () => {
      iframe.remove();
      URL.revokeObjectURL(url);
    };

    iframe.onload = () => {
      // the browser's PDF viewer needs a moment after the load before it can print
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          resolve();
          // some browsers never say when the printing is over: remove it after a minute
          setTimeout(cleanup, 60000);
        } catch (error) {
          cleanup();
          reject(error);
        }
      }, 500);
    };

    iframe.onerror = () => {
      cleanup();
      reject(new Error("Could not open the PDF"));
    };

    iframe.src = url;
    document.body.appendChild(iframe);
  });

import React, { useLayoutEffect, useRef, useState } from "react";

import AuditInfo from "./AuditInfo";

/* =========================================================
   AUDIT INFO ROW
   The C.: / M.: lines (common/AuditInfo) of a saved document, at the right end
   of their row. A long user id makes them grow to the left, but no further than
   the left edge of the Clear button (a longer text goes on a new line).

   The Clear button is found by its id (btnClear); its place is measured, so it
   holds when the window or the side menu changes size.

   className places the row: by default it is a row of its own, the full width of
   its parent (the screens put it above the buttons); a screen with an absolute
   layout gives it its own place ("absolute left-0 right-[42px] top-[40px]").
========================================================= */

interface AuditInfoRowProps {
  createdBy?: string | null;
  modifiedBy?: string | null;
  clearId?: string;
  className?: string;
}

const AuditInfoRow: React.FC<AuditInfoRowProps> = ({
  createdBy,
  modifiedBy,
  clearId = "btnClear",
  className = "",
}) => {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [leftLimit, setLeftLimit] = useState(0);

  const hasInfo = !!(createdBy ?? "").trim() || !!(modifiedBy ?? "").trim();

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;

    const measure = () => {
      const clear = document.getElementById(clearId);
      if (!clear) return;

      // measured from the row's own left edge, without the padding that is set here
      setLeftLimit(
        Math.max(0, Math.round(clear.getBoundingClientRect().left - row.getBoundingClientRect().left)),
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    window.addEventListener("resize", measure);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [clearId, hasInfo]);

  if (!hasInfo) return null;

  return (
    <div ref={rowRef} className={`flex justify-end ${className}`} style={{ paddingLeft: leftLimit }}>
      <AuditInfo createdBy={createdBy} modifiedBy={modifiedBy} />
    </div>
  );
};

export default AuditInfoRow;

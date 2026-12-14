import React from "react";

import AuditInfo from "./AuditInfo";

/* =========================================================
   AUDIT INFO ROW
   The C.: / M.: lines (common/AuditInfo) of a saved document, at the left end
   of their row (the same place as on the Receipt / Payment screens).

   className places the row: by default it is a row of its own, the full width of
   its parent (the screens put it above the buttons); a screen with an absolute
   layout gives it its own place ("absolute left-3 top-[40px]").
========================================================= */

interface AuditInfoRowProps {
  createdBy?: string | null;
  modifiedBy?: string | null;
  className?: string;
  // keeps the row's height when there is nothing to show (an empty form), so the page does not
  // get shorter - and the grid above does not move - when a saved document is cleared
  keepSpace?: boolean;
}

const AuditInfoRow: React.FC<AuditInfoRowProps> = ({
  createdBy,
  modifiedBy,
  className = "",
  keepSpace = false,
}) => {
  const hasInfo = !!(createdBy ?? "").trim() || !!(modifiedBy ?? "").trim();
  if (!hasInfo) return keepSpace ? <div className={`min-h-[35px] ${className}`} aria-hidden="true" /> : null;

  return (
    <div className={`flex justify-start ${className}`}>
      <AuditInfo createdBy={createdBy} modifiedBy={modifiedBy} />
    </div>
  );
};

export default AuditInfoRow;

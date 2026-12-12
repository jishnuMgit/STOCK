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
}

const AuditInfoRow: React.FC<AuditInfoRowProps> = ({
  createdBy,
  modifiedBy,
  className = "",
}) => {
  const hasInfo = !!(createdBy ?? "").trim() || !!(modifiedBy ?? "").trim();
  if (!hasInfo) return null;

  return (
    <div className={`flex justify-start ${className}`}>
      <AuditInfo createdBy={createdBy} modifiedBy={modifiedBy} />
    </div>
  );
};

export default AuditInfoRow;

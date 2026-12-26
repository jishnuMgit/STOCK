import { useCallback, useState } from "react";

import { ApiError } from "./useCSBeginningBalance";
import type { PrintReport } from "../components/Finance/Report/RptCSBeginningBalanceList/RptCSBeginningBalanceListRpt";

/* =========================================================
   C/S BEGINNING BALANCE LIST: the print and the Excel file (/RptCSBeginningBalanceList)
========================================================= */

const api = import.meta.env.VITE_API_URL;

// rdgAccount "One": lkpCSAccountID; "Range": from lkpFromCSAccountID to lkpToCSAccountID; "All": every one of them
export type ListFilter = {
  rdgCS: "C" | "S";
  rdgAccount: "One" | "Range" | "All";
  lkpCSAccountID: string;
  lkpFromCSAccountID: string;
  lkpToCSAccountID: string;
};

const post = (path: string, filter: ListFilter) =>
  fetch(`${api}/RptCSBeginningBalanceList/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ PstrCoID: localStorage.getItem("PstrCoID") ?? "", ...filter }),
  });

export const useRptCSBeginningBalanceList = () => {
  const [loading, setLoading] = useState(false);

  const fetchPrint = useCallback(async (filter: ListFilter): Promise<PrintReport> => {
    setLoading(true);
    try {
      const response = await post("printBeginningBalanceList", filter);
      const result = await response.json();
      if (!response.ok || !result.success) throw new ApiError(result.message, result.field);
      return { ...result.header, rows: result.data } as PrintReport;
    } finally {
      setLoading(false);
    }
  }, []);

  // the Excel file of the Print Preview, made by the server
  const fetchExcelFile = useCallback(async (filter: ListFilter): Promise<Blob> => {
    const response = await post("downloadBeginningBalanceListExcel", filter);

    // an error comes back as JSON, the file as a blob
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new ApiError(result?.message || "Could not create the Excel file");
    }

    return response.blob();
  }, []);

  return { loading, fetchPrint, fetchExcelFile };
};

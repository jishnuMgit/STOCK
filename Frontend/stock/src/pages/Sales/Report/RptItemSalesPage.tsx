import React, { useState } from "react";
import type { PairSelectOption } from "../../../components/common/CustomLinkedPairSelect";
import {
  BranchFilter,
  PairFilter,
  PeriodFilter,
  PostStatusFilter,
  ReportForm,
  ReportPrintRow,
} from "../../../components/common/ReportFilters";

// Item Sales - the form only (not connected to the server yet), laid out with the common template of the report forms
// (components/common/ReportFilters.tsx), like every other report page.

type Option = { value: string; label: string };

/* Replace these with data from your API */
const branchOptions: Option[] = [
  { value: "OFFICE", label: "OFFICE" },
  { value: "BRANCH 1", label: "BRANCH 1" },
  { value: "BRANCH 2", label: "BRANCH 2" },
];

// the items: one list, "ID | Name" in the ID box and "Name | ID" in the Name box
const itemPairOptions: PairSelectOption[] = [
  { value: "1001", firstLabel: "1001", secondLabel: "Item One" },
  { value: "1002", firstLabel: "1002", secondLabel: "Item Two" },
];

const postStatusOptions: Option[] = [
  { value: "ALL", label: "All" },
  { value: "POSTED", label: "Posted" },
  { value: "UNPOSTED", label: "Not Posted" },
];

const RptItemSalesPage: React.FC = () => {
  const [branchMode, setBranchMode] = useState("One Branch"); // rdgBranch
  const [branch, setBranch] = useState<Option | null>(branchOptions[0]); // lkpBranch

  const [itemMode, setItemMode] = useState("One Item"); // rdgItem
  const [itemId, setItemId] = useState(""); // lkpItemID / lkpItemName

  const [fromDate, setFromDate] = useState(""); // dtpFromDate
  const [toDate, setToDate] = useState(""); // dtpToDate
  const [postStatus, setPostStatus] = useState<Option | null>(postStatusOptions[0]); // lkpPostStatus

  const handlePrint = () => {
    console.log({
      branchMode,
      branch: branchMode === "One Branch" ? branch : null,
      itemMode,
      itemId: itemMode === "One Item" ? itemId : null,
      fromDate,
      toDate,
      postStatus,
    });
  };

  return (
     <div className="w-full h-full bg-white flex justify-center items-start">
<div className="w-240">
    <ReportForm wide title="Item Sales">
      <BranchFilter
        mode={branchMode}
        onModeChange={setBranchMode}
        options={branchOptions}
        value={branch}
        onChange={setBranch}
      />

      <PairFilter
        name="Item"
        mode={itemMode}
        onModeChange={(mode) => {
          setItemMode(mode);
          setItemId("");
        }}
        options={itemPairOptions}
        value={itemId}
        onChange={setItemId}
        // the same ID box width as the Item rows of the other reports
        // the Item lookup: the same box widths as the Item Enquiry (ID 228 px, Name 516 px); the form is widened to fit
        firstWidth={228}
        secondWidth={516}
      />

      <PeriodFilter
        from={fromDate}
        to={toDate}
        onFromChange={setFromDate}
        onToChange={setToDate}
      />

      <PostStatusFilter options={postStatusOptions} value={postStatus} onChange={setPostStatus} />

      <ReportPrintRow onPrint={handlePrint} />
    </ReportForm></div></div>
  );
};

export default RptItemSalesPage;

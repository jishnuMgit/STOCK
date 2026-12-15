import React, { useEffect, useMemo, useState } from "react";
import ReportPreview from "../../../../components/common/ReportPreview";
import { buildSalesPriceListPdf } from "../../../../components/Purchase/Report/RptSalesPriceList/RptSalesPriceListPdf";
import {
  buildHtml,
  printSalesPriceListReport,
  type PriceListReport,
} from "../../../../components/Purchase/Report/RptSalesPriceList/RptSalesPriceListRpt";
import type { PairSelectOption } from "../../../../components/common/CustomLinkedPairSelect";
import {
  BranchOnlyFilter,
  PairFilter,
  ReportForm,
  ReportPrintRow,
} from "../../../../components/common/ReportFilters";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useWindowActiveRef } from "../../../../components/Mdi/WindowContext";

type Option = { value: string; label: string };

// a branch of the list (the Branch | ID list: the name is the label, the ID the value)
type BranchOption = Option;

// the items and the item groups of the lookups
type LookupItem = { id: string; name: string; groupId?: string };

// one record as the two boxes of the pair filter: "ID | Name" in the ID box, "Name | ID" in the Name box
const toPairOptions = (list: LookupItem[]): PairSelectOption[] =>
  list.map((i) => ({ value: i.id, firstLabel: i.id, secondLabel: i.name }));
// the Name box's list, in name order (the ID box's list keeps the ID order of the server)
const byName = (options: PairSelectOption[]) => [...options].sort((a, b) => a.secondLabel.localeCompare(b.secondLabel));

const API = `${import.meta.env.VITE_API_URL}/RptSalesPriceList`;

// Sends the login cookie, and the company / user kept at sign-in as a stopgap
// (the server uses its session first and only falls back to these).
const apiFetch = (url: string, init: RequestInit = {}) => {
  const coId = localStorage.getItem("PstrCoID") ?? "";
  const userId = localStorage.getItem("PstrUserID") ?? "";
  const sep = url.includes("?") ? "&" : "?";

  return fetch(
    `${url}${sep}coId=${encodeURIComponent(coId)}&userId=${encodeURIComponent(userId)}`,
    { credentials: "include", ...init },
  );
};

type RptSalesPriceListPageProps = {
  onClose?: () => void;
};

type Request = {
  branchId: string;
  groupMode: "One" | "All";
  groupId: string;
  itemMode: "One" | "Range" | "All";
  itemId: string;
  itemFrom: string;
  itemTo: string;
};

const RptSalesPriceListPage: React.FC<RptSalesPriceListPageProps> = ({
  onClose,
}) => {
  const { notify, dialog: messageDialog } = useMessageModal();
  // Enter moves on like Tab; the box the cursor is in is outlined in green
  const handleEnterAsTab = useEnterAsTab();
  const [branchOptions, setBranchOptions] = useState<BranchOption[]>([]);
  const [branch, setBranch] = useState<BranchOption | null>(null); // lkpBranch
  const [busy, setBusy] = useState(false);

  // Item Group / Item filters
  const [itemGroups, setItemGroups] = useState<LookupItem[]>([]);
  const [items, setItems] = useState<LookupItem[]>([]);
  const [groupMode, setGroupMode] = useState<"One" | "All">("All"); // rdgItemGroup
  const [groupId, setGroupId] = useState<string | null>(null);
  const [itemMode, setItemMode] = useState<"One" | "Range" | "All">("All"); // rdgItem
  const [itemId, setItemId] = useState<string | null>(null);
  const [itemFrom, setItemFrom] = useState<string | null>(null);
  const [itemTo, setItemTo] = useState<string | null>(null);

  const groupPairOptions = useMemo(() => toPairOptions(itemGroups), [itemGroups]);
  const groupNamePairOptions = useMemo(() => byName(groupPairOptions), [groupPairOptions]);

  // the Item lookups only list the items of the selected Item Group
  const itemChoices = useMemo(
    () =>
      groupMode === "One" && groupId
        ? items.filter((i) => i.groupId === groupId)
        : items,
    [items, groupMode, groupId],
  );

  const itemPairOptions = useMemo(() => toPairOptions(itemChoices), [itemChoices]);
  const itemNamePairOptions = useMemo(() => byName(itemPairOptions), [itemPairOptions]);

  const handleGroupChange = (nextGroupId: string | null) => {
    setGroupId(nextGroupId);

    const nextItemChoices =
      groupMode === "One" && nextGroupId
        ? items.filter((item) => item.groupId === nextGroupId)
        : items;
    const hasItem = (id: string | null) =>
      id === null || nextItemChoices.some((item) => item.id === id);

    setItemId((id) => (hasItem(id) ? id : null));
    setItemFrom((id) => (hasItem(id) ? id : null));
    setItemTo((id) => (hasItem(id) ? id : null));
  };

  // print preview: shown after Print. Print there sends it to the printer,
  // Download saves the "Report File" choice (rdgReportFile)
  const [preview, setPreview] = useState<{
    report: PriceListReport;
    fileBase: string;
    request: Request;
  } | null>(null);

  // ------------------------------------------------------------
  // LOAD THE LOOKUPS (VB FillCombos); the first branch is selected
  // ------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await apiFetch(`${API}/lookups`);
        const data = await res.json();

        if (!res.ok || !data.success) {
          notify.error(data.message || "Failed to load the lookups");
          return;
        }
        if (cancelled) return;

        const options: BranchOption[] = (
          data.branches as { brId: string; brName: string }[]
        ).map((b) => ({
          value: b.brId,
          label: b.brName,
        }));

        setBranchOptions(options);
        setBranch(options[0] ?? null);

        setItemGroups(
          (data.itemGroups as { groupId: string; groupName: string }[]).map(
            (g) => ({ id: g.groupId, name: g.groupName }),
          ),
        );
        setItems(
          (
            data.items as {
              itemId: string;
              itemName: string;
              itemGroupId: string;
            }[]
          ).map((i) => ({
            id: i.itemId,
            name: i.itemName,
            groupId: i.itemGroupId,
          })),
        );
      } catch {
        if (!cancelled) notify.error("Failed to load the lookups");
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // the cursor starts in the Branch box on loading (green outline)
  useEffect(() => {
    document.getElementById("lkpBranch")?.focus();
  }, []);

  // gets the .xlsx made by the server (null after an error message)
  const fetchExcel = async (request: Request): Promise<Blob | null> => {
    const res = await apiFetch(`${API}/excel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    // an error comes back as JSON, the file as a blob
    if (!res.ok) {
      let message = "Could not create the Excel file";
      try {
        const data = await res.json();
        message = data.message || message;
      } catch {
        /* keep the default message */
      }
      notify.error(message);
      return null;
    }

    return res.blob();
  };

  // VB ValidateMe: returns the request, or null after showing the message
  const buildRequest = (): Request | null => {
    const warn = (message: string, focusId: string) => {
      notify.warning(message);
      document.getElementById(focusId)?.focus();
      return null;
    };

    if (!branch) return warn("Please select 'Branch'", "lkpBranch");

    if (groupMode === "One" && !groupId) {
      return warn("Please select 'Item Group'", "lkpItemGroupID");
    }

    if (itemMode === "One" && !itemId) {
      return warn("Please select 'Item'", "lkpItemID");
    }
    if (itemMode === "Range") {
      if (!itemFrom) return warn("Please select 'From Item'", "lkpFromItem");
      if (!itemTo) return warn("Please select 'To Item'", "lkpToItem");
      if (itemFrom > itemTo) {
        return warn(
          "'To Item' should be greater than 'From Item'",
          "lkpToItem",
        );
      }
    }

    return {
      branchId: branch.value,
      groupMode,
      groupId: groupMode === "One" ? (groupId ?? "") : "",
      itemMode,
      itemId: itemMode === "One" ? (itemId ?? "") : "",
      itemFrom: itemMode === "Range" ? (itemFrom ?? "") : "",
      itemTo: itemMode === "Range" ? (itemTo ?? "") : "",
    };
  };

  // ------------------------------------------------------------
  // PRINT (VB cmdPrint_Click): validates, gets the report and shows the
  // Print Preview (Print = printer, Download = Excel / PDF file).
  // ------------------------------------------------------------
  const handlePrint = async () => {
    if (busy || preview) return;

    const request = buildRequest();
    if (!request) return;

    setBusy(true);
    try {
      const res = await apiFetch(`${API}/print`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        notify.error(data.message || "Could not prepare the report");
        return;
      }

      setPreview({
        report: data.report,
        fileBase: data.fileBase,
        request,
      });
    } catch {
      notify.error("Could not prepare the report");
    } finally {
      setBusy(false);
    }
  };

  const handleClose = () => {
    setBranch(branchOptions[0] ?? null);
    setGroupMode("All");
    setGroupId(null);
    setItemMode("All");
    setItemId(null);
    setItemFrom(null);
    setItemTo(null);
    setPreview(null);
    onClose?.();
  };

  // Alt+P prints, Alt+C closes (Ctrl+P / Ctrl+L of the old form clash with the
  // browser); Esc closes the preview. Re-attached every render so it always
  // sees the latest state.
  const windowActive = useWindowActiveRef();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      if (preview) {
        if (event.key === "Escape") setPreview(null);
        return;
      }
      if (!event.altKey || event.ctrlKey || event.metaKey) return;

      if (event.code === "KeyP") {
        event.preventDefault();
        handlePrint();
      } else if (event.code === "KeyC") {
        event.preventDefault();
        handleClose();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
      <div className="w-full h-full bg-white flex justify-center items-start">
<div className="w-240">
    <ReportForm wide
      title="Sales Price List"
      onKeyDown={handleEnterAsTab}
      cellFocus
      overlay={
        // the Print Preview (after Print)
        preview && (
          <ReportPreview
            showClose={false}
            html={buildHtml(preview.report)}
            fileBase={preview.fileBase}
            onPrint={() => printSalesPriceListReport(preview.report)}
            buildPdf={() => buildSalesPriceListPdf(preview.report)}
            fetchExcel={() => fetchExcel(preview.request)}
            onClose={() => setPreview(null)}
          />
        )
      }
    >
      {messageDialog}
      <BranchOnlyFilter options={branchOptions} value={branch} onChange={setBranch} />

      <PairFilter
        name="Item Group"
        mode={groupMode === "One" ? "One Item Group" : "All Item Groups"}
        onModeChange={(mode) => {
          const next = mode === "One Item Group" ? "One" : "All";
          setGroupMode(next);
          if (next === "All") setGroupId(null);
        }}
        options={groupPairOptions}
        nameOptions={groupNamePairOptions}
        value={groupId ?? ""}
        onChange={(id) => handleGroupChange(id || null)}
        // the same ID box width as the Item row below it, so the two Name boxes start at the same place
        firstWidth={142}
        ids={{ radio: "rdgItemGroup", first: "lkpItemGroupID", second: "lkpItemGroupName" }}
      />

      <PairFilter
        name="Item"
        mode={{ One: "One Item", Range: "Range Item", All: "All Items" }[itemMode]}
        onModeChange={(mode) => {
          const next = ({ "One Item": "One", "Range Item": "Range", "All Items": "All" } as const)[
            mode as "One Item" | "Range Item" | "All Items"
          ];
          setItemMode(next);
          if (next === "All") {
            setItemId(null);
            setItemFrom(null);
            setItemTo(null);
          }
        }}
        options={itemPairOptions}
        nameOptions={itemNamePairOptions}
        value={itemId ?? ""}
        onChange={(id) => setItemId(id || null)}
        // an Item ID can be long (ACCSS-1.5MM-CABLE)
        // the Item lookup: the same box widths as the Item Enquiry (ID 228 px, Name 516 px); the form is widened to fit
        firstWidth={228}
        secondWidth={516}
        ids={{ radio: "rdgItem", first: "lkpItemID", second: "lkpItemName" }}
        range={{
          from: itemFrom ?? "",
          to: itemTo ?? "",
          onFromChange: (id) => setItemFrom(id || null),
          onToChange: (id) => setItemTo(id || null),
        }}
      />

      <ReportPrintRow onPrint={handlePrint} />
    </ReportForm></div></div>
  );
};

export default RptSalesPriceListPage;

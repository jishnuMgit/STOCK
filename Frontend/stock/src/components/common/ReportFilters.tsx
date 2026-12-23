import React from "react";
import type { SelectInstance } from "react-select";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import dayjs from "dayjs";
import { getLoginYearDateLimits } from "../../utils/loginYearDate";

import { useAdvanceAfterSelect } from "../../hooks/useAdvanceAfterSelect";
import CommonTableSelect, { type TableSelectOption } from "./CommonTableSelect";
import CustomLinkedPairSelect, { type PairSelectOption } from "./CustomLinkedPairSelect";
import { CustomRadio, RadioPanel, ReportCellFocusContext, useReportCellFocus } from "./ReportFormParts";
import Header from "./Header";


export const FILTER_GAP = 5;

// The green outline of the grid cells (hooks/useGridCellFocus), but drawn just outside the box: the boxes here (dropdowns, date boxes)
// have their own white background and border on top of the inside of their wrapper, which would hide an inside outline.
const REPORT_CELL_FOCUS_CLASS = "focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-[#9fdfbc]";

export const ReportForm: React.FC<{
  title: string;
  onKeyDown?: React.KeyboardEventHandler;
  overlay?: React.ReactNode;
  labelWidth?: number;
  // the box the cursor is in gets the green outline of the grid cells (filter boxes, date boxes, radio panels)
  cellFocus?: boolean;
  // a wider form (max 960 px instead of 880 px): the forms with the wide Item lookup (ID 228 px + Name 516 px)
  wide?: boolean;
  children: React.ReactNode;
}> = ({ title, onKeyDown, overlay, labelWidth, cellFocus = false, wide = false, children }) => (
  <div onKeyDown={onKeyDown} className="min-h-full w-full bg-white px-1 pb-1 pt-6 sm:px-2 sm:pb-2">
    <main className={`mx-auto w-full ${wide ? "max-w-240" : "max-w-220"} overflow-hidden rounded-[3px] border border-[#91a7bb] bg-white shadow-sm`}>
      <Header Name={title} />

      <section className="relative px-3.5 pb-3.5 pt-3.5">
        <div
          className="flex flex-col items-start gap-3.5"
          style={
            labelWidth
              ? ({ "--filter-label": `${labelWidth}px`, "--filter-panel": `${labelWidth}px` } as React.CSSProperties)
              : undefined
          }
        >
          <ReportCellFocusContext.Provider value={cellFocus ? REPORT_CELL_FOCUS_CLASS : ""}>{children}</ReportCellFocusContext.Provider>
        </div>
      </section>
    </main>

    {overlay}
  </div>
);

// ---------- a row: the radio panel on the left (150 px column, 16 px gap), its box(es) on the right ----------

export const FilterRow: React.FC<{
  panel: React.ReactNode;
  children?: React.ReactNode;
  // extra classes of the row, e.g. "w-full" to let the row (and what is pushed to its right end) use the whole width
  className?: string;
}> = ({ panel, children, className = "" }) => (
  <div className={`grid grid-cols-[var(--filter-label,150px)_minmax(0,1fr)] items-start gap-x-4 ${className}`}>
    {panel}
    <div className="min-w-0">{children}</div>
  </div>
);

// ---------- Branch: One Branch / All Branch and the Branch | ID box ----------

type BranchOption = { value: string; label: string };

// the ID column is 70 px: with the 320 px list (250 px box + 70 px) the ID column starts exactly where the box ends, the divider on its edge
const BRANCH_COLUMNS = [
  { key: "label", label: "Branch", width: "1fr" },
  { key: "value", label: "ID", width: "70px", align: "right" as const },
];

const filterLabelOrValue = (
  option: { label: string; value: string },
  input: string,
) => {
  const text = input.trim().toLowerCase();
  return !text || option.label.toLowerCase().includes(text) || option.value.toLowerCase().includes(text);
};

export const BranchFilter: React.FC<{
  width ?:string
  mode: string; // "One Branch" | "All Branch" (rdgBranch)
  onModeChange: (mode: string) => void;
  options: BranchOption[];
  value: BranchOption | null; // lkpBranch
  onChange: (option: BranchOption | null) => void;
  // a third choice, "Selected Branch" (the branches ticked in a list), for the reports that have it
  withSelected?: boolean;
  // Selected Branch: the branches ticked (their ids) and what a tick does
  selectedIds?: string[];
  onTick?: (branchId: string, checked: boolean) => void;
  // "All Branch" cannot be chosen (a company with one branch)
  allDisabled?: boolean;
  // something at the right end of the row, always shown (Customer Sales: "Order By Amount")
  aside?: React.ReactNode;
  // the words in the empty Branch box: "Select Branch" unless the page gives others ("" = none)
  placeholder?: string;
  selectRef?: React.Ref<SelectInstance<TableSelectOption, false>>;
}> = ({width, mode, onModeChange, options, value, onChange, withSelected = false, selectedIds = [], onTick, allDisabled = false, aside, placeholder = "Select Branch", selectRef }) => {
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();
  const cellFocus = useReportCellFocus();

  const content = (
    <>
      {mode === "One Branch" && (
        <div className={`w-62.5 max-w-full mt-1.5 ${width && 'ml-3'}  ${cellFocus}`} onKeyDown={(event) => advanceOnEnter(event)}>
          <CommonTableSelect
            selectRef={selectRef}
            inputId="lkpBranch"
            options={options}
            value={value}
            onChange={(option) => {
              onChange(option);
              if (option) advanceAfterPick("lkpBranch");
            }}
            columns={BRANCH_COLUMNS}
            width="250px"
            menuWidth="320px"
            placeholder={placeholder}
            filterOption={filterLabelOrValue}
            menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
            noOptionsMessage={() => "No Branch Found"}
          />
        </div>
      )}
      {withSelected && mode === "Selected Branch" && (
        <div
          id="chkBranchList"
          // 5 branches show; more of them scroll inside the list, so the page below does not move
className={`customer-table-scroll flex max-h-34  "w-62.5" max-w-full flex-col gap-1 overflow-y-auto rounded-sm border border-gray-300 bg-white p-2`}        >
          {options.map((option) => (
            <label key={option.value} className="flex items-center gap-2 text-[14px] text-[#172b43]">
              <input
                id={`chkBranch_${option.value}`}
                name="chkBranch"
                type="checkbox"
                checked={selectedIds.includes(option.value)}
                onChange={(event) => onTick?.(option.value, event.target.checked)}
                className="h-4 w-4 accent-[#4ade80]"
              />
              {option.label}
            </label>
          ))}
        </div>
      )}
    </>
  );

  return (
    <FilterRow
      panel={
        <RadioPanel id="rdgBranch" className={`${withSelected ? "h-24.5" : "h-18.5"} gap-1 ${width ? "w-[var(--filter-panel,10.5rem)]" : "w-[var(--filter-panel,9.5rem)]"}`}>
          <CustomRadio
            name="rdgBranch"
            value="One Branch"
            label="One Branch"
            checked={mode === "One Branch"}
            onChange={() => {
              onModeChange("One Branch");
              // One Branch: the cursor goes to the Branch box (after it has been drawn)
              window.setTimeout(() => document.getElementById("lkpBranch")?.focus(), 0);
            }}
          />
          {withSelected && (
            <CustomRadio
              name="rdgBranch"
              value="Selected Branch"
              label="Selected Branch"
              checked={mode === "Selected Branch"}
              onChange={() => onModeChange("Selected Branch")}
            />
          )}
          <CustomRadio
            name="rdgBranch"
            value="All Branches"
            label="All Branches"
            checked={mode === "All Branches"}
            disabled={allDisabled}
            onChange={() => onModeChange("All Branches")}
          />
        </RadioPanel>
      }
    >
      {aside ? (
        <div className="flex min-w-0 items-center justify-between gap-4">
          <div className="min-w-0">{content}</div>
          {aside}
        </div>
      ) : (
        content
      )}
    </FilterRow>
  );
};

// ---------- Branch only: a report that is always for one branch ("Branch :" and the box, no One / All radios) ----------

export const BranchOnlyFilter: React.FC<{
  options: BranchOption[];
  value: BranchOption | null; // lkpBranch
  onChange: (option: BranchOption | null) => void;
  selectRef?: React.Ref<SelectInstance<TableSelectOption, false>>;
}> = ({ options, value, onChange, selectRef }) => {
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();
  const cellFocus = useReportCellFocus();

  return (
    <div className="grid grid-cols-[var(--filter-label,150px)_minmax(0,1fr)] items-center gap-x-4">
      <FilterLabel>Branch :</FilterLabel>

      <div className={`w-62.5 max-w-full ${cellFocus}`} onKeyDown={(event) => advanceOnEnter(event)}>
        <CommonTableSelect
          selectRef={selectRef}
          inputId="lkpBranch"
          options={options}
          value={value}
          onChange={(option) => {
            onChange(option);
            if (option) advanceAfterPick("lkpBranch");
          }}
          columns={BRANCH_COLUMNS}
          width="250px"
          menuWidth="320px"
          placeholder="Select Branch"
          filterOption={filterLabelOrValue}
          menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
          noOptionsMessage={() => "No Branch Found"}
        />
      </div>
    </div>
  );
};

// ---------- one box: Document, Staff type ... (a list of names only) ----------
// name = "Document" gives the radio "One Document / All Document" (rdgDocument), the box lkpDocument, the list header
// "Document" and no placeholder (blank until a document is picked). The box is 250 px, like the Branch box.

export const SingleFilter: React.FC<{
  name: string;
  mode: string; // "One <name>" | "All <name>"
  onModeChange: (mode: string) => void;
  options: BranchOption[];
  value: BranchOption | null;
  onChange: (option: BranchOption | null) => void;
  // the box is always needed (Finance Document List: "Document :"): a label instead of the One / All radios
  required?: boolean;
}> = ({ name, mode, onModeChange, options, value, onChange, required = false }) => {
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();
  const cellFocus = useReportCellFocus();

  const key = name.replace(/\s+/g, "");
  const one = `One ${name}`;
  const all = `All ${name}s`;
  const inputId = `lkp${key}`;

  return (
    <FilterRow
      panel={
        required ? (
          <FilterLabel>{name} :</FilterLabel>
        ) : (
          <RadioPanel id={`rdg${key}`} className="h-18.5 gap-1 w-[var(--filter-panel,9.5rem)]">
            <CustomRadio
              name={`rdg${key}`}
              value={one}
              label={one}
              checked={mode === one}
              onChange={() => onModeChange(one)}
            />
            <CustomRadio
              name={`rdg${key}`}
              value={all}
              label={all}
              checked={mode === all}
              onChange={() => onModeChange(all)}
            />
          </RadioPanel>
        )
      }
    >
      {(required || mode === one) && (
        <div
  className={`w-62.5 max-w-full ${cellFocus}`}
  onKeyDown={(event) => advanceOnEnter(event)}
>
          <CommonTableSelect
            inputId={inputId}
            options={options}
            value={value}
            onChange={(option) => {
              onChange(option);
              if (option) advanceAfterPick(inputId);
            }}
            columns={[{ key: "label", label: name }]}
            width="250px"
            menuWidth="250px"
            menuMaxHeight="260px"
            placeholder=""
            menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
            noOptionsMessage={() => `No ${name} Found`}
          />
        </div>
      )}
    </FilterRow>
  );
};

// ---------- an ID and a Name: Supplier, Item, Cost Center, Customer ... ----------
// name = "Supplier" gives the radio "One Supplier / All Supplier" (rdgSupplier), the boxes lkpSupplierID / lkpSupplierName
// and the list headers "Supplier ID" / "Supplier Name". One record, two boxes: picking from either fills both, and both
// search by ID or by name. The value is the ID ("" = nothing chosen).

export const PairFilter: React.FC<{
  name: string;
  mode: string; // "One <name>" | "All <name>"
  onModeChange: (mode: string) => void;
  options: PairSelectOption[]; // { value: id, firstLabel: id, secondLabel: name }
  // the same records in the order of the Name box's list (General Ledger: by name); without it, the order of `options`
  nameOptions?: PairSelectOption[];
  value: string;
  onChange: (id: string) => void;
  // the ID box is 120 px; a page whose IDs are long (the Item ID) gives more
  firstWidth?: number;
  // a third choice, "Range <name>": two ID boxes, From and To (lkpFrom<name> / lkpTo<name>); the page gives their values
  range?: {
    from: string;
    to: string;
    onFromChange: (id: string) => void;
    onToChange: (id: string) => void;
    // the wording of the third choice: "Range Item" by default, "Item Range" on a page that has always said that
    label?: string;
  };
  // the row is switched off (its radios greyed, no boxes): the page chose something else (By Item Group / By Item)
  disabled?: boolean;
  // the ids of the radio and of the two boxes, when a page's server or checks already use other ones
  ids?: { radio?: string; first?: string; second?: string };
  // the Name box is 450 px; a row that has something at its right end (aside) gives less
  secondWidth?: number;
  // something at the right end of the row (the end of the form), always shown (Item List: "Sales Below Cost")
  aside?: React.ReactNode;
  // the record is always needed (Item History: "Item :"): a label instead of the One / All radios, the boxes always shown
  required?: boolean;
  // the word of the list headings ("<heading> ID" / "<heading> Name"), when it is not the word of the radios
  headingName?: string;
  // One <name>: this box instead of the ID and Name boxes (Customer Sales: the Customer Name text box when Cash is ticked)
  oneContent?: React.ReactNode;
  firstSelectRef?: React.Ref<SelectInstance<PairSelectOption, false>>;
}> = ({ name, mode, onModeChange, options, value, onChange, firstWidth = 120, range, disabled = false, ids, secondWidth = 450, aside, required = false, headingName = name, oneContent, nameOptions, firstSelectRef, }) => {
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();
  const cellFocus = useReportCellFocus();

  // every Customer lookup: the ID box keeps the ID order, the Name box's list is alphabetical (A-Z) by customer name
  if (name === "Customer" || name === "Cash Customer") {
    nameOptions = [...(nameOptions ?? options)].sort((a, b) =>
      a.secondLabel.localeCompare(b.secondLabel, undefined, { sensitivity: "base" }),
    );
  }

  const one = `One ${name}`;
  const all = `All ${name}s`;
  const rangeMode = range?.label ?? `Range ${name}`;

  // the options of the range boxes: the ID (what the box shows) and the name beside it in the list
  const rangeOptions = options.map((o) => ({ value: o.value, label: o.firstLabel, name: o.secondLabel }));
  const rangeColumns = [
    { key: "label", label: `${headingName}  ID`, width: `${Math.max(firstWidth, 140)}px` },
    { key: "name", label: `${headingName} Name` },
  ];
  // react-select hands the filter { label, value, data }: the search finds the ID or the name
  const rangeFilter = (option: { label: string; data: { name?: string } }, input: string) => {
    const text = input.trim().toLowerCase();
    return !text || option.label.toLowerCase().includes(text) || String(option.data.name ?? "").toLowerCase().includes(text);
  };
  const key = name.replace(/\s+/g, ""); // "Item Group" -> "ItemGroup": the ids have no spaces
  const radioId = ids?.radio ?? `rdg${key}`;
  const firstId = ids?.first ?? `lkp${key}ID`;
  const secondId = ids?.second ?? `lkp${key}Name`;
  const fromId = `lkpFrom${key}`;
  const toId = `lkpTo${key}`;

  // the boxes the radio chooses
  const content = (
    <>
      {!disabled && (required || mode === one) && oneContent}
      {!disabled && (required || mode === one) && !oneContent && (
        <div
          className="w-fit max-w-full"
          // Enter on a closed box moves on; from the ID box it skips the Name box
          onKeyDown={(event) =>
            advanceOnEnter(event, (event.target as HTMLElement).id === firstId ? [secondId] : undefined)
          }
        >
         <div className={`${required ? "" : range ? "mt-1.5" : "mt-1.5" } `}>

           <CustomLinkedPairSelect
            firstSelectRef={firstSelectRef}
            firstInputId={firstId}
            secondInputId={secondId}
            options={options}
            secondOptions={nameOptions}
            firstValue={value || null}
            secondValue={value || null}
            firstHeader={headingName === "Cost Center" ? "ID" : `${headingName} ID`}
            secondHeader={headingName === "Cost Center" ? "Cost Center" : `${headingName} Name`}
            firstWidth={firstWidth}
            secondWidth={secondWidth}
            gap={FILTER_GAP}
            boxClassName={cellFocus}
            optionRowHeight={28}
            maxVisibleRows={15}
            nameDividerAtBoxEnd // the Name list's ID column starts exactly where the Name box ends (no gap)
            menuZIndex={999999}
            menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
            headerFontSize="12px"
            onChange={(option) => {
              onChange(option?.value ?? "");
              // after a pick the cursor goes on (from the Name box, so from either box it skips the other)
              if (option) advanceAfterPick(secondId);
            }}
          />
         </div>
        </div>
      )}
      {!disabled && range && mode === rangeMode && (
        <div
          className="flex flex-wrap items-center mt-8"
          style={{ gap: FILTER_GAP }}
          onKeyDown={(event) => advanceOnEnter(event)}
        >
          {(
            [
              { id: fromId, label: "From", value: range.from, set: range.onFromChange },
              { id: toId, label: "To", value: range.to, set: range.onToChange },
            ] as const
          ).map((box) => (
            <CommonTableSelect
              key={box.id}
              inputId={box.id}
              options={rangeOptions}
              value={rangeOptions.find((o) => o.value === box.value) ?? null}
              onChange={(option) => {
                box.set(option?.value ?? "");
                if (option) advanceAfterPick(box.id);
              }}
              columns={rangeColumns}
              width={`${firstWidth}px`}
              menuWidth="650px"
              menuMaxHeight="515px"
              placeholder={box.label}
              filterOption={rangeFilter as never}
              menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
              noOptionsMessage={() => `No ${name} Found`}
            />
          ))}
        </div>
      )}
    </>
  );

  return (
    <FilterRow
      // a row with something at its right end (aside) uses the whole width, so that it really is at the right end
      className={aside ? "w-full" : ""}
      panel={
        required ? (
          <FilterLabel>{name} :</FilterLabel>
        ) : (
          <RadioPanel id={radioId} className={`${range ? "h-24.5" : "h-18.5"} gap-1 w-[var(--filter-panel,9.5rem)]`}>
            <CustomRadio
              name={radioId}
              value={one}
              label={one}
              checked={mode === one}
              disabled={disabled}
              onChange={() => onModeChange(one)}
            />
            {range && (
              <CustomRadio
                name={radioId}
                value={rangeMode}
                label={rangeMode}
                checked={mode === rangeMode}
                disabled={disabled}
                onChange={() => onModeChange(rangeMode)}
              />
            )}
            <CustomRadio
              name={radioId}
              value={all}
              label={all}
              checked={mode === all}
              disabled={disabled}
              onChange={() => onModeChange(all)}
            />
          </RadioPanel>
        )
      }
    >
      {aside ? (
        <div className="flex min-w-0 items-center justify-between gap-4">
          <div className="min-w-0">{content}</div>
          {aside}
        </div>
      ) : (
        content
      )}
    </FilterRow>
  );
};

// ---------- the date box: the Asset Item List's, 154 px in its cell ----------

const DATE_FORMAT = "DD-MM-YYYY";

export const ReportDatePicker: React.FC<{
  id: string;
  label: string;
  value: string; // DD-MM-YYYY (MM-YYYY with monthOnly), "" = empty
  onChange: (value: string) => void;
  // a month and a year only (Income Summary: "Up to Month")
  monthOnly?: boolean;
}> = ({ id, label, value, onChange, monthOnly = false }) => {
  const cellFocus = useReportCellFocus();
  const { minDate, maxDate } = getLoginYearDateLimits();

  return (
  <div className={`rounded-[4px] ${cellFocus}`}>
  <LocalizationProvider dateAdapter={AdapterDayjs}>
    <DatePicker
      value={value ? dayjs(value, monthOnly ? "MM-YYYY" : DATE_FORMAT) : null}
      {...(!monthOnly ? { minDate: dayjs(minDate), maxDate: dayjs(maxDate) } : {})}
      onChange={(newValue) =>
        onChange(newValue?.isValid() ? newValue.format(monthOnly ? "MM-YYYY" : DATE_FORMAT) : "")
      }
      format={monthOnly ? "MM-YYYY" : DATE_FORMAT}
      views={monthOnly ? ["year", "month"] : ["year", "month", "day"]}
      slotProps={{
        textField: { id, slotProps: { htmlInput: { "aria-label": label } } },
        openPickerButton: { sx: { padding: "2px", margin: 0 } },
        inputAdornment: { sx: { margin: 0, padding: 0 } },
      }}
      sx={{
        width: "100%",
        minWidth: 0,
        "& .MuiPickersTextField-root": { width: "100%" },
        "& .MuiPickersInputBase-root": {
          width: "100%",
          height: "28px",
          minHeight: "28px",
          boxSizing: "border-box",
          borderRadius: "4px",
          backgroundColor: "#ffffff",
          fontSize: "14px",
          padding: 0,
          overflow: "hidden",
        },
        "& .MuiPickersInputBase-sectionsContainer": {
          paddingLeft: "8px !important",
          paddingRight: "0px !important",
          // marginBottom: "-5px !important",
          marginLeft: "0px !important",
          boxSizing: "border-box",
          overflow: "hidden",
        },
        "& .MuiPickersInputBase-sectionContent": { fontSize: "14px", color: "#344054" },
        "& .MuiPickersInputBase-input": {
          minWidth: 0,
          width: "100%",
          fontSize: "14px",
          padding: 0,
          height: "28px",
          boxSizing: "border-box",
        },
        "& .MuiInputAdornment-root": { margin: 0, padding: 0 },
        "& .MuiIconButton-root": { width: "22px", height: "22px", padding: "2px", margin: 0 },
        "& .MuiSvgIcon-root": { fontSize: "15px" },
        // blank look (no "DD-MM-YYYY" hint) while empty and not focused
        ...(!value && {
          "&:not(:focus-within) .MuiPickersInputBase-sectionsContainer *": { color: "transparent" },
        }),
        "& .MuiPickersOutlinedInput-notchedOutline": { borderColor: "#B7C7D7 !important" },
        "& .MuiPickersInputBase-root:hover .MuiPickersOutlinedInput-notchedOutline": {
          borderColor: "#B7C7D7 !important",
        },
        "& .MuiPickersInputBase-root.Mui-focused .MuiPickersOutlinedInput-notchedOutline": {
          borderColor: "#B7C7D7 !important",
          borderWidth: "1px",
        },
        "& .MuiPickersInputBase-root.Mui-error .MuiPickersOutlinedInput-notchedOutline": {
          borderColor: "#B7C7D7 !important",
        },
      }}
    />
  </LocalizationProvider>
  </div>
  );
};

// ---------- the label box on the left of a row that has no radio ("Period :", "Post Status :") ----------

export const FilterLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex h-7.5 w-[var(--filter-panel,9.5rem)] items-center rounded-sm border border-gray-300 bg-[#fafbfc] px-1.75 text-[14px] text-[#172b43]">
    {children}
  </div>
);

// ---------- a label and a small box: "Post Status :", "Ageing Mode :", "Print 0 Balance :" ... ----------
// The box is 140 px, a CommonTableSelect of one column; a page can put more in the row (a tick box).

export const LabelSelectFilter: React.FC<{
  label: string; // "Post Status" (shown as "Post Status :")
  id: string; // lkpPostStatus
  options: BranchOption[];
  value: BranchOption | null;
  onChange: (option: BranchOption | null) => void;
  noOptionsMessage?: string;
  // the box is switched off (Ageing Mode while there is no ageing)
  disabled?: boolean;
  // a list of more than one column (General Ledger Cost Center: "ID | Cost Center"): the columns (their keys are fields of
  // the options), the list width and the search; the box is wider too (boxWidth, 140 px by default)
  columns?: { key: string; label: string; width?: string; align?: "left" | "right" | "center" }[];
  menuWidth?: string;
  boxWidth?: number;
  filterOption?: (option: never, input: string) => boolean;
  // extra classes of the row, e.g. "w-full" so that a child with "ml-auto" goes to the right end of the row
  className?: string;
  children?: React.ReactNode;
}> = ({ label, id, options, value, onChange, noOptionsMessage, disabled = false, columns, menuWidth, boxWidth = 140, filterOption, className = "", children }) => {
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();
  const cellFocus = useReportCellFocus();

  return (
    <div className={`grid grid-cols-[var(--filter-label,150px)_minmax(0,1fr)] items-center gap-x-4 ${className}`}>
      <FilterLabel>{label} :</FilterLabel>

      <div
        className="flex min-w-0 flex-wrap items-center"
        style={{ gap: FILTER_GAP }}
        onKeyDown={(event) => advanceOnEnter(event)}
      >
        {/* as wide as the box itself (boxWidth + 10), so the green outline goes round the whole box */}
        <div style={{ width: boxWidth + 10 }} className={`rounded-[4px] ${cellFocus}`}>
          <CommonTableSelect
            inputId={id}
            options={options}
            value={value}
            onChange={(option) => {
              onChange(option);
              if (option) advanceAfterPick(id);
            }}
            columns={columns ?? [{ key: "label", label }]}
            showHeader={!!columns}
            isDisabled={disabled}
            width={`${boxWidth +10}px`}
            menuWidth={menuWidth ?? `${boxWidth +10}px`}
            filterOption={filterOption as never}
            menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
            noOptionsMessage={noOptionsMessage ? () => noOptionsMessage : undefined}
          />
        </div>
        {children}
      </div>
    </div>
  );
};

// Post Status (lkpPostStatus): All / Posted / Non Posted
export const PostStatusFilter: React.FC<{
  options: BranchOption[];
  value: BranchOption | null;
  onChange: (option: BranchOption | null) => void;
  disabled?: boolean;
  // extra classes of the row, e.g. "w-full" so that a child with "ml-auto" goes to the right end of the row
  className?: string;
  children?: React.ReactNode;
}> = ({ options, value, onChange, disabled = false, className, children }) => (
  <LabelSelectFilter label="Post Status" id="lkpPostStatus" options={options} value={value} onChange={onChange} disabled={disabled} className={className}>
    {children}
  </LabelSelectFilter>
);

// ---------- one date: the label and the date box ("As On Date :") ----------

export const DateFilter: React.FC<{
  label: string; // "As On Date"
  id: string; // dtpAsOnDate
  value: string;
  onChange: (value: string) => void;
}> = ({ label, id, value, onChange }) => (
  <div className="grid grid-cols-[var(--filter-label,150px)_minmax(0,1fr)] items-center gap-x-4">
    <FilterLabel>{label} :</FilterLabel>

    <div className="w-38.5">
      <ReportDatePicker id={id} label={label} value={value} onChange={onChange} />
    </div>
  </div>
);

// ---------- Period: the label and the two dates (dtpFromDate / dtpToDate) ----------

export const PeriodFilter: React.FC<{
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
}> = ({ from, to, onFromChange, onToChange }) => (
  <div className="grid grid-cols-[var(--filter-label,150px)_minmax(0,1fr)] items-center gap-x-4">
    <FilterLabel>Period :</FilterLabel>

    <div className="flex min-w-0 flex-nowrap items-center" style={{ gap: FILTER_GAP }}>
      <div
        className="w-38.5"
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            // to the To date - unless Enter-as-Tab has already put the cursor there. Focusing
            // #dtpToDate itself would land on the picker's hidden input, from where the next
            // Enter cannot leave the box, so the day part of the To date gets the cursor
            window.setTimeout(() => {
              const toInput = document.getElementById("dtpToDate");
              const toBox = toInput?.parentElement;
              if (toBox?.contains(document.activeElement)) return;
              (toBox?.querySelector<HTMLElement>('[role="spinbutton"]') ?? toInput)?.focus();
            }, 0);
          }
        }}
      >
        <ReportDatePicker id="dtpFromDate" label="From Date" value={from} onChange={onFromChange} />
      </div>
      <div className="w-38.5">
        <ReportDatePicker id="dtpToDate" label="To Date" value={to} onChange={onToChange} />
      </div>
    </div>
  </div>
);

// A date box that is clicked from outside starts at its DAY part - also when the click was on the month or the year (Tab and Enter
// already start at the day). Spread it on an element around the date boxes. Clicks inside a box that already has the cursor are left alone.
const DATE_BOX = ".MuiPickersInputBase-root";

export const dayFirstProps = {
  // before the click: is the cursor coming into this box from outside?
  onMouseDownCapture: (event: React.MouseEvent<HTMLElement>) => {
    const box = (event.target as HTMLElement).closest<HTMLElement>(DATE_BOX);
    if (box) box.dataset.fromOutside = box.contains(document.activeElement) ? "" : "1";
  },
  // after the date box has put the cursor where it was clicked (its own click handler runs first)
  onClick: (event: React.MouseEvent<HTMLElement>) => {
    const box = (event.target as HTMLElement).closest<HTMLElement>(DATE_BOX);
    if (!box || box.dataset.fromOutside !== "1") return;

    box.dataset.fromOutside = "";
    box.querySelector<HTMLElement>('[role="spinbutton"]')?.focus();
  },
};

export const PeriodFilterDateOnly: React.FC<{
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
}> = ({ from, to, onFromChange, onToChange }) => (
  <div className="grid grid-cols-[var(--filter-label,150px)_minmax(0,1fr)] items-center gap-x-4">
   

    <div className="flex min-w-0 flex-nowrap items-center" style={{ gap: FILTER_GAP }}>
      <div
        className="w-38.5"
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            // to the To date - unless Enter-as-Tab has already put the cursor there. Focusing
            // #dtpToDate itself would land on the picker's hidden input, from where the next
            // Enter cannot leave the box, so the day part of the To date gets the cursor
            window.setTimeout(() => {
              const toInput = document.getElementById("dtpToDate");
              const toBox = toInput?.parentElement;
              if (toBox?.contains(document.activeElement)) return;
              (toBox?.querySelector<HTMLElement>('[role="spinbutton"]') ?? toInput)?.focus();
            }, 0);
          }
        }}
      >
        <ReportDatePicker id="dtpFromDate" label="From Date" value={from} onChange={onFromChange} />
      </div>
      <div className="w-38.5">
        <ReportDatePicker id="dtpToDate" label="To Date" value={to} onChange={onToChange} />
      </div>
    </div>
  </div>
);

// ---------- the Print button row ----------

export const ReportPrintRow: React.FC<{
  onPrint: () => void;
  disabled?: boolean;
  // more buttons beside Print (Clear)
  children?: React.ReactNode;
  // extra classes of the row, e.g. "w-full" so that a child with "ml-auto" goes to the right end of the row
  className?: string;
}> = ({ onPrint, disabled = false, children, className = "" }) => (
  <div className={`w-full gap-x-4 ${className}`}>
    <div />
    <div className="flex w-full justify-center  items-center gap-1">
      <button
        id="btnPrint"
        type="button"
        onClick={onPrint}
        disabled={disabled}
        title="Alt+P"
        className="btn-style disabled:cursor-not-allowed disabled:opacity-40"
      >
        <u>P</u>rint
      </button>
      {children}
    </div>
  </div>
);
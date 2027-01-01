import { useCallback, useState } from "react";
import { apiFetch } from "../utils/session";
import type {
    AttachmentRecord,
    AttachmentSaveRow,
} from "../components/common/AttachPopup";

const MIME: Record<string, string> = {
    pdf: "application/pdf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    txt: "text/plain",
    csv: "text/csv",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/* tolerant of camelCase / lowercase / fSlNo style keys */
const pick = (row: any, ...keys: string[]) => {
    for (const key of keys) {
        if (row?.[key] !== undefined && row[key] !== null) return row[key];
    }
    return null;
};

/* the server takes at most 20 MB per request, and base64 adds a third */
const MAX_PENDING_MB = 14;

const mimeOf = (fileType: string | null) =>
    MIME[String(fileType ?? "").toLowerCase()] ?? "application/octet-stream";

/* Files picked before the document has a number. They live only in the page's memory and go to the
   server with the document's first save, so clearing or leaving the page leaves nothing behind. */
export const usePendingAttachments = () => {
    const [pending, setPending] = useState<AttachmentRecord[]>([]);

    /* the popup sends only its added / modified rows: merge them into the list */
    const keep = (rows: AttachmentSaveRow[]) => {
        const next = new Map(pending.map((a) => [a.slNo, a]));
        for (const r of rows) {
            const slNo = r.originalSlNo ?? r.slNo;
            if (!r.fileName && !r.note) {
                next.delete(slNo);
                continue;
            }
            // the server's limits, checked now so that they do not stop the document's save
            if ((r.note?.length ?? 0) > 100) throw new Error("Note cannot exceed 100 characters.");
            if ((r.fileName?.length ?? 0) > 100) throw new Error(`File name is too long (max 100): ${r.fileName}`);
            if ((r.fileType?.length ?? 0) > 5) throw new Error(`File type is too long (max 5): ${r.fileType}`);
            next.set(slNo, {
                slNo,
                note: r.note,
                fileName: r.fileName,
                fileType: r.fileType,
                mimeType: mimeOf(r.fileType),
                dox: r.dox,
            });
        }
        const list = [...next.values()];
        const chars = list.reduce((total, a) => total + (a.dox?.length ?? 0), 0);
        if (chars * 0.75 > MAX_PENDING_MB * 1024 * 1024)
            throw new Error(
                `Files attached before saving cannot exceed ${MAX_PENDING_MB} MB in total. Save the document first, then attach the rest.`,
            );
        setPending(list);
    };

    const loadFile = async (slNo: number) => {
        const a = pending.find((x) => x.slNo === slNo);
        if (!a?.dox) throw new Error("Unable to load the attachment.");
        const res = await fetch(`data:${a.mimeType};base64,${a.dox}`);
        return res.blob();
    };

    /* the rows of the document's save request */
    const rows: AttachmentSaveRow[] = pending.map((a, i) => ({
        slNo: i + 1,
        note: a.note,
        fileName: a.fileName,
        fileType: a.fileType,
        dox: a.dox,
        rowState: "added",
    }));

    const clear = useCallback(() => setPending([]), []);

    return { attachments: pending, rows, keep, loadFile, clear };
};

export const useDocAttachments = (basePath: string) => {
    const [attachments, setAttachments] = useState<AttachmentRecord[]>([]);

    const params = (branch: string, docType: string, docNo: string) =>
        new URLSearchParams({ lkpBranch: branch, lkpType: docType, txtDocNo: docNo });

    const load = useCallback(
        async (branch: string, docType: string, docNo: string) => {
            const res = await apiFetch(
                `${import.meta.env.VITE_API_URL}${basePath}/attachments?${params(branch, docType, docNo)}`,
            );
            const json = await res.json();
            if (!res.ok) throw new Error(json?.message || "Unable to load attachments.");

            const list: AttachmentRecord[] = (json.data ?? []).map((r: any) => {
                const fileName = pick(r, "fileName", "fDoxName", "fdoxname");
                const fileType = pick(r, "fileType", "fDoxType", "fdoxtype");
                return {
                    slNo: Number(pick(r, "slNo", "fSlNo", "fslno")),
                    note: pick(r, "note", "fNote", "fnote"),
                    fileName,
                    fileType,
                    mimeType: mimeOf(fileType),
                    dox: null, // fetched on demand via loadFile
                };
            });

            setAttachments(list);
            return list;
        },
        [basePath],
    );

    const loadFile = useCallback(
        (branch: string, docType: string, docNo: string) => async (slNo: number) => {
            const res = await apiFetch(
                `${import.meta.env.VITE_API_URL}${basePath}/attachments/file?${params(branch, docType, docNo)}&slNo=${slNo}`,
            );
            if (!res.ok) throw new Error("Unable to load the attachment.");
            return res.blob();
        },
        [basePath],
    );

    const save = useCallback(
        (branch: string, docType: string, docNo: string) =>
            async (rows: AttachmentSaveRow[]) => {
                const res = await apiFetch(
                    `${import.meta.env.VITE_API_URL}${basePath}/attachments/save`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            lkpBranch: branch,
                            lkpType: docType,
                            txtDocNo: docNo,
                            rows,
                        }),
                    },
                );
                const json = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(json?.message || "Unable to save documents.");
            },
        [basePath],
    );

    return { attachments, load, loadFile, save };
};
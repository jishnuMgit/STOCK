// The export folder of Document Export.
// A web page is never told where a folder is; Chrome / Edge give it a "handle" to the folder the user picked. The handle is
// kept in this browser (IndexedDB), so the folder is chosen once and used again the next time.

type Permission = { mode: "readwrite" };

export type ExportFolder = FileSystemDirectoryHandle & {
  queryPermission?: (descriptor: Permission) => Promise<PermissionState>;
  requestPermission?: (descriptor: Permission) => Promise<PermissionState>;
};

type FolderPickerWindow = Window & {
  showDirectoryPicker?: (options: { mode: "readwrite"; id: string }) => Promise<ExportFolder>;
};

const DATABASE = "stock-document-export";
const STORE = "folders";

export const canPickFolder = () => typeof (window as FolderPickerWindow).showDirectoryPicker === "function";

// the browser's folder window; null when it was cancelled
export const pickFolder = async (): Promise<ExportFolder | null> => {
  try {
    return await (window as FolderPickerWindow).showDirectoryPicker!({ mode: "readwrite", id: "documentExport" });
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError") return null;
    throw error;
  }
};

const inStore = async <T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> => {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result as T);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
};

export const rememberFolder = async (key: string, folder: ExportFolder): Promise<void> => {
  // not being able to keep it only means the folder is chosen again next time
  await inStore("readwrite", (store) => store.put(folder, key)).catch(() => undefined);
};

export const recallFolder = async (key: string): Promise<ExportFolder | null> =>
  (await inStore<ExportFolder | undefined>("readonly", (store) => store.get(key)).catch(() => undefined)) ?? null;

// Chrome may ask the user to allow it again; must be called from a click
export const allowWriting = async (folder: ExportFolder): Promise<boolean> => {
  if (!folder.queryPermission || !folder.requestPermission) return true;
  if ((await folder.queryPermission({ mode: "readwrite" })) === "granted") return true;
  return (await folder.requestPermission({ mode: "readwrite" })) === "granted";
};

// where the folder cannot be chosen (http, Firefox ...): a normal download, into the browser's Downloads
export const downloadFile = (fileName: string, blob: Blob): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

export const writeToFolder = async (folder: ExportFolder, fileName: string, blob: Blob): Promise<void> => {
  const file = await folder.getFileHandle(fileName, { create: true });
  const writable = await file.createWritable();
  await writable.write(blob);
  await writable.close();
};

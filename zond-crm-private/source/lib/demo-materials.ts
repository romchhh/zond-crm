import { type ClientMaterials, type ClientFile } from "./materials";

type StoredFile = ClientFile & { client: string; blob: Blob };
async function store<T>(
  table: "files" | "links",
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("zond-demo-materials-v1", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("links");
      req.result
        .createObjectStore("files", { keyPath: "id" })
        .createIndex("client", "client");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(table, mode),
        req = fn(tx.objectStore(table));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () =>
        reject(tx.error || Error("Не удалось сохранить материалы."));
    });
  } finally {
    db.close();
  }
}
export async function demoMaterials(client: string): Promise<ClientMaterials> {
  const [url, files] = await Promise.all([
    store("links", "readonly", (s) => s.get(client)),
    store("files", "readonly", (s) => s.index("client").getAll(client)),
  ]);
  return {
    projectUrl: url || "",
    files: (files as StoredFile[])
      .map(({ id, name, size, created }) => ({ id, name, size, created }))
      .reverse(),
  };
}
export const demoLink = (client: string, url: string) =>
  store("links", "readwrite", (s) => s.put(url, client));
export const demoUpload = (client: string, id: string, file: File) =>
  store("files", "readwrite", (s) =>
    s.put({
      client,
      id,
      name: file.name,
      size: file.size,
      created: new Date().toISOString(),
      blob: file,
    }),
  );
export async function demoDownload(id: string) {
  const f: StoredFile = await store("files", "readonly", (s) => s.get(id));
  if (!f) throw Error("Файл не найден.");
  const url = URL.createObjectURL(f.blob),
    a = document.createElement("a");
  a.href = url;
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

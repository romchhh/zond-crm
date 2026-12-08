"use client";
import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { Download, Paperclip, ExternalLink, X } from "lucide-react";
import {
  maxFileBytes,
  projectLink,
  type ClientMaterials,
} from "@/lib/materials";

export type MaterialEditor = {
  getProjectUrl: () => string;
  commit: (id: string) => Promise<void>;
};
const empty: ClientMaterials = { projectUrl: "", files: [] };
const endpoint = (client: string, file?: string, project = false, viewAs?: string) =>
  "/api/materials?" +
  new URLSearchParams({ [project ? "project" : "client"]:client, ...(file ? { file } : {}), ...(viewAs ? {viewAs} : {}) });
async function request<T = { ok: boolean }>(
  client: string,
  file?: string,
  options?: RequestInit,
  project = false, viewAs?: string,
) {
  const res = await fetch(endpoint(client, file, project, viewAs), {
    cache: "no-store",
    ...options,
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok)
    throw Error(body.error || "Не удалось сохранить или загрузить материалы.");
  return body;
}
function bytes(n: number) {
  return n < 1024
    ? n + " Б"
    : n < 1048576
      ? Math.ceil(n / 1024) + " КБ"
      : Number((n / 1048576).toFixed(1)) + " МБ";
}
export const Materials = forwardRef<
  MaterialEditor,
  {
    client?: string;
    demo: boolean;
    disabled: boolean;
    archive?: boolean;
    clientCard?: boolean;
    projectFiles?: boolean;
    viewAs?: string;
  }
>(function Materials({ client, demo, disabled, clientCard, archive, projectFiles, viewAs }, ref) {
  const [saved, setSaved] = useState(empty),
    [url, setUrl] = useState("");
  const [files, setFiles] = useState<{ id: string; file: File }[]>([]),
    [error, setError] = useState("");
  const [ready, setReady] = useState(!client),
    [version, reload] = useState(0);
  const [uploading, setUploading] = useState("");
  useEffect(() => {
    if (!client) return;
    let active = true;
    const load = demo
      ? import("@/lib/demo-materials").then((m) => m.demoMaterials(client))
      : request<ClientMaterials>(client,undefined,undefined,projectFiles,viewAs);
    setReady(false);
    load
      .then((r: ClientMaterials) => {
        if (active) {
          setSaved(r);
          setUrl(r.projectUrl);
          setReady(true);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [client, demo, version, projectFiles, viewAs]);
  useImperativeHandle(ref, () => ({
    getProjectUrl() {
      if (!ready) throw Error("Дождитесь загрузки ссылки на проект.");
      const link = projectLink(url);
      if (!link) throw Error("Укажите ссылку на проект.");
      return link;
    },
    async commit(id) {
      if (!ready) return; // Other card fields may still be updated when the materials pane is unavailable.
      const link = projectLink(url);
      if (!projectFiles && link !== saved.projectUrl) {
        if (demo)
          await (await import("@/lib/demo-materials")).demoLink(id, link);
        else if (!clientCard)
          await request(id, undefined, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: link, previous: saved.projectUrl }),
          });
        setSaved((s) => ({ ...s, projectUrl: link }));
      }
      try {
        for (const item of files) {
          setUploading(item.file.name);
          if (demo)
            await (
              await import("@/lib/demo-materials")
            ).demoUpload(id, item.id, item.file);
          else
            await request(id, item.id, {
              method: "POST",
              headers: {
                "Content-Type": "application/octet-stream",
                "X-File-Name": encodeURIComponent(item.file.name),
                "X-File-Size": String(item.file.size),
              },
              body: item.file,
            },projectFiles,viewAs);
          setFiles((f) => f.filter((x) => x.id !== item.id));
          setSaved((s) => ({
            ...s,
            files: [
              {
                id: item.id,
                name: item.file.name,
                size: item.file.size,
                created: new Date().toISOString(),
              },
              ...s.files,
            ],
          }));
        }
      } finally {
        setUploading("");
      }
    },
  }));
  return (
    <section className="card-materials">
      <h3>Материалы проекта</h3>
      {!archive && !projectFiles && !clientCard && (
        <label className="field">
          Ссылка на проект
          <input
            type="url"
            required
            maxLength={2048}
            placeholder="https://"
            value={url}
            disabled={disabled || !ready}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
      )}
      {!projectFiles && !clientCard && saved.projectUrl && (
        <a
          className="materials-link"
          href={saved.projectUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Открыть проект <ExternalLink size={14} />
        </a>
      )}
      <div className="field">{clientCard ? "Файлы клиента" : "Файлы по проекту"}</div>
      {saved.files.map((f) => (
        <div key={f.id} className="material-file">
          <Paperclip size={15} />
          <a
            href={client ? endpoint(f.client || client, f.id, projectFiles && !f.client, viewAs) : undefined}
            download={f.name}
            onClick={(e) => {
              if (demo) {
                e.preventDefault();
                void import("@/lib/demo-materials")
                  .then((m) => m.demoDownload(f.id))
                  .catch((err) => setError(err.message));
              }
            }}
          >
            {f.name}
          </a>
          <small>
            {f.client && "Из карточки клиента · "}
            {archive && f.created
              ? new Date(f.created).toLocaleDateString("ru-RU", {
                  timeZone: "Europe/Kyiv",
                }) + " · "
              : ""}
            {bytes(f.size)}
          </small>
          <Download size={14} />
        </div>
      ))}
      {files.map(({ id, file }) => (
        <div key={id} className="material-file">
          <Paperclip size={15} />
          <span>{file.name}</span>
          <small>{bytes(file.size)}</small>
          <button
            type="button"
            aria-label={"Убрать " + file.name}
            disabled={disabled}
            onClick={() => setFiles((list) => list.filter((f) => f.id !== id))}
          >
            <X size={14} />
          </button>
        </div>
      ))}
      {archive && ready && !saved.files.length && (
        <p className="note">Вложений пока нет.</p>
      )}
      {!archive && (
        <>
          <label className="material-picker">
            <Paperclip size={15} />
            Добавить файлы
            <input
              type="file"
              multiple
              disabled={disabled || !ready}
              onChange={(e) => {
                const chosen = Array.from(e.target.files || []);
                e.target.value = "";
                setFiles((list) => [
                  ...list,
                  ...chosen
                    .filter((f) => f.size <= maxFileBytes)
                    .map((file) => ({ file, id: crypto.randomUUID() })),
                ]);
                setError(
                  chosen.some((f) => f.size > maxFileBytes)
                    ? "Файл больше 50 МБ. Добавьте его через ссылку на проект."
                    : "",
                );
              }}
            />
          </label>
          <small className="material-hint">
            Любой формат · до 50 МБ на файл
          </small>
        </>
      )}
      {files.length > 0 && (
        <p className="note" role="status">
          {uploading
            ? "Загрузка: " + uploading
            : "Нажмите «Сохранить», чтобы прикрепить выбранные файлы."}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}{" "}
          {!ready && (
            <button type="button" onClick={() => reload((n) => n + 1)}>
              Повторить
            </button>
          )}
        </p>
      )}
    </section>
  );
});

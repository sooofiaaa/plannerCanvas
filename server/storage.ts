import { randomUUID } from "node:crypto";
import { chmod, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const DATA_DIR = process.env.BURROW_DATA_DIR ?? path.resolve(".data");
const WORKSPACE = path.join(DATA_DIR, "workspace.json");
const SECRETS = path.join(DATA_DIR, "secrets.json");

export interface Secrets {
  canvas?: { domain: string; token: string; userName?: string };
  anthropicKey?: string;
  /** The TimeEdit subscription link. It works without a login, so it's kept with the other secrets. */
  timeedit?: { url: string; host: string };
}

async function writeAtomic(file: string, data: string, mode: number) {
  await mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, data, { mode });
  await rename(tmp, file);
  await chmod(file, mode);
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

export const loadSecrets = async (): Promise<Secrets> => (await readJson<Secrets>(SECRETS)) ?? {};
export const saveSecrets = (s: Secrets) => writeAtomic(SECRETS, JSON.stringify(s, null, 2), 0o600);

export interface StoredWorkspace { rev: number; data: unknown }

export const loadWorkspace = () => readJson<StoredWorkspace>(WORKSPACE);

/** Saves only if the client edited the latest revision, so a stale tab can't overwrite newer work. */
let queue: Promise<unknown> = Promise.resolve();
export function saveWorkspace(rev: number, data: unknown): Promise<{ ok: boolean; rev: number }> {
  const run = queue.then(async () => {
    const current = await loadWorkspace();
    const currentRev = current?.rev ?? 0;
    if (rev !== currentRev) return { ok: false, rev: currentRev };
    const next = currentRev + 1;
    await writeAtomic(WORKSPACE, JSON.stringify({ rev: next, data }), 0o600);
    return { ok: true, rev: next };
  });
  queue = run.catch(() => undefined);
  return run;
}

/* Old exam files, kept apart from workspace.json so it stays small. */
const EXAMS = path.join(DATA_DIR, "exams");
const EXAM_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|docx|txt|md)$/;

/** Only names this server made are accepted, so a request can't reach other files. */
export const isExamFileId = (id: string) => EXAM_FILE.test(id);

export async function saveExamFile(ext: string, bytes: Uint8Array): Promise<string> {
  const id = `${randomUUID()}.${ext}`;
  if (!isExamFileId(id)) throw new Error("Unsupported file type");
  await mkdir(EXAMS, { recursive: true, mode: 0o700 });
  await writeFile(path.join(EXAMS, id), bytes, { mode: 0o600 });
  return id;
}

export async function readExamFile(id: string): Promise<Uint8Array | null> {
  if (!isExamFileId(id)) return null;
  try {
    return await readFile(path.join(EXAMS, id));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

export async function deleteExamFile(id: string): Promise<void> {
  if (isExamFileId(id)) await rm(path.join(EXAMS, id), { force: true });
}

/**
 * Deletes exam files no exam uses anymore, such as after Erase everything or a closed
 * upload. Files from the last day are left alone, so an upload still being read is safe.
 */
export async function pruneExamFiles(keep: Set<string>, now = Date.now()): Promise<number> {
  let names: string[];
  try {
    names = await readdir(EXAMS);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw err;
  }
  let pruned = 0;
  for (const name of names) {
    if (!isExamFileId(name) || keep.has(name)) continue;
    const { mtimeMs } = await stat(path.join(EXAMS, name));
    if (now - mtimeMs < 24 * 60 * 60 * 1000) continue;
    await rm(path.join(EXAMS, name), { force: true });
    pruned++;
  }
  return pruned;
}

import { NextResponse } from "next/server";
import { canOpenLapsit } from "./access";
import { currentUser } from "./current-user";
import { opsDb } from "./db";
import { dokumenScope } from "./dokumen";

/** The caller and a document they may see, or the error response to return; used by the Hermes agent's routes. */
export async function findDokumen(id: string) {
  const user = await currentUser();
  if (!user) return { ok: false as const, error: NextResponse.json({ error: "Masuk diperlukan." }, { status: 401 }) };
  if (!canOpenLapsit(user.role)) return { ok: false as const, error: NextResponse.json({ error: "Peran ini tidak dapat membuka dokumen." }, { status: 403 }) };
  const doc = await opsDb().dokumen.findFirst({ where: { id, archivedAt: null, ...dokumenScope(user) } });
  if (!doc) return { ok: false as const, error: NextResponse.json({ error: "Dokumen tidak ditemukan." }, { status: 404 }) };
  return { ok: true as const, user, doc };
}

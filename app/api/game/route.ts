import { createGame, pinRequired } from "@/lib/engine";
import { fail, ok } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const b = (await req.json().catch(() => ({}))) as { pin?: string; seconds?: number; bonus?: number };
    return ok(await createGame(b));
  } catch (e) {
    return fail(e);
  }
}

export async function GET() {
  return ok({ pinRequired: pinRequired() });
}

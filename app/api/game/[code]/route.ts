import { hostState, playerState } from "@/lib/engine";
import { fail, ok } from "@/lib/http";

export const dynamic = "force-dynamic";

// Polled by the host/screen (?host=<token>) and by players (?player=<id>&t=<token>).
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const sp = new URL(req.url).searchParams;
    const host = sp.get("host");
    return ok(host ? await hostState(code, host) : await playerState(code, sp.get("player"), sp.get("t")));
  } catch (e) {
    return fail(e);
  }
}

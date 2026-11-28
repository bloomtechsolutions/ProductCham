import { control } from "@/lib/engine";
import { fail, ok } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const b = (await req.json()) as { hostToken: string; action: string; expect?: { phase?: string; qIndex?: number; reviewIndex?: number } };
    return ok(await control(code, b.hostToken, b.action, b.expect));
  } catch (e) {
    return fail(e);
  }
}

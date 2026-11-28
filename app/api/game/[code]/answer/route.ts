import { submitAnswer } from "@/lib/engine";
import { fail, ok } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    return ok(await submitAnswer(code, await req.json()));
  } catch (e) {
    return fail(e);
  }
}

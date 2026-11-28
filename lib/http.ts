import { NextResponse } from "next/server";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const ok = (data: unknown) =>
  NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });

export const fail = (e: unknown) => {
  const status = e instanceof HttpError ? e.status : 500;
  const message = e instanceof HttpError ? e.message : "Something went wrong. Please try again.";
  if (!(e instanceof HttpError)) console.error(e);
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
};

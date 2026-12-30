import { NextResponse } from "next/server";
import { clearSessionCookie, requireSession } from "@/lib/security/session";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    const response = NextResponse.json(
      { error: "Não autenticado" },
      { status: 401 },
    );
    clearSessionCookie(response);
    return response;
  }

  return NextResponse.json({ user: session.user }, { status: 200 });
}

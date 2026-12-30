import { NextResponse } from "next/server";
import { defaultEvolutionClient } from "@/lib/whatsapp/evolution-client";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const status = await defaultEvolutionClient.getConnectionState();
  return NextResponse.json({ status }, { status: 200 });
}

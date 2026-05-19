import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** Removed: one ISP proxy per profile via POST /api/proxyvn/buy (FPT/VNPT/Viettel). */
export async function POST() {
  return NextResponse.json(
    {
      error: "deprecated",
      message:
        "Dual 4G+ISP proxies are no longer supported. Use POST /api/proxyvn/buy with loaiproxy FPT, VNPT, or Viettel (one line per profile).",
    },
    { status: 410 },
  );
}

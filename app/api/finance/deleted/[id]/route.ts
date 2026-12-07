import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, unauthorizedResponse } from "@/lib/api-auth";
import connectToDatabase from "@/lib/mongodb";
import DeletedRecord from "@/models/DeletedRecord";
import AuditLog from "@/models/AuditLog";

export const dynamic = "force-dynamic";

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  const { id } = params;

  try {
    const rec = await DeletedRecord.findById(id);
    if (!rec) {
      return NextResponse.json({ success: false, error: "Deleted record not found" }, { status: 404 });
    }

    await DeletedRecord.findByIdAndDelete(id);

    await AuditLog.create({
      action: "DELETED_RECORD_PURGED",
      module: "finance",
      description: `Permanently purged ${rec.entityType} backup "${rec.title}" from Deleted History.`,
      performedBy: (sessionUser as any).userId || (sessionUser as any).id,
      performedByName: sessionUser.name,
      timestamp: new Date(),
    });

    return NextResponse.json({
      success: true,
      message: `Permanently removed "${rec.title}" from Deleted History.`,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

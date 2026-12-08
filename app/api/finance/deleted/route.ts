import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, unauthorizedResponse } from "@/lib/api-auth";
import connectToDatabase from "@/lib/mongodb";
import DeletedRecord, {
  DELETED_RETENTION_DAYS,
  DELETED_RETENTION_SECONDS,
} from "@/models/DeletedRecord";
import { getTodayIST } from "@/lib/mortgage-engine";

export const dynamic = "force-dynamic";

let ttlIndexSynced = false;

async function enforceDeletedRetention() {
  if (!ttlIndexSynced) {
    try {
      await DeletedRecord.syncIndexes();
      ttlIndexSynced = true;
    } catch {
      // Non-fatal if index sync fails transiently
    }
  }
  const cutoffDate = new Date(Date.now() - DELETED_RETENTION_SECONDS * 1000);
  await DeletedRecord.deleteMany({ deletedAt: { $lte: cutoffDate } });
}

export async function GET(req: NextRequest) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  const { searchParams } = new URL(req.url);
  const entityType = searchParams.get("entityType");
  const status = searchParams.get("status");
  const search = searchParams.get("search");
  const format = searchParams.get("format");

  try {
    await enforceDeletedRetention();

    const filter: any = {};
    if (entityType && ["customer", "loan", "payment"].includes(entityType)) {
      filter.entityType = entityType;
    }
    if (status && ["deleted", "restored"].includes(status)) {
      filter.status = status;
    }
    if (search && search.trim()) {
      const q = search.trim();
      filter.$or = [
        { title: { $regex: q, $options: "i" } },
        { subtitle: { $regex: q, $options: "i" } },
        { customerName: { $regex: q, $options: "i" } },
        { customerPhone: { $regex: q, $options: "i" } },
        { loanNumber: { $regex: q, $options: "i" } },
        { receiptNumber: { $regex: q, $options: "i" } },
      ];
    }

    const [records, pendingDeletedCount] = await Promise.all([
      DeletedRecord.find(filter).sort({ deletedAt: -1 }).limit(300).lean(),
      DeletedRecord.countDocuments({ status: "deleted" }),
    ]);

    const retentionMs = DELETED_RETENTION_SECONDS * 1000;
    const formatted = records.map((r: any) => ({
      ...r,
      id: r._id.toString(),
      amountRupees: (r.amountPaise || 0) / 100,
      expiresAt: new Date(new Date(r.deletedAt).getTime() + retentionMs).toISOString(),
    }));

    if (format === "json") {
      const payload = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          count: formatted.length,
          records: formatted,
        },
        null,
        2
      );
      return new NextResponse(payload, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="sidheshwar_deleted_backup_${getTodayIST()}.json"`,
        },
      });
    }

    return NextResponse.json({
      success: true,
      pendingDeletedCount,
      retentionDays: DELETED_RETENTION_DAYS,
      records: formatted,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  try {
    const body = await req.json();
    const rawRecords = Array.isArray(body?.records) ? body.records : body?.entityType ? [body] : [];
    if (rawRecords.length === 0) {
      return NextResponse.json({ success: false, error: "No backup records found in JSON file" }, { status: 400 });
    }

    let imported = 0;
    for (const r of rawRecords) {
      if (!r?.entityType || !r?.entityId || !r?.snapshot) continue;
      const exists = await DeletedRecord.exists({
        entityType: r.entityType,
        entityId: String(r.entityId),
        status: "deleted",
      });
      if (exists) continue;
      await DeletedRecord.create({
        entityType: r.entityType,
        entityId: String(r.entityId),
        title: r.title || "Imported Backup Record",
        subtitle: r.subtitle,
        amountPaise: Number(r.amountPaise) || 0,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        loanNumber: r.loanNumber,
        receiptNumber: r.receiptNumber,
        snapshot: r.snapshot,
        status: "deleted",
        deletedByName: r.deletedByName || sessionUser.name,
        deletedAt: r.deletedAt ? new Date(r.deletedAt) : new Date(),
      });
      imported++;
    }

    return NextResponse.json({
      success: true,
      imported,
      message: `Imported ${imported} backup record(s) into Deleted History. Click Restore on any item to put it back.`,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "Invalid backup file" }, { status: 400 });
  }
}

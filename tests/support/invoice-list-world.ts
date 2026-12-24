import crypto from "node:crypto";
import { InvoiceStatus, Role } from "@prisma/client";
import { createTenant, db } from "./db";
import { activeSession, member } from "./qbank-world";

/// A school with two campuses and more invoices than one screen ever listed: 105 of one term, one per pupil. The first five are older than the rest, so they are not among the
/// newest hundred; the other hundred share one creation time, as invoices generated together do. Pupil 0 has a name of their own; every fifth pupil is at the South campus.
export async function longInvoiceList(schoolName = "Long List School") {
  const school = await createTenant({ name: schoolName, campuses: ["North", "South"] });
  const north = school.campuses[0]!;
  const south = school.campuses[1]!;
  const admin = await member(school, Role.ADMIN, null, "List Admin");
  const northAdmin = await member(school, Role.CAMPUS_ADMIN, north.id, "North Admin");
  const period = await db.academicPeriod.create({
    data: {
      tenantId: school.id,
      sessionId: await activeSession(school),
      kind: "TERM",
      ordinal: 1,
      label: "Term 1",
      startDate: new Date("2046-09-02"),
      endDate: new Date("2046-12-20"),
      isCurrent: true,
    },
  });
  const run = crypto.randomBytes(4).toString("hex");
  const rows = Array.from({ length: 105 }, (_, i) => {
    // of every ten: one paid, one part paid, one waived (as a full discount leaves it), seven unpaid
    const status = [InvoiceStatus.PAID, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.WAIVED][i % 10] ?? InvoiceStatus.UNPAID;
    return {
      studentId: `${run}-pupil-${i}`,
      campusId: i % 5 === 4 ? south.id : north.id,
      firstName: i === 0 ? "Adaeze" : `Pupil${i}`,
      lastName: i === 0 ? "Okonkwo" : "Listed",
      admissionNo: `L/${run}/${String(i).padStart(3, "0")}`,
      invoiceNo: `INV-${run}-${String(i).padStart(3, "0")}`,
      status,
      totalAmount: status === InvoiceStatus.WAIVED ? 0 : 1000,
      amountPaid: status === InvoiceStatus.PAID ? 1000 : status === InvoiceStatus.PARTIALLY_PAID ? 400 : 0,
      createdAt: new Date(i < 5 ? "2020-01-01T00:00:00Z" : "2021-01-01T00:00:00Z"),
    };
  });
  await db.studentRecord.createMany({
    data: rows.map((r) => ({
      id: r.studentId,
      tenantId: school.id,
      campusId: r.campusId,
      firstName: r.firstName,
      lastName: r.lastName,
      admissionNo: r.admissionNo,
      dateOfBirth: new Date("2012-05-05"),
    })),
  });
  await db.invoice.createMany({
    data: rows.map((r) => ({
      tenantId: school.id,
      studentId: r.studentId,
      periodId: period.id,
      invoiceNo: r.invoiceNo,
      status: r.status,
      totalAmount: r.totalAmount,
      amountPaid: r.amountPaid,
      lineItems: [],
      createdAt: r.createdAt,
    })),
  });
  return { school, admin, northAdmin, north, south, period, rows };
}

"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ATTENDANCE_STATUS } from "@/db/schema";
import { safeAction } from "@/lib/action";
import { getAllowedMenus, requireUser } from "@/lib/session";
import { BizError } from "@/lib/orders";
import { str, todayStr } from "@/lib/utils";
import { deleteUpload, saveUpload } from "@/lib/upload";

const { attendances: a, employees: e } = schema;

/** Staf hanya boleh mengabsen dirinya sendiri; pemilik / pemegang menu Karyawan boleh semua. */
async function guard(employeeId: string) {
  const user = await requireUser("absensi");
  const canAll = (await getAllowedMenus(user.role)).includes("karyawan");
  const emp = await db.query.employees.findFirst({ where: eq(e.id, employeeId) });
  if (!emp) throw new BizError("Karyawan tidak ditemukan.");
  if (!canAll && emp.userId !== user.id) throw new BizError("Anda hanya bisa mencatat absensi sendiri.");
  return emp;
}

export const checkInAction = safeAction(async (fd) => {
  const emp = await guard(String(fd.get("employeeId")));
  const date = todayStr();
  const ex = await db.query.attendances.findFirst({ where: and(eq(a.employeeId, emp.id), eq(a.date, date)) });
  if (ex?.checkIn) throw new BizError("Sudah check-in hari ini.");
  const photoUrl = await saveUpload(fd.get("photo"), "absensi");
  const jobdesk = str(fd.get("jobdesk"));
  if (ex) await db.update(a).set({ checkIn: new Date(), status: "hadir", ...(photoUrl ? { photoUrl } : {}), ...(jobdesk ? { jobdesk } : {}) }).where(eq(a.id, ex.id));
  else await db.insert(a).values({ employeeId: emp.id, date, checkIn: new Date(), status: "hadir", photoUrl, jobdesk });
  revalidatePath("/absensi");
  return { ok: `${emp.name} check-in${photoUrl ? " dengan foto" : ""}.` };
});

export const checkOutAction = safeAction(async (fd) => {
  const emp = await guard(String(fd.get("employeeId")));
  const ex = await db.query.attendances.findFirst({ where: and(eq(a.employeeId, emp.id), eq(a.date, todayStr())) });
  if (!ex?.checkIn) throw new BizError("Belum check-in hari ini.");
  await db.update(a).set({ checkOut: new Date() }).where(eq(a.id, ex.id));
  revalidatePath("/absensi");
  return { ok: `${emp.name} check-out.` };
});

export const setAttendanceStatusAction = safeAction(async (fd) => {
  const emp = await guard(String(fd.get("employeeId")));
  const status = String(fd.get("status")) as (typeof ATTENDANCE_STATUS)[number];
  if (!ATTENDANCE_STATUS.includes(status)) throw new BizError("Status tidak dikenal.");
  const date = str(fd.get("date")) ?? todayStr();
  const note = str(fd.get("note"));
  const ex = await db.query.attendances.findFirst({ where: and(eq(a.employeeId, emp.id), eq(a.date, date)) });
  if (ex) await db.update(a).set({ status, note }).where(eq(a.id, ex.id));
  else await db.insert(a).values({ employeeId: emp.id, date, status, note });
  revalidatePath("/absensi");
  return { ok: "Status kehadiran disimpan." };
});

/** Tambah / ganti foto absensi hari ini (mis. lupa foto saat check-in). */
export const attendancePhotoAction = safeAction(async (fd) => {
  const emp = await guard(String(fd.get("employeeId")));
  const photoUrl = await saveUpload(fd.get("photo"), "absensi");
  if (!photoUrl) throw new BizError("Pilih atau ambil foto dulu.");
  const date = todayStr();
  const ex = await db.query.attendances.findFirst({ where: and(eq(a.employeeId, emp.id), eq(a.date, date)) });
  if (ex) await db.update(a).set({ photoUrl }).where(eq(a.id, ex.id));
  else await db.insert(a).values({ employeeId: emp.id, date, status: "hadir", photoUrl });
  if (ex?.photoUrl) await deleteUpload(ex.photoUrl);
  revalidatePath("/absensi");
  return { ok: `Foto ${emp.name} tersimpan.` };
});

/** "HH:MM" pada tanggal YYYY-MM-DD (WIB) → Date. */
function wibTime(date: string, time: string | null) {
  if (!time) return null;
  if (!/^\d{2}:\d{2}$/.test(time)) throw new BizError("Format jam tidak valid.");
  return new Date(`${date}T${time}:00+07:00`);
}

/** Isi / ubah absensi untuk tanggal & jam tertentu (boleh tanggal yang sudah lewat), beserta jobdesk. */
export const manualAttendanceAction = safeAction(async (fd) => {
  const emp = await guard(String(fd.get("employeeId")));
  const date = str(fd.get("date")) ?? todayStr();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BizError("Tanggal tidak valid.");
  if (date > todayStr()) throw new BizError("Tanggal absensi tidak boleh melewati hari ini.");
  const status = String(fd.get("status") ?? "hadir") as (typeof ATTENDANCE_STATUS)[number];
  if (!ATTENDANCE_STATUS.includes(status)) throw new BizError("Status tidak dikenal.");
  const checkIn = wibTime(date, str(fd.get("checkIn")));
  const checkOut = wibTime(date, str(fd.get("checkOut")));
  if (checkOut && !checkIn) throw new BizError("Isi jam masuk dulu sebelum jam keluar.");
  if (checkIn && checkOut && checkOut <= checkIn) throw new BizError("Jam keluar harus setelah jam masuk.");
  const jobdesk = str(fd.get("jobdesk"));
  const note = str(fd.get("note"));
  const photoUrl = await saveUpload(fd.get("photo"), "absensi");
  const ex = await db.query.attendances.findFirst({ where: and(eq(a.employeeId, emp.id), eq(a.date, date)) });
  const values = { status, checkIn, checkOut, jobdesk, note, ...(photoUrl ? { photoUrl } : {}) };
  if (ex) await db.update(a).set(values).where(eq(a.id, ex.id));
  else await db.insert(a).values({ employeeId: emp.id, date, ...values });
  if (photoUrl && ex?.photoUrl) await deleteUpload(ex.photoUrl);
  revalidatePath("/absensi");
  return { ok: `Absensi ${emp.name} tanggal ${date} ${ex ? "diperbarui" : "disimpan"}.` };
});

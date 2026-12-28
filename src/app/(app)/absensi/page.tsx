import { asc, between, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ATTENDANCE_STATUS } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Empty, Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { getAllowedMenus, requireUser } from "@/lib/session";
import { resolvePeriod } from "@/lib/reports";
import { diffDays, fmtDate, fmtTime, todayStr, TZ } from "@/lib/utils";
import { attendancePhotoAction, checkInAction, checkOutAction, manualAttendanceAction, setAttendanceStatusAction } from "./actions";

const { attendances: a, employees: e } = schema;

/** Jam "HH:MM" (WIB) untuk nilai awal input type="time". */
function hhmm(d: Date | null | undefined) {
  if (!d) return "";
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TZ }).format(d);
}

export default async function AbsensiPage({ searchParams }: { searchParams: Promise<{ dari?: string; sampai?: string; ubah?: string }> }) {
  const user = await requireUser("absensi");
  const sp = await searchParams;
  const canAll = (await getAllowedMenus(user.role)).includes("karyawan");
  const today = todayStr();
  const { from, to } = sp.dari && sp.sampai ? resolvePeriod("kustom", today, sp.dari, sp.sampai) : resolvePeriod("bulan", today);

  const emps = await db.select().from(e).where(canAll ? eq(e.status, "aktif") : eq(e.userId, user.id)).orderBy(asc(e.name));
  const ids = new Set(emps.map((x) => x.id));
  const todays = (await db.select().from(a).where(eq(a.date, today))).filter((r) => ids.has(r.employeeId));
  const byEmp = new Map(todays.map((r) => [r.employeeId, r]));
  const range = (await db.select().from(a).where(between(a.date, from, to))).filter((r) => ids.has(r.employeeId));
  const rekap = emps.map((emp) => {
    const rows = range.filter((r) => r.employeeId === emp.id);
    const count = Object.fromEntries(ATTENDANCE_STATUS.map((s) => [s, rows.filter((r) => r.status === s).length])) as Record<(typeof ATTENDANCE_STATUS)[number], number>;
    const minutes = rows.reduce((t, r) => t + (r.checkIn && r.checkOut ? (r.checkOut.getTime() - r.checkIn.getTime()) / 60000 : 0), 0);
    return { emp, count, hours: Math.round(minutes / 6) / 10 };
  });
  const photos = range.filter((r) => r.photoUrl).sort((x, y) => (y.checkIn?.getTime() ?? 0) - (x.checkIn?.getTime() ?? 0) || y.date.localeCompare(x.date));
  const nameOf = new Map(emps.map((x) => [x.id, x.name]));
  const editing = sp.ubah ? (await db.query.attendances.findFirst({ where: eq(a.id, sp.ubah) })) : undefined;
  const edit = editing && ids.has(editing.employeeId) ? editing : undefined;
  const history = [...range].sort((x, y) => y.date.localeCompare(x.date) || (nameOf.get(x.employeeId) ?? "").localeCompare(nameOf.get(y.employeeId) ?? ""));
  const totalDays = diffDays(from, (to < today ? to : today)) + 1;

  return (
    <>
      <PageHeader title="Absensi" description={`Hari ini, ${fmtDate(today)}`} />
      <div className="grid gap-6">
        <Card>
          <CardHeader><CardTitle>Kehadiran hari ini</CardTitle></CardHeader>
          <CardContent>
            {emps.length === 0 ? <Empty>{canAll ? "Belum ada karyawan aktif." : "Akun Anda belum terhubung dengan data karyawan."}</Empty> : (
              <ul className="divide-y">
                {emps.map((emp) => {
                  const r = byEmp.get(emp.id);
                  return (
                    <li key={emp.id} className="flex flex-col gap-3 py-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex items-center gap-3">
                        {r?.photoUrl ? (
                          <a href={r.photoUrl} target="_blank" className="shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={r.photoUrl} alt={`Foto ${emp.name}`} className="size-14 rounded-full border object-cover" />
                          </a>
                        ) : (
                          <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-muted text-lg font-medium text-muted-foreground">{emp.name.slice(0, 1).toUpperCase()}</div>
                        )}
                        <div>
                        <p className="font-medium">{emp.name} <span className="text-sm font-normal text-muted-foreground">{emp.position}</span></p>
                        <p className="text-sm text-muted-foreground">
                          {r ? <><StatusBadge status={r.status} /> {r.checkIn && `Masuk ${fmtTime(r.checkIn)}`}{r.checkOut && ` · Keluar ${fmtTime(r.checkOut)}`}{r.note && ` · ${r.note}`}</> : "Belum absen"}
                        </p>
                        {r?.jobdesk && <p className="text-sm"><span className="text-muted-foreground">Jobdesk:</span> {r.jobdesk}</p>}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-start gap-2">
                        {!r?.checkIn && (
                          <ActionForm action={checkInAction} className="flex flex-wrap items-center gap-2">
                            <input type="hidden" name="employeeId" value={emp.id} />
                            <Input name="jobdesk" placeholder="Jobdesk hari ini" className="h-8 w-44 text-sm" />
                            <label className="text-xs text-muted-foreground">Foto karyawan <Input type="file" name="photo" accept="image/*" className="h-8 w-52 py-1 text-xs" /></label>
                            <SubmitButton size="sm">Check-in</SubmitButton>
                          </ActionForm>
                        )}
                        {r?.checkIn && (
                          <ActionForm action={attendancePhotoAction} className="flex flex-wrap items-center gap-2">
                            <input type="hidden" name="employeeId" value={emp.id} />
                            <Input type="file" name="photo" accept="image/*" aria-label={r.photoUrl ? "Ganti foto" : "Tambah foto"} className="h-8 w-52 py-1 text-xs" />
                            <SubmitButton size="sm" variant="outline">{r.photoUrl ? "Ganti foto" : "Simpan foto"}</SubmitButton>
                          </ActionForm>
                        )}
                        {r?.checkIn && !r.checkOut && <ActionForm action={checkOutAction}><input type="hidden" name="employeeId" value={emp.id} /><SubmitButton size="sm" variant="secondary">Check-out</SubmitButton></ActionForm>}
                        <ActionForm action={setAttendanceStatusAction} className="flex flex-wrap gap-2">
                          <input type="hidden" name="employeeId" value={emp.id} />
                          <Select name="status" defaultValue={r?.status ?? "izin"} className="h-8 w-40 py-0 text-sm">{ATTENDANCE_STATUS.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</Select>
                          <Input name="note" placeholder="Keterangan" defaultValue={r?.note ?? ""} className="h-8 w-36 text-sm" />
                          <SubmitButton size="sm" variant="outline">Simpan</SubmitButton>
                        </ActionForm>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card id="isi-absensi">
          <CardHeader>
            <CardTitle>{edit ? "Ubah absensi" : "Isi absensi"}</CardTitle>
            <CardDescription>
              {edit ? `${nameOf.get(edit.employeeId)}, ${fmtDate(edit.date)}. ` : ""}Pilih tanggal dan jam sendiri (boleh hari yang sudah lewat), lalu tulis jobdesk. Bila tanggal itu sudah ada absensinya, datanya diganti.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {emps.length === 0 ? <Empty>{canAll ? "Belum ada karyawan aktif." : "Akun Anda belum terhubung dengan data karyawan."}</Empty> : (
              <ActionForm key={edit?.id ?? "baru"} action={manualAttendanceAction} resetOnSuccess={!edit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Karyawan">
                  <Select name="employeeId" defaultValue={edit?.employeeId ?? emps[0].id} required>
                    {emps.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </Select>
                </Field>
                <Field label="Tanggal"><Input type="date" name="date" defaultValue={edit?.date ?? today} max={today} required /></Field>
                <Field label="Jam masuk"><Input type="time" name="checkIn" defaultValue={edit ? hhmm(edit.checkIn) : ""} /></Field>
                <Field label="Jam keluar (boleh kosong)"><Input type="time" name="checkOut" defaultValue={edit ? hhmm(edit.checkOut) : ""} /></Field>
                <Field label="Status">
                  <Select name="status" defaultValue={edit?.status ?? "hadir"}>{ATTENDANCE_STATUS.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</Select>
                </Field>
                <Field label="Keterangan"><Input name="note" placeholder="Opsional" defaultValue={edit?.note ?? ""} /></Field>
                <Field label="Foto (opsional)" className="sm:col-span-2"><Input type="file" name="photo" accept="image/*" /></Field>
                <Field label="Jobdesk" className="sm:col-span-2 lg:col-span-4">
                  <Textarea name="jobdesk" rows={3} placeholder="Contoh: setrika & gantung 10 kebaya, layani fitting 2 pelanggan, packing pesanan" defaultValue={edit?.jobdesk ?? ""} />
                </Field>
                <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
                  <SubmitButton>{edit ? "Simpan perubahan" : "Simpan absensi"}</SubmitButton>
                  {edit && <Button asChild variant="outline"><a href="/absensi#isi-absensi">Batal</a></Button>}
                </div>
              </ActionForm>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Rekap absensi</CardTitle>
            <CardDescription>{fmtDate(from)} – {fmtDate(to)} ({totalDays > 0 ? totalDays : 0} hari berjalan)</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="mb-4 flex flex-wrap gap-2">
              <Input type="date" name="dari" defaultValue={from} className="w-40" aria-label="Dari" />
              <Input type="date" name="sampai" defaultValue={to} className="w-40" aria-label="Sampai" />
              <Button type="submit" variant="secondary">Tampilkan</Button>
            </form>
            <Table>
              <THead><TR><TH>Karyawan</TH>{ATTENDANCE_STATUS.map((s) => <TH key={s} className="text-right capitalize">{s}</TH>)}<TH className="text-right">Jam kerja</TH></TR></THead>
              <TBody>
                {rekap.map((r) => <TR key={r.emp.id}><TD className="font-medium">{r.emp.name}</TD>{ATTENDANCE_STATUS.map((s) => <TD key={s} className="text-right">{r.count[s]}</TD>)}<TD className="text-right">{r.hours} jam</TD></TR>)}
              </TBody>
            </Table>
            <p className="mb-2 mt-6 text-sm font-semibold">Riwayat absensi &amp; jobdesk ({history.length})</p>
            {history.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada absensi di periode ini.</p> : (
              <Table>
                <THead><TR><TH>Tanggal</TH><TH>Karyawan</TH><TH>Status</TH><TH>Masuk</TH><TH>Keluar</TH><TH>Jobdesk</TH><TH></TH></TR></THead>
                <TBody>
                  {history.map((r) => (
                    <TR key={r.id}>
                      <TD className="whitespace-nowrap">{fmtDate(r.date)}</TD>
                      <TD className="font-medium">{nameOf.get(r.employeeId)}</TD>
                      <TD><StatusBadge status={r.status} /></TD>
                      <TD>{r.checkIn ? fmtTime(r.checkIn) : "–"}</TD>
                      <TD>{r.checkOut ? fmtTime(r.checkOut) : "–"}</TD>
                      <TD className="min-w-48 whitespace-pre-line text-sm">{r.jobdesk ?? <span className="text-muted-foreground">–</span>}{r.note && <span className="block text-muted-foreground">{r.note}</span>}</TD>
                      <TD><a href={`/absensi?${new URLSearchParams({ ...(sp.dari && sp.sampai ? { dari: sp.dari, sampai: sp.sampai } : {}), ubah: r.id })}#isi-absensi`} className="text-sm text-primary underline-offset-4 hover:underline">Ubah</a></TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
            <p className="mb-2 mt-6 text-sm font-semibold">Foto absensi ({photos.length})</p>
            {photos.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada foto di periode ini.</p> : (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-8">
                {photos.map((r) => (
                  <a key={r.id} href={r.photoUrl!} target="_blank" className="grid gap-1 text-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.photoUrl!} alt="" loading="lazy" className="aspect-square w-full rounded-md border object-cover" />
                    <span className="font-medium leading-tight">{nameOf.get(r.employeeId)}</span>
                    <span className="text-muted-foreground">{fmtDate(r.date)}{r.checkIn ? `, ${fmtTime(r.checkIn)}` : ""}</span>
                  </a>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

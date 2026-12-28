import { timingSafeEqual } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { setUserPassword } from "@/lib/users";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";

export const dynamic = "force-dynamic";

/**
 * Atur ulang sandi akun pemilik bila lupa.
 * Hanya aktif bila env OWNER_RESET_CODE (min. 12 karakter) diisi di Vercel, jadi hanya orang
 * yang punya akses ke proyek Vercel yang bisa memakainya. Hapus env itu lagi setelah selesai.
 */
function resetCode() {
  const c = process.env.OWNER_RESET_CODE?.trim() ?? "";
  return c.length >= 12 ? c : null;
}

function sameCode(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

async function resetAction(fd: FormData) {
  "use server";
  const code = resetCode();
  if (!code) redirect("/setup/reset");
  if (!sameCode(String(fd.get("code") ?? "").trim(), code)) {
    await new Promise((r) => setTimeout(r, 1500));
    redirect("/setup/reset?e=kode");
  }
  const password = String(fd.get("password") ?? "");
  if (password.length < 6) redirect("/setup/reset?e=pendek");
  if (password !== String(fd.get("password2") ?? "")) redirect("/setup/reset?e=beda");
  const owner = await db.query.users.findFirst({ where: eq(schema.users.role, "pemilik"), orderBy: asc(schema.users.createdAt) });
  if (!owner) redirect("/setup");
  await setUserPassword(owner.id, password);
  // Pastikan akun pemilik tidak terkunci status "tidak aktif" di menu Karyawan.
  await db.update(schema.employees).set({ status: "aktif" }).where(eq(schema.employees.userId, owner.id));
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, owner.id)); // keluarkan dari semua perangkat
  redirect(`/setup/reset?ok=${encodeURIComponent(owner.email)}`);
}

const ERR: Record<string, string> = {
  kode: "Kode reset salah. Cek lagi nilai OWNER_RESET_CODE di Vercel.",
  pendek: "Kata sandi baru minimal 6 karakter.",
  beda: "Kedua kata sandi tidak sama.",
};

export default async function ResetOwnerPage({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const sp = await searchParams;
  const active = !!resetCode();
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-xl">Lupa sandi pemilik</CardTitle>
          <CardDescription>Atur ulang kata sandi akun pemilik toko.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {sp.ok ? (
            <>
              <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">
                Kata sandi baru tersimpan. Silakan masuk dengan email <b>{sp.ok}</b> dan kata sandi baru.
                Jangan lupa hapus <b>OWNER_RESET_CODE</b> di Vercel supaya halaman ini nonaktif lagi.
              </p>
              <Button asChild size="lg"><Link href="/login">Ke halaman masuk</Link></Button>
            </>
          ) : !active ? (
            <p className="text-sm text-muted-foreground">
              Fitur ini sedang nonaktif. Untuk mengaktifkan, pemilik perlu menambahkan Environment Variable
              <b> OWNER_RESET_CODE</b> (minimal 12 karakter) di pengaturan proyek Vercel, lalu Redeploy.
            </p>
          ) : (
            <form action={resetAction} className="grid gap-4">
              {sp.e && ERR[sp.e] && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800">{ERR[sp.e]}</p>}
              <Field label="Kode reset" hint="Isi sama persis dengan OWNER_RESET_CODE yang dibuat di Vercel">
                <Input name="code" type="password" autoComplete="off" required />
              </Field>
              <Field label="Kata sandi baru" hint="Minimal 6 karakter">
                <Input name="password" type="password" minLength={6} autoComplete="new-password" required />
              </Field>
              <Field label="Ulangi kata sandi baru">
                <Input name="password2" type="password" minLength={6} autoComplete="new-password" required />
              </Field>
              <Button type="submit" size="lg">Simpan kata sandi baru</Button>
            </form>
          )}
          <Link href="/login" className="text-center text-sm text-muted-foreground hover:underline">Kembali ke halaman masuk</Link>
        </CardContent>
      </Card>
    </main>
  );
}

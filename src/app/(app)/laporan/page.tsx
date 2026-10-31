import Link from "next/link";
import { Download, FileText, Printer } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { requireUser } from "@/lib/session";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { IncomeCategory } from "./income-category";
import { financeReport } from "@/lib/reports";
import { fmtDate, todayStr } from "@/lib/utils";
import { addExpenseAction, addIncomeAction, deleteExpenseAction, deleteIncomeAction, importFinanceAction, voidPaymentAction } from "./actions";
import { PeriodForm } from "./period-form";
import { readPeriod, type ReportSearch } from "./params";
import { EditExpenseCard, EditIncomeCard, EditLink, EditLog, EditPaymentCard, readEdit } from "./edit-forms";
import { ExpenseByCategory, ExpenseTable, IncomeByMethod, ManualIncomeTable, SalesTable, SectionTitle, Summary } from "./report-view";

const INCOME_CATS = ["Sewa", "DP", "Pelunasan", "Denda", "Jasa make up", "Lain-lain"];
const EXPENSE_CATS = ["Laundry & perawatan", "Gaji karyawan", "Sewa tempat", "Listrik & air", "Pembelian kebaya", "Perbaikan/jahit", "Promosi", "Lain-lain"];

export default async function LaporanPage({ searchParams }: { searchParams: Promise<ReportSearch> }) {
  const user = await requireUser("laporan");
  const owner = user.role === "pemilik";
  const sp = await searchParams;
  const { period, from, to } = readPeriod(sp);
  const edit = owner ? readEdit(sp.edit) : null;
  const [r, customerRows, productList] = await Promise.all([
    financeReport(from, to),
    db.selectDistinct({ name: schema.customers.name }).from(schema.customers).orderBy(asc(schema.customers.name)),
    db.select({ name: schema.products.name, category: schema.products.category, price: schema.products.pricePerDay }).from(schema.products).orderBy(asc(schema.products.category), asc(schema.products.name)),
  ]);
  const customerNames = customerRows.map((c) => c.name);
  const qs = `dari=${from}&sampai=${to}`;
  const base = `periode=kustom&${qs}`;
  // Saat melihat bulan lain (mis. September), tanggal isian otomatis ikut bulan itu.
  const today = todayStr();
  const entryDate = today >= from && today <= to ? today : from;

  return (
    <>
      <PageHeader
        title="Laporan Keuangan"
        description={`${fmtDate(from)} – ${fmtDate(to)}`}
        actions={
          <>
            <Button asChild><a href={`/laporan/pdf?${qs}`}><FileText /> Unduh PDF</a></Button>
            <Button asChild variant="outline"><a href={`/laporan/unduh?${qs}`}><Download /> Excel (CSV)</a></Button>
            <Button asChild variant="outline"><Link href={`/laporan/cetak?${qs}`}><Printer /> Cetak</Link></Button>
          </>
        }
      />
      <PeriodForm period={period} from={from} to={to} />
      <Card className="no-print mb-6">
        <CardHeader><CardTitle>Masukkan data keuangan lama (impor CSV)</CardTitle></CardHeader>
        <CardContent className="grid gap-3 text-sm">
          <p className="text-muted-foreground">
            Isi pemasukan dan pengeluaran sekaligus dari Excel atau Google Sheets. Kolomnya: Tanggal, Jenis (Pemasukan/Pengeluaran), Kategori, Nama pelanggan/Keterangan, Nominal, Metode.
            Di Excel simpan dengan <b>File → Save As → CSV</b>; di Google Sheets pilih <b>File → Download → CSV</b>. Baris yang sama persis tidak akan dobel.
          </p>
          <a href="/laporan/template" className="w-fit font-medium text-primary hover:underline">Unduh contoh file</a>
          <ActionForm action={importFinanceAction} resetOnSuccess className="max-w-md">
            <Field label="File CSV"><Input type="file" name="file" accept=".csv,text/csv" required /></Field>
            <SubmitButton>Impor</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
      <div className="grid gap-6">
        <Summary r={r} />

        <SectionTitle>Pemasukan</SectionTitle>
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="grid content-start gap-6">
            <IncomeByMethod r={r} />
            <SalesTable
              r={r}
              actions={owner ? (id) => (
                <div className="flex justify-end">
                  <EditLink base={base} kind="pembayaran" id={id} />
                  {r.sales.find((x) => x.id === id)?.orderStatus === "dibatalkan" && (
                    <ActionForm action={voidPaymentAction} confirm="Hapus pembayaran pesanan yang dibatalkan ini dari laporan?"><input type="hidden" name="id" value={id} /><SubmitButton size="sm" variant="ghost" className="text-destructive">Hapus</SubmitButton></ActionForm>
                  )}
                </div>
              ) : undefined}
            />
            <ManualIncomeTable
              r={r}
              actions={(id) => (
                <div className="flex justify-end">
                  {owner && <EditLink base={base} kind="pemasukan" id={id} />}
                  <ActionForm action={deleteIncomeAction} confirm="Hapus pemasukan ini?"><input type="hidden" name="id" value={id} /><SubmitButton size="sm" variant="ghost" className="text-destructive">Hapus</SubmitButton></ActionForm>
                </div>
              )}
            />
          </div>
          {edit?.kind === "pemasukan" ? <EditIncomeCard id={edit.id} cancel={base} categories={INCOME_CATS} customerNames={customerNames} products={productList} />
            : edit?.kind === "pembayaran" ? <EditPaymentCard id={edit.id} cancel={base} categories={INCOME_CATS} />
            : (
          <Card className="h-fit">
            <CardHeader><CardTitle>Catat pemasukan</CardTitle></CardHeader>
            <CardContent>
              <p className="mb-3 text-xs text-muted-foreground">Untuk pemasukan di luar kasir, misalnya data lama sejak Juni. Tanggal boleh mundur.</p>
              <ActionForm action={addIncomeAction} resetOnSuccess>
                <Field label="Tanggal" hint={`Tercatat di laporan bulan sesuai tanggal ini`}><Input key={entryDate} type="date" name="date" defaultValue={entryDate} required /></Field>
                <Field label="Jenis">
                  <IncomeCategory general={INCOME_CATS} products={productList} />
                </Field>
                <Field label="Nominal (Rp)"><Input name="amount" type="number" min={1} max={100000000} step={1} required /></Field>
                <Field label="Persen potongan (%)" hint="Opsional. Nominal dipotong otomatis."><Input name="percent" type="number" min={0} max={100} step="any" inputMode="decimal" placeholder="0" /></Field>
                <Field label="Metode">
                  <Select name="method" defaultValue="tunai"><option value="tunai">Tunai</option><option value="qris">QRIS</option><option value="transfer">Transfer</option></Select>
                </Field>
                <Field label="Nama pelanggan">
                  <Input name="note" list="cust-names" placeholder="Ketik atau pilih nama" autoComplete="off" />
                  <datalist id="cust-names">{customerNames.map((c) => <option key={c} value={c} />)}</datalist>
                </Field>
                <SubmitButton>Simpan</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
            )}
        </div>

        <SectionTitle>Pengeluaran</SectionTitle>
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="grid content-start gap-6">
            <ExpenseByCategory r={r} />
            <ExpenseTable
              r={r}
              actions={(id) => (
                <div className="flex justify-end">
                  {owner && <EditLink base={base} kind="pengeluaran" id={id} />}
                  <ActionForm action={deleteExpenseAction} confirm="Hapus pengeluaran ini?"><input type="hidden" name="id" value={id} /><SubmitButton size="sm" variant="ghost" className="text-destructive">Hapus</SubmitButton></ActionForm>
                </div>
              )}
            />
          </div>
          {edit?.kind === "pengeluaran" ? <EditExpenseCard id={edit.id} cancel={base} categories={EXPENSE_CATS} /> : (
          <Card className="h-fit">
            <CardHeader><CardTitle>Catat pengeluaran</CardTitle></CardHeader>
            <CardContent>
              <ActionForm action={addExpenseAction} resetOnSuccess>
                <Field label="Tanggal"><Input key={entryDate} type="date" name="date" defaultValue={entryDate} required /></Field>
                <Field label="Jenis">
                  <Input name="category" list="exp-cat" required placeholder="Mis. Laundry & perawatan" />
                  <datalist id="exp-cat">{EXPENSE_CATS.map((c) => <option key={c} value={c} />)}</datalist>
                </Field>
                <Field label="Nominal (Rp)"><Input name="amount" type="number" min={1} max={100000000} step={1} required /></Field>
                <Field label="Persen potongan (%)" hint="Opsional. Nominal dipotong otomatis."><Input name="percent" type="number" min={0} max={100} step="any" inputMode="decimal" placeholder="0" /></Field>
                <Field label="Keterangan"><Input name="note" /></Field>
                <SubmitButton>Simpan</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
          )}
        </div>
        {owner && <EditLog />}
      </div>
    </>
  );
}

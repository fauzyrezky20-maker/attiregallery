import Link from "next/link";
import { METHOD_LABEL } from "@/components/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import type { financeReport } from "@/lib/reports";
import { fmtDate, fmtDateTime, pct, rupiah } from "@/lib/utils";

type R = Awaited<ReturnType<typeof financeReport>>;

const Pct = ({ v, of }: { v: number; of: number }) => <span className="ml-2 inline-block w-14 text-right text-xs text-muted-foreground">{pct(v, of)}</span>;

export function Summary({ r }: { r: R }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Card><CardContent className="pt-4 md:pt-5"><p className="text-sm text-muted-foreground">Total pemasukan</p><p className="text-2xl font-semibold text-emerald-700 dark:text-emerald-400">{rupiah(r.income)}</p><p className="text-xs text-muted-foreground">{r.sales.length + r.manualRows.length} transaksi</p></CardContent></Card>
      <Card><CardContent className="pt-4 md:pt-5"><p className="text-sm text-muted-foreground">Total pengeluaran</p><p className="text-2xl font-semibold text-destructive">{rupiah(r.expense)}</p><p className="text-xs text-muted-foreground">{r.expenseRows.length} catatan</p></CardContent></Card>
    </div>
  );
}

export function IncomeByMethod({ r }: { r: R }) {
  return (
    <Card>
      <CardHeader><CardTitle>Pemasukan per metode</CardTitle></CardHeader>
      <CardContent>
        {r.incomeByMethod.length === 0 ? <Empty>Belum ada pemasukan.</Empty> : (
          <ul className="divide-y text-sm">{r.incomeByMethod.map((m) => <li key={m.method} className="flex justify-between py-2"><span>{METHOD_LABEL[m.method]} <span className="text-muted-foreground">({m.count}×)</span></span><span>{rupiah(m.total)}<Pct v={m.total} of={r.income} /></span></li>)}</ul>
        )}
      </CardContent>
    </Card>
  );
}

export function ExpenseByCategory({ r }: { r: R }) {
  return (
    <Card>
      <CardHeader><CardTitle>Pengeluaran per jenis</CardTitle></CardHeader>
      <CardContent>
        {r.expenseByCategory.length === 0 ? <Empty>Belum ada pengeluaran.</Empty> : (
          <ul className="divide-y text-sm">{r.expenseByCategory.map(([c, t]) => <li key={c} className="flex justify-between py-2"><span>{c}</span><span>{rupiah(t)}<Pct v={t} of={r.expense} /></span></li>)}</ul>
        )}
      </CardContent>
    </Card>
  );
}

export function ExpenseTable({ r, actions }: { r: R; actions?: (id: string) => React.ReactNode }) {
  return (
    <Card>
      <CardHeader><CardTitle>Daftar pengeluaran ({r.expenseRows.length})</CardTitle></CardHeader>
      <CardContent>
        {r.expenseRows.length === 0 ? <Empty>Belum ada pengeluaran.</Empty> : (
          <Table>
            <THead><TR><TH>Tanggal</TH><TH>Jenis</TH><TH>Keterangan</TH><TH className="text-right">Nominal</TH><TH className="text-right">Potongan</TH><TH className="text-right">Porsi</TH>{actions && <TH></TH>}</TR></THead>
            <TBody>
              {r.expenseRows.map((e) => (
                <TR key={e.id}>
                  <TD className="whitespace-nowrap">{fmtDate(e.date)}</TD><TD>{e.category}</TD><TD className="text-muted-foreground">{e.note}</TD><TD className="text-right">{rupiah(e.amount)}</TD><TD className="text-right text-xs">{e.percent ? <>{e.percent.toLocaleString("id-ID")}%{e.grossAmount ? <div className="text-muted-foreground">dari {rupiah(e.grossAmount)}</div> : null}</> : "-"}</TD><TD className="text-right text-xs text-muted-foreground">{pct(e.amount, r.expense)}</TD>
                  {actions && <TD className="text-right">{actions(e.id)}</TD>}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export function SalesTable({ r, links = true, actions }: { r: R; links?: boolean; actions?: (id: string) => React.ReactNode }) {
  return (
    <Card>
      <CardHeader><CardTitle>Pembayaran pesanan ({r.sales.length} transaksi)</CardTitle></CardHeader>
      <CardContent>
        {r.sales.length === 0 ? <Empty>Tidak ada pemasukan pada periode ini.</Empty> : (
          <Table>
            <THead><TR><TH>Waktu</TH><TH>Pesanan</TH><TH>Pelanggan</TH><TH>Jenis</TH><TH>Metode</TH><TH className="text-right">Nominal</TH><TH className="text-right">Porsi</TH>{actions && <TH></TH>}</TR></THead>
            <TBody>
              {r.sales.map((x) => (
                <TR key={x.id}>
                  <TD className="whitespace-nowrap">{fmtDateTime(x.paidAt)}</TD>
                  <TD>{links ? <Link className="font-mono text-xs text-primary hover:underline" href={`/pesanan/${x.orderId}`}>#{x.orderId.slice(0, 8)}</Link> : `#${x.orderId.slice(0, 8)}`}</TD>
                  <TD>{x.customer}{x.orderStatus === "dibatalkan" && <div className="text-xs font-medium text-destructive">Pesanan dibatalkan</div>}</TD>
                  <TD>{x.category ?? "Sewa"}{x.items && <div className="text-xs text-muted-foreground">{x.items}</div>}</TD>
                  <TD>{METHOD_LABEL[x.method]}</TD>
                  <TD className="text-right">{rupiah(x.amount)}</TD>
                  <TD className="text-right text-xs text-muted-foreground">{pct(x.amount, r.income)}</TD>
                  {actions && <TD className="text-right">{actions(x.id)}</TD>}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-2 border-b pb-2 text-lg font-semibold">{children}</h2>;
}

export function ManualIncomeTable({ r, actions }: { r: R; actions?: (id: string) => React.ReactNode }) {
  if (r.manualRows.length === 0 && !actions) return null;
  return (
    <Card>
      <CardHeader><CardTitle>Pemasukan dicatat manual ({r.manualRows.length})</CardTitle></CardHeader>
      <CardContent>
        {r.manualRows.length === 0 ? <Empty>Belum ada. Pakai form &quot;Catat pemasukan&quot; atau impor CSV untuk data lama.</Empty> : (
          <Table>
            <THead><TR><TH>Tanggal</TH><TH>Jenis</TH><TH>Nama pelanggan</TH><TH>Metode</TH><TH className="text-right">Nominal</TH><TH className="text-right">Potongan</TH><TH className="text-right">Porsi</TH>{actions && <TH></TH>}</TR></THead>
            <TBody>
              {r.manualRows.map((x) => (
                <TR key={x.id}>
                  <TD className="whitespace-nowrap">{fmtDate(x.date)}</TD><TD>{x.category}</TD><TD className="text-muted-foreground">{x.note}</TD>
                  <TD>{METHOD_LABEL[x.method]}</TD>
                  <TD className="text-right">{rupiah(x.amount)}</TD>
                  <TD className="text-right text-xs">{x.discountPct ? <>{x.discountPct.toLocaleString("id-ID")}%{x.grossAmount ? <div className="text-muted-foreground">dari {rupiah(x.grossAmount)}</div> : null}</> : "-"}</TD>
                  <TD className="text-right text-xs text-muted-foreground">{pct(x.amount, r.income)}</TD>
                  {actions && <TD className="text-right">{actions(x.id)}</TD>}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

import { Fragment, useState } from "react";
import { Json, money, useApi } from "../api";
import { Card, Chip, ErrorBox, Spinner } from "../ui";

function Bar({ po }: { po: Json }) {
  const total = Number(po.total), billed = Number(po.billed);
  return (
    <div className="h-3 w-40 overflow-hidden rounded bg-slate-100" title={`Billed ${money(billed, po.currency)} of ${money(total, po.currency)}`}>
      <div className="h-3 bg-slate-600" style={{ width: `${Math.min(100, (billed / total) * 100)}%` }} />
    </div>
  );
}

export default function Master() {
  const { data, error, loading, reload } = useApi<Json>("/api/master", 5000);
  const [open, setOpen] = useState<string | null>(null);
  if (loading && !data) return <Spinner label="Loading master data" />;
  if (error && !data) return <ErrorBox message={error} retry={reload} />;
  if (!data) return null;
  const tone = (s: string) => (s === "approved" || s === "open" ? "green" : s === "on_hold" ? "amber" : "red");
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Master data</h1>
      <Card title="Vendors">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs uppercase text-slate-500"><tr><th className="py-1">ID</th><th>Name</th><th>Tax ID</th><th>Country</th><th>Email domain</th><th>Status</th></tr></thead>
          <tbody>{data.vendors.map((v: Json) => (
            <tr key={v.id} className="border-b border-slate-100"><td className="py-1">{v.id}</td><td>{v.name}</td><td className="font-mono text-xs">{v.tax_id}</td><td>{v.country}</td><td>{v.email_domain}</td><td><Chip tone={tone(v.status)}>{v.status}</Chip></td></tr>
          ))}</tbody>
        </table>
      </Card>
      <Card title="Purchase orders and live ledger" right={<span className="text-xs text-slate-500">Billed = approved invoices only</span>}>
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs uppercase text-slate-500"><tr><th className="py-1">PO</th><th>Vendor</th><th>Description</th><th className="text-right">Total</th><th className="text-right">Billed</th><th className="text-right">Remaining</th><th>Ledger</th><th>Status</th></tr></thead>
          <tbody>{data.purchase_orders.map((p: Json) => (
            <Fragment key={p.po_number}>
              <tr onClick={() => setOpen(open === p.po_number ? null : p.po_number)} className="cursor-pointer border-b border-slate-100 hover:bg-slate-50">
                <td className="py-1.5 font-medium">{p.po_number}</td><td>{p.vendor_id}</td><td>{p.description}</td>
                <td className="text-right tabular-nums">{money(p.total, p.currency)}</td><td className="text-right tabular-nums">{money(p.billed)}</td><td className="text-right tabular-nums">{money(p.remaining)}</td>
                <td className="pl-3"><Bar po={p} /></td><td><Chip tone={tone(p.status)}>{p.status}</Chip></td>
              </tr>
              {open === p.po_number && (
                <tr className="bg-slate-50"><td colSpan={8} className="p-3">
                  <table className="w-full text-xs"><thead><tr className="text-left text-slate-500"><th>#</th><th>Line</th><th className="text-right">Qty</th><th className="text-right">Unit price</th><th className="text-right">Amount</th></tr></thead>
                    <tbody>{p.lines.map((l: Json) => <tr key={l.line_no}><td>{l.line_no}</td><td>{l.description}</td><td className="text-right">{l.quantity}</td><td className="text-right">{money(l.unit_price)}</td><td className="text-right">{money(l.amount)}</td></tr>)}</tbody></table>
                </td></tr>
              )}
            </Fragment>
          ))}</tbody>
        </table>
      </Card>
    </div>
  );
}

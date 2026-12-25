"use client";
import { DemoListBar, DemoTablePanel, DemoTopBar, demoNewBtn } from "@/components/design/demo-kit";
import { Calculator } from "lucide-react";

import React, { useEffect, useState } from "react";
import { Plus, Trash2, Pencil, Save, FileText, Anchor, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleModal } from "@/components/ui/simple-modal";
import { listCountries } from "@/features/locations/location-api";

export type TaxCodeRow = {
  id: string;
  taxName: string;
  taxPct: number;
  countryName: string;
};

import { apiGet, apiPost, apiPatch, apiDelete } from "@/lib/api/client";
import { Th } from "@/components/ui/translated-th";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

export default function TaxesManagementClient({ session }: { session: any }) {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const [taxes, setTaxes] = useState<TaxCodeRow[]>([]);
  const [countries, setCountries] = useState<Array<{ id: string; name: string }>>([]);
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    taxName: "",
    taxPct: "",
    countryName: ""
  });

  const fetchTaxes = async () => {
    try {
      const data = await apiGet<TaxCodeRow[]>("/api/erp/master-data/taxes");
      setTaxes(data || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchTaxes();
    listCountries().then(res => setCountries(res)).catch(() => null);
  }, []);

  const handleAddTax = async () => {
    if (!form.taxName || !form.taxPct || !form.countryName) {
      alert(tt("taxmgmt.all_required", "All fields are required"));
      return;
    }
    
    try {
      const payload = { taxName: form.taxName, taxPct: form.taxPct, countryName: form.countryName };
      if (editingId) await apiPatch(`/api/erp/master-data/taxes/${editingId}`, payload);
      else await apiPost("/api/erp/master-data/taxes", payload);
      await fetchTaxes();
      setIsModalOpen(false);
      setEditingId(null);
      setForm({ taxName: "", taxPct: "", countryName: "" });
    } catch (err: any) {
      alert(err.message || "Failed to add tax");
    }
  };

  const openEdit = (tax: TaxCodeRow) => {
    setEditingId(tax.id);
    setForm({ taxName: tax.taxName, taxPct: String(tax.taxPct), countryName: tax.countryName });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setForm({ taxName: "", taxPct: "", countryName: "" });
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this tax code?")) return;
    try {
      await apiDelete(`/api/erp/master-data/taxes/${id}`);
      await fetchTaxes();
    } catch (err: any) {
      alert(err.message || tt("taxmgmt.delete_failed", "Failed to delete"));
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4">
      <DemoTopBar
        icon={<Calculator />}
        title={tt("taxmgmt.title", "Tax Codes")}
        chips={[tt("taxmgmt.breadcrumb", "Settings / Management")]}
        below={<p className="m-0 text-xs font-medium text-indigo-100">{tt("taxmgmt.subtitle", "Define global tax codes by country. These will appear in dropdowns across the ERP (e.g. Expenses Bill).")}</p>}
      >
        <button type="button" onClick={() => { setEditingId(null); setIsModalOpen(true); }} className={demoNewBtn}>
          <Plus className="h-3.5 w-3.5" /> {tt("taxmgmt.add_short", "Add Tax Code")}
        </button>
      </DemoTopBar>

      <DemoTablePanel>
        <DemoListBar title={tt("taxmgmt.title", "Tax Codes")} />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-slate-50 border-b">
              <tr>
                <Th className="px-4 py-3 font-semibold text-slate-600">Country</Th>
                <Th className="px-4 py-3 font-semibold text-slate-600">Tax Name</Th>
                <Th className="px-4 py-3 font-semibold text-right text-slate-600">Percentage</Th>
                <Th className="px-4 py-3 w-[100px]"></Th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {taxes.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-slate-400">
                    {tt("taxmgmt.empty", "No tax codes defined yet.")}
                  </td>
                </tr>
              ) : (
                taxes.map(tax => (
                  <tr key={tax.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-800">{tax.countryName}</td>
                    <td className="px-4 py-3 text-slate-600 font-semibold">{tax.taxName}</td>
                    <td className="px-4 py-3 text-right font-mono text-primary bg-primary/5">{tax.taxPct}%</td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="icon" aria-label={tt("common.edit", "Edit")} title={tt("common.edit", "Edit")} className="h-8 w-8 text-blue-500 hover:text-blue-700 hover:bg-blue-50" onClick={() => openEdit(tax)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-red-400 hover:text-red-600 hover:bg-red-50" onClick={() => handleDelete(tax.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </DemoTablePanel>

      {isModalOpen && (
      <SimpleModal onClose={closeModal} title={editingId ? tt("common.edit", "Edit") : tt("taxmgmt.add_new", "Add New Tax Code")}>
        <div className="space-y-4 pt-4">
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-500 font-bold">{tt("common.country", "Country")}</Label>
            <select 
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
              value={form.countryName}
              onChange={e => setForm({...form, countryName: e.target.value})}
            >
              <option value="">{tt("common.select_country", "Select Country...")}</option>
              {countries.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-500 font-bold">{tt("taxmgmt.tax_name", "Tax Name")}</Label>
            <Input placeholder={tt("taxmgmt.tax_name_ph", "e.g. VAT, GST, BRT")} value={form.taxName} onChange={e => setForm({...form, taxName: e.target.value})} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-500 font-bold">{tt("taxmgmt.percentage", "Percentage (%)")}</Label>
            <Input type="number" step="0.01" placeholder={tt("taxmgmt.percentage_ph", "e.g. 5.0")} value={form.taxPct} onChange={e => setForm({...form, taxPct: e.target.value})} />
          </div>
          
          <div className="pt-4 flex justify-end gap-2 border-t mt-6">
            <Button variant="outline" onClick={closeModal}>{tt("common.cancel", "Cancel")}</Button>
            <Button onClick={handleAddTax} className="font-bold">{tt("taxmgmt.save", "Save Tax Code")}</Button>
          </div>
        </div>
      </SimpleModal>
      )}
    </div>
  );
}

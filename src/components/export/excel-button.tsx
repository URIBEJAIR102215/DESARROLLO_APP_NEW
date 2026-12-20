"use client";

import { FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getRol } from "@/lib/auth/session";
import { todayISO } from "@/lib/dates/dates";
import { buildSheets, downloadExcel, excelFileName, loadExportData } from "@/lib/export/excel";

/**
 * Botón "Descargar Excel". Sin animalId exporta toda la finca; con
 * animalId, solo la ficha de ese animal. Funciona sin internet.
 */
export function ExcelButton({ animalId, animalName }: { animalId?: string; animalName?: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const sheets = buildSheets(await loadExportData(), animalId, getRol() === "dueno");
      await downloadExcel(sheets, excelFileName(todayISO(), animalName));
      setMsg("Listo. Revisa tus descargas.");
    } catch (e) {
      setMsg(e instanceof Error ? `No se pudo crear el Excel: ${e.message}` : "No se pudo crear el Excel");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Button variant="secundario" Icon={FileSpreadsheet} onClick={() => void run()} disabled={busy}>
        {busy ? "Creando Excel…" : animalId ? "Descargar Excel de este animal" : "Descargar Excel"}
      </Button>
      {msg && (
        <p role="status" className="text-base">
          {msg}
        </p>
      )}
    </div>
  );
}

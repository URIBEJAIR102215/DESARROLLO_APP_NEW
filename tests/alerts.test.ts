import { describe, expect, it } from "vitest";
import { activeWithdrawals, buildAlerts, classifyDue } from "@/lib/alerts/alerts";
import type { Animal, HealthRecord, ReproductiveEvent } from "@/lib/db/types";

const base = { created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };
const animal = (id: string, name: string, status: Animal["status"] = "activo"): Animal => ({
  ...base, id, name, category: "vaca", origin: "inventario", status,
});
const health = (p: Partial<HealthRecord> & Pick<HealthRecord, "id" | "animal_id" | "event_date">): HealthRecord => ({
  ...base, category: "desparasitacion", product_name: "Ivermectina", ...p,
});

describe("semáforo", () => {
  const today = "2026-12-13";
  it("rojo si vence hoy o ya venció, amarillo dentro de 7 días, verde después", () => {
    expect(classifyDue("2026-12-13", today)).toBe("rojo");
    expect(classifyDue("2026-12-01", today)).toBe("rojo");
    expect(classifyDue("2026-12-20", today)).toBe("amarillo");
    expect(classifyDue("2026-12-21", today)).toBe("verde");
  });

  it("solo cuenta el registro más reciente por animal y categoría", () => {
    const alerts = buildAlerts(
      [animal("a", "Luna")],
      [
        health({ id: "h1", animal_id: "a", event_date: "2026-09-13", next_due_date: "2026-12-13" }),
        health({ id: "h2", animal_id: "a", event_date: "2026-12-12", next_due_date: "2027-03-12" }),
      ],
      [],
      today,
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ source_id: "h2", level: "verde", animal_name: "Luna" });
  });

  it("ignora animales vendidos y ordena urgentes primero", () => {
    const alerts = buildAlerts(
      [animal("a", "Luna"), animal("b", "Canela"), animal("c", "Vendida", "vendido")],
      [
        health({ id: "1", animal_id: "a", event_date: "2026-11-01", next_due_date: "2026-12-18" }),
        health({ id: "2", animal_id: "b", event_date: "2026-11-01", next_due_date: "2026-12-10", category: "vacunacion" }),
        health({ id: "3", animal_id: "c", event_date: "2026-11-01", next_due_date: "2026-12-01" }),
      ],
      [],
      today,
    );
    expect(alerts.map((a) => a.animal_name)).toEqual(["Canela", "Luna"]);
    expect(alerts[0]).toMatchObject({ label: "Vacunación: Ivermectina", product: "Ivermectina" });
  });

  it("parto estimado mientras no se registre el parto", () => {
    const repro: ReproductiveEvent[] = [
      { ...base, id: "r1", animal_id: "a", event_type: "confirmacion_gestacion", event_date: "2026-05-01", estimated_birth_date: "2027-02-16" },
    ];
    expect(buildAlerts([animal("a", "Luna")], [], repro, today)[0]).toMatchObject({ kind: "parto", level: "verde", priority: false });
    repro.push({ ...base, id: "r2", animal_id: "a", event_type: "parto", event_date: "2026-12-12" });
    expect(buildAlerts([animal("a", "Luna")], [], repro, today)).toHaveLength(0);
  });

  it("vaca por parir (15 días o menos): máxima prioridad, antes que cualquier urgente", () => {
    const repro: ReproductiveEvent[] = [
      { ...base, id: "r1", animal_id: "b", event_type: "servicio_inseminacion", event_date: "2026-03-10", estimated_birth_date: "2026-12-27" },
    ];
    const alerts = buildAlerts(
      [animal("a", "Luna"), animal("b", "Canela")],
      [health({ id: "h", animal_id: "a", event_date: "2026-11-01", next_due_date: "2026-12-01" })],
      repro,
      today,
    );
    expect(alerts.map((a) => a.animal_name)).toEqual(["Canela", "Luna"]);
    expect(alerts[0]).toMatchObject({ kind: "parto", level: "rojo", priority: true, label: "Por parir: vigílala" });
    // 16 días antes todavía no es prioridad
    expect(buildAlerts([animal("b", "Canela")], [], repro, "2026-12-11")[0].priority).toBe(false);
  });

  it("2.ª dosis: la alerta dice que toca la vitamina", () => {
    const [a] = buildAlerts(
      [animal("a", "Luna")],
      [health({ id: "h", animal_id: "a", event_date: "2026-12-10", next_due_date: "2026-12-17", next_category: "vitaminas" })],
      [],
      today,
    );
    expect(a).toMatchObject({ category: "vitaminas", label: "Vitaminas (2.ª dosis)", level: "amarillo" });
  });

  it("tiempo de retiro vigente", () => {
    const r = health({ id: "x", animal_id: "a", event_date: "2026-12-10", withdrawal_days_milk: 5, withdrawal_days_meat: 2 });
    const [w] = activeWithdrawals([r], today);
    expect(w.milkUntil).toBe("2026-12-15");
    expect(w.meatUntil).toBeNull();
  });
});

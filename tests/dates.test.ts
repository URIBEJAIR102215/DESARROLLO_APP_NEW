import { describe, expect, it } from "vitest";
import { addToISODate, daysBetween, defaultEventDate, formatAge, formatDateEC, toLocalISODate } from "@/lib/dates/dates";
import { toValidDate } from "@/lib/images/exif";

describe("fechas", () => {
  it("botones rápidos del próximo control", () => {
    expect(addToISODate("2026-12-13", { days: 30 })).toBe("2027-01-12");
    expect(addToISODate("2026-12-13", { months: 3 })).toBe("2027-03-13");
    expect(addToISODate("2026-12-13", { months: 6 })).toBe("2027-06-13");
    expect(addToISODate("2026-12-13", { years: 1 })).toBe("2027-12-13");
    expect(addToISODate("2027-01-31", { months: 1 })).toBe("2027-02-28");
  });
  it("formato ecuatoriano", () => {
    expect(formatDateEC("2026-12-13")).toBe("13/12/2026");
  });
  it("días entre fechas", () => {
    expect(daysBetween("2026-12-13", "2026-12-20")).toBe(7);
    expect(daysBetween("2026-12-13", "2026-12-10")).toBe(-3);
  });
  it("edad calculada", () => {
    expect(formatAge("2024-09-13", "2026-12-13")).toBe("2 años 3 meses");
    expect(formatAge("2026-12-01", "2026-12-13")).toBe("12 días");
    expect(formatAge(null)).toBe("Edad desconocida");
  });
  it("la fecha por defecto usa el EXIF si existe", () => {
    expect(defaultEventDate(new Date(2026, 10, 2, 9, 0))).toBe("2026-11-02");
    expect(defaultEventDate(null)).toBe(toLocalISODate(new Date()));
  });
  it("EXIF: acepta texto de cámara y descarta fechas absurdas", () => {
    expect(toValidDate("2026:11:02 09:15:00")?.getMonth()).toBe(10);
    expect(toValidDate("1970:01:01 00:00:00")).toBeNull();
    expect(toValidDate("basura")).toBeNull();
  });
});

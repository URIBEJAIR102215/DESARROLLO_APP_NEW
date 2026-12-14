/**
 * Siluetas guía semitransparentes (vista lateral y trasera) para encuadrar
 * al animal. Se dibujan encima de la cámara.
 */
export function SideSilhouette({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 300" className={className} aria-hidden fill="none" stroke="white" strokeWidth="4" strokeDasharray="10 8">
      {/* cuerpo */}
      <path d="M70 120 Q80 85 130 88 L290 82 Q330 80 338 110 L342 170 Q340 190 320 192 L300 194 L298 250 M282 194 L280 250 M120 196 L118 250 M100 196 L98 250 M90 196 Q66 190 66 160 Z" />
      {/* cabeza */}
      <path d="M70 120 Q52 112 40 128 L30 160 Q28 172 40 172 L60 168 Q70 160 72 140" />
      {/* cola */}
      <path d="M338 110 Q352 140 348 190" />
      {/* vara de referencia sugerida en el suelo */}
      <path d="M60 268 L240 268" stroke="#e0a800" strokeDasharray="0" strokeWidth="6" />
    </svg>
  );
}

export function RearSilhouette({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 300" className={className} aria-hidden fill="none" stroke="white" strokeWidth="4" strokeDasharray="10 8">
      <path d="M90 70 Q150 50 210 70 Q232 110 228 170 Q224 200 205 205 L200 262 M178 205 L176 262 M122 205 L124 262 M100 205 L95 262 M95 205 Q76 200 72 170 Q68 110 90 70 Z" />
      <path d="M150 60 L150 150" />
      <path d="M70 278 L230 278" stroke="#e0a800" strokeDasharray="0" strokeWidth="6" />
    </svg>
  );
}

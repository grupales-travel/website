"use client";

import { useState } from "react";
import { PassengerPax } from "@/types/operations";
import { Copy, Check, Printer, Unlink, Edit } from "lucide-react";

interface RoomGroupRow {
  key: string;
  roomIndex: number;
  roomCode: string;
  isBoldType: boolean;
  occupants: PassengerPax[];
  canUnpair: boolean;
}

interface Props {
  passengers: PassengerPax[];
  onUnpair?: (paxId: string) => void;
  onEditPax?: (pax: PassengerPax) => void;
}

function getRoomShortCode(roomType?: string): { code: string; bold: boolean } {
  switch (roomType) {
    case "single":
      return { code: "SGL", bold: false };
    case "doble_matrimonial":
      return { code: "DBL MAT", bold: true };
    case "doble_twin":
      return { code: "DBL TWIN", bold: false };
    case "doble_compartir":
      return { code: "DBL COMP", bold: false };
    case "triple":
      return { code: "TPL", bold: true };
    default:
      return { code: "DBL", bold: false };
  }
}

export function buildRoomGroups(passengers: PassengerPax[]): RoomGroupRow[] {
  const groups: RoomGroupRow[] = [];
  const visited = new Set<string>();
  let roomCounter = 1;

  // 1. Singles primero (orden limpio igual que la planilla)
  const singles = passengers.filter((p) => p.roomType === "single");
  for (const p of singles) {
    visited.add(p.id);
    groups.push({
      key: `sgl-${p.id}`,
      roomIndex: roomCounter++,
      roomCode: "SGL",
      isBoldType: false,
      occupants: [p],
      canUnpair: false,
    });
  }

  // 2. Habitaciones Dobles (Matrimonial, Twin, Compartir) emparejadas o pendientes
  const doubles = passengers.filter(
    (p) =>
      p.roomType === "doble_matrimonial" ||
      p.roomType === "doble_twin" ||
      p.roomType === "doble_compartir"
  );

  for (const p of doubles) {
    if (visited.has(p.id)) continue;
    visited.add(p.id);

    const occupants: PassengerPax[] = [p];
    if (p.roomPartnerId) {
      const partner = doubles.find((other) => other.id === p.roomPartnerId && !visited.has(other.id));
      if (partner) {
        visited.add(partner.id);
        occupants.push(partner);
      }
    }

    const { code, bold } = getRoomShortCode(p.roomType);
    groups.push({
      key: `dbl-${p.id}`,
      roomIndex: roomCounter++,
      roomCode: code,
      isBoldType: bold,
      occupants,
      canUnpair: occupants.length > 1 || Boolean(p.roomPartnerId),
    });
  }

  // 3. Habitaciones Triples agrupadas por roomGroupId / roomNumber / partner
  const triples = passengers.filter((p) => p.roomType === "triple");
  const tripleBuckets = new Map<string, PassengerPax[]>();

  for (const p of triples) {
    if (visited.has(p.id)) continue;
    visited.add(p.id);
    const tKey =
      p.roomGroupId ||
      (p.roomNumber?.trim()
        ? `num:${p.roomNumber.trim().toLowerCase()}`
        : p.roomPartnerId
        ? [p.id, p.roomPartnerId].sort().join("_")
        : p.id);
    if (!tripleBuckets.has(tKey)) tripleBuckets.set(tKey, []);
    tripleBuckets.get(tKey)!.push(p);
  }

  for (const [tKey, occupants] of tripleBuckets.entries()) {
    groups.push({
      key: `tpl-${tKey}`,
      roomIndex: roomCounter++,
      roomCode: "TPL",
      isBoldType: true,
      occupants,
      canUnpair: false,
    });
  }

  return groups;
}

export default function RoomingTable({ passengers, onUnpair, onEditPax }: Props) {
  const [copied, setCopied] = useState(false);
  const groups = buildRoomGroups(passengers);

  // Construir filas planas para copiar/mostrar con N° PAX secuencial
  let paxCounter = 0;
  const flatRows = groups.flatMap((g) =>
    g.occupants.map((occ, occIdx) => {
      paxCounter += 1;
      const obsParts: string[] = [];
      if (occ.roomSeekingPartner && !occ.roomPartnerId) obsParts.push("Busca acompañante");
      if (occ.medicalNotes) obsParts.push(occ.medicalNotes);
      if (occ.internalNotes && !occ.internalNotes.startsWith("Reserva conjunta")) {
        obsParts.push(occ.internalNotes);
      }
      return {
        paxNum: paxCounter,
        group: g,
        isFirstInRoom: occIdx === 0,
        pax: occ,
        observations: obsParts.join(" · "),
      };
    })
  );

  const handleCopySheets = () => {
    const header = "N°PAX\tN° HAB\tTIPO HAB\tAPELLIDO\tNOMBRE\tDNI\tFECHA NAC\tOBSERVACIONES\n";
    const body = flatRows
      .map(
        (r) =>
          `${r.paxNum}\t${r.isFirstInRoom ? r.group.roomIndex : ""}\t${
            r.isFirstInRoom ? r.group.roomCode : ""
          }\t${r.pax.lastName}\t${r.pax.firstName}\t${
            r.pax.documentNumber || r.pax.passportNumber || ""
          }\t${r.pax.birthDate || ""}\t${r.observations}`
      )
      .join("\n");
    navigator.clipboard.writeText(header + body);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  return (
    <div className="space-y-3">
      {/* Barra de acciones */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-white/60">
          Planilla unificada: <strong className="text-white">{groups.length}</strong> habitaciones ·{" "}
          <strong className="text-white">{flatRows.length}</strong> pasajeros
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopySheets}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#ba8728] hover:bg-[#c59b3f] text-white text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "¡Copiado para Sheets!" : "Copiar para Google Sheets"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
          >
            <Printer size={14} />
            Imprimir
          </button>
        </div>
      </div>

      {/* Tabla estilo Google Sheets (mismas columnas y celdas combinadas por habitación) */}
      <div className="overflow-x-auto rounded-xl border border-white/20 bg-white text-slate-900 shadow-sm">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-200 text-slate-900 font-black uppercase text-[11px] tracking-wider">
              <th className="border border-slate-400 px-2.5 py-2 text-center w-14">N°PAX</th>
              <th className="border border-slate-400 px-2.5 py-2 text-center w-16">N° HAB</th>
              <th className="border border-slate-400 px-2.5 py-2 text-center w-24">TIPO HAB</th>
              <th className="border border-slate-400 px-3 py-2 text-left">APELLIDO</th>
              <th className="border border-slate-400 px-3 py-2 text-left">NOMBRE</th>
              <th className="border border-slate-400 px-3 py-2 text-center">DNI / DOC</th>
              <th className="border border-slate-400 px-3 py-2 text-center">FECHA NAC</th>
              <th className="border border-slate-400 px-3 py-2 text-left">OBSERVACIONES</th>
              {(onEditPax || onUnpair) && (
                <th className="border border-slate-400 px-2 py-2 text-center w-16 print:hidden">ACC.</th>
              )}
            </tr>
          </thead>
          <tbody>
            {flatRows.length > 0 ? (
              flatRows.map((row) => {
                const span = row.group.occupants.length;
                return (
                  <tr key={row.pax.id} className="hover:bg-amber-50/60 transition-colors">
                    <td className="border border-slate-300 px-2.5 py-1.5 text-center font-semibold text-slate-700">
                      {row.paxNum}
                    </td>

                    {row.isFirstInRoom && (
                      <td
                        rowSpan={span}
                        className="border border-slate-300 px-2.5 py-1.5 text-center font-bold text-slate-900 bg-slate-50 align-middle"
                      >
                        {row.group.roomIndex}
                      </td>
                    )}

                    {row.isFirstInRoom && (
                      <td
                        rowSpan={span}
                        className={`border border-slate-300 px-2.5 py-1.5 text-center align-middle bg-slate-50 ${
                          row.group.isBoldType ? "font-black text-slate-950" : "font-semibold text-slate-800"
                        }`}
                      >
                        {row.group.roomCode}
                      </td>
                    )}

                    <td className="border border-slate-300 px-3 py-1.5 font-bold uppercase text-slate-900">
                      {row.pax.lastName}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 uppercase text-slate-800">
                      {row.pax.firstName}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-center font-mono text-slate-800">
                      {row.pax.documentNumber || row.pax.passportNumber || "-"}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-center font-mono text-slate-700">
                      {row.pax.birthDate || "-"}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-slate-700">
                      {row.observations || (
                        row.pax.roomNumber ? (
                          <span className="text-slate-400">{row.pax.roomNumber}</span>
                        ) : (
                          ""
                        )
                      )}
                    </td>

                    {(onEditPax || onUnpair) && (
                      <td className="border border-slate-300 px-2 py-1.5 text-center print:hidden">
                        <div className="flex items-center justify-center gap-1">
                          {onEditPax && (
                            <button
                              type="button"
                              onClick={() => onEditPax(row.pax)}
                              className="p-1 rounded hover:bg-slate-200 text-slate-600"
                              title="Editar pasajero"
                            >
                              <Edit size={13} />
                            </button>
                          )}
                          {row.isFirstInRoom && row.group.canUnpair && onUnpair && (
                            <button
                              type="button"
                              onClick={() => onUnpair(row.pax.id)}
                              className="p-1 rounded hover:bg-red-100 text-red-600"
                              title="Desvincular habitación"
                            >
                              <Unlink size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={9} className="py-8 text-center text-slate-400">
                  No hay pasajeros cargados en esta salida.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

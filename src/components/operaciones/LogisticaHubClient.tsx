"use client";

import { useState } from "react";
import { DepartureGroup, DepartureLogisticsConfig, OperatorUser, PassengerPax } from "@/types/operations";
import {
  Bus,
  Compass,
  BedDouble,
  PlaneTakeoff,
  Printer,
  Copy,
  CheckCircle2,
  Save,
  DollarSign,
  SlidersHorizontal,
  Check,
  X,
} from "lucide-react";

interface Props {
  user: OperatorUser | null;
  initialDepartures: DepartureGroup[];
  initialPassengers: PassengerPax[];
}

const DEFAULT_CONFIG: DepartureLogisticsConfig = {
  currency: "ARS",
  busInboundCompany: "",
  busInboundDateTime: "",
  busInboundDetails: "Subida San Luis / Villa Mercedes",
  busInboundPrice: 0,
  busOutboundCompany: "",
  busOutboundDateTime: "",
  busOutboundDetails: "Regreso a Villa Mercedes / San Luis",
  busOutboundPrice: 0,
  hotelPreName: "Hotel en Buenos Aires (Pre)",
  hotelPreDate: "",
  hotelPrePrice: 0,
  hotelPostName: "Hotel en Buenos Aires (Post)",
  hotelPostDate: "",
  hotelPostPrice: 0,
  transferOutDetails: "Hotel -> Ezeiza",
  transferOutPrice: 0,
  transferInDetails: "Ezeiza -> Hotel",
  transferInPrice: 0,
};

function formatMoney(amount: number, currency: "ARS" | "USD" = "ARS"): string {
  if (!amount) return "-";
  const prefix = currency === "USD" ? "USD " : "$ ";
  return `${prefix}${amount.toLocaleString("es-AR")}`;
}

export default function LogisticaHubClient({
  user,
  initialDepartures,
  initialPassengers,
}: Props) {
  const [departures, setDepartures] = useState<DepartureGroup[]>(initialDepartures);
  const [passengers, setPassengers] = useState<PassengerPax[]>(initialPassengers);
  const [selectedDepId, setSelectedDepId] = useState<string>(initialDepartures[0]?.id || "");
  const [copiedNotification, setCopiedNotification] = useState<string | null>(null);
  const [showConfig, setShowConfig] = useState<boolean>(true);
  const [savingConfig, setSavingConfig] = useState<boolean>(false);
  const [savingPaxId, setSavingPaxId] = useState<string | null>(null);

  const activeDep = departures.find((d) => d.id === selectedDepId) || departures[0];
  const cfg: DepartureLogisticsConfig = {
    ...DEFAULT_CONFIG,
    ...(activeDep?.logisticsConfig || {}),
  };
  const currency = cfg.currency || "ARS";

  const [configDraft, setConfigDraft] = useState<DepartureLogisticsConfig>(cfg);

  const handleSelectDeparture = (depId: string) => {
    setSelectedDepId(depId);
    const nextDep = departures.find((d) => d.id === depId);
    setConfigDraft({
      ...DEFAULT_CONFIG,
      ...(nextDep?.logisticsConfig || {}),
    });
  };

  const depPax = passengers.filter((p) => p.departureId === activeDep?.id);

  // Calcular precio efectivo de un servicio para un pasajero (permite override individual o toma el valor configurado de la salida)
  const getServicePrice = (
    enabled: boolean | undefined,
    paxPrice: number | undefined,
    defaultPrice: number | undefined
  ): number => {
    if (!enabled) return 0;
    if (typeof paxPrice === "number" && paxPrice > 0) return paxPrice;
    return Number(defaultPrice || 0);
  };

  const saveConfig = async () => {
    if (!activeDep) return;
    setSavingConfig(true);
    try {
      const updatedDep: DepartureGroup = {
        ...activeDep,
        logisticsConfig: configDraft,
        updatedAt: new Date().toISOString(),
      };
      const token = typeof window !== "undefined" ? localStorage.getItem("operaciones_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/operaciones/salidas", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify(updatedDep),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "No se pudo guardar la configuración.");
      }

      const saved = await res.json();
      setDepartures((prev) => prev.map((d) => (d.id === saved.id ? saved : d)));
      setCopiedNotification("¡Valores y detalles de servicios internos guardados!");
      setTimeout(() => setCopiedNotification(null), 3500);
    } catch (err: any) {
      alert(err?.message || "Error al guardar la configuración logística.");
    } finally {
      setSavingConfig(false);
    }
  };

  const updatePaxLogistics = async (pax: PassengerPax, patch: Partial<PassengerPax>) => {
    const updated: PassengerPax = {
      ...pax,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    setSavingPaxId(pax.id);
    setPassengers((prev) => prev.map((p) => (p.id === pax.id ? updated : p)));

    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("operaciones_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/operaciones/pasajeros", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify(updated),
      });
      if (!res.ok) throw new Error("Error guardando pasajero");
    } catch {
      // Revertir en caso de error
      setPassengers((prev) => prev.map((p) => (p.id === pax.id ? pax : p)));
      alert("No se pudo guardar el cambio del pasajero.");
    } finally {
      setSavingPaxId(null);
    }
  };

  // Totales por servicio
  const busInboundPax = depPax.filter((p) => p.busInbound);
  const busOutboundPax = depPax.filter((p) => p.busOutbound);
  const hotelPrePax = depPax.filter((p) => p.hotelPre);
  const hotelPostPax = depPax.filter((p) => p.hotelPost);
  const transferOutPax = depPax.filter((p) => p.transferAirportOut);
  const transferInPax = depPax.filter((p) => p.transferAirportIn);

  const totalBusIn = depPax.reduce((s, p) => s + getServicePrice(p.busInbound, p.busInboundPrice, cfg.busInboundPrice), 0);
  const totalBusOut = depPax.reduce((s, p) => s + getServicePrice(p.busOutbound, p.busOutboundPrice, cfg.busOutboundPrice), 0);
  const totalHotelPre = depPax.reduce((s, p) => s + getServicePrice(p.hotelPre, p.hotelPrePrice, cfg.hotelPrePrice), 0);
  const totalHotelPost = depPax.reduce((s, p) => s + getServicePrice(p.hotelPost, p.hotelPostPrice, cfg.hotelPostPrice), 0);
  const totalTrfOut = depPax.reduce((s, p) => s + getServicePrice(p.transferAirportOut, p.transferAirportOutPrice, cfg.transferOutPrice), 0);
  const totalTrfIn = depPax.reduce((s, p) => s + getServicePrice(p.transferAirportIn, p.transferAirportInPrice, cfg.transferInPrice), 0);
  const grandTotal = totalBusIn + totalBusOut + totalHotelPre + totalHotelPost + totalTrfOut + totalTrfIn;

  const copyLogisticsExcel = () => {
    const header = [
      "PASAJERO",
      "SUBE EN",
      `BUS IDA (${cfg.busInboundCompany || "Bus"})`,
      `BUS VUELTA (${cfg.busOutboundCompany || "Bus"})`,
      `HOTEL PRE (${cfg.hotelPreName || "Hotel"})`,
      `HOTEL POST (${cfg.hotelPostName || "Hotel"})`,
      "TRF HOTEL->EZE",
      "TRF EZE->HOTEL",
      `TOTAL (${currency})`,
    ].join("\t");

    const rows = depPax.map((p) => {
      const pBusIn = getServicePrice(p.busInbound, p.busInboundPrice, cfg.busInboundPrice);
      const pBusOut = getServicePrice(p.busOutbound, p.busOutboundPrice, cfg.busOutboundPrice);
      const pHotPre = getServicePrice(p.hotelPre, p.hotelPrePrice, cfg.hotelPrePrice);
      const pHotPost = getServicePrice(p.hotelPost, p.hotelPostPrice, cfg.hotelPostPrice);
      const pTrfOut = getServicePrice(p.transferAirportOut, p.transferAirportOutPrice, cfg.transferOutPrice);
      const pTrfIn = getServicePrice(p.transferAirportIn, p.transferAirportInPrice, cfg.transferInPrice);
      const paxTotal = pBusIn + pBusOut + pHotPre + pHotPost + pTrfOut + pTrfIn;

      return [
        `${p.lastName}, ${p.firstName}`,
        p.busBoardingPoint || p.city || "-",
        p.busInbound ? `SI (${pBusIn || 0})` : "NO",
        p.busOutbound ? `SI (${pBusOut || 0})` : "NO",
        p.hotelPre ? `SI (${pHotPre || 0})` : "NO",
        p.hotelPost ? `SI (${pHotPost || 0})` : "NO",
        p.transferAirportOut ? `SI (${pTrfOut || 0})` : "NO",
        p.transferAirportIn ? `SI (${pTrfIn || 0})` : "NO",
        paxTotal,
      ].join("\t");
    });

    navigator.clipboard.writeText(`${header}\n${rows.join("\n")}`);
    setCopiedNotification("¡Planilla de servicios internos copiada para pegar en Excel / Google Sheets!");
    setTimeout(() => setCopiedNotification(null), 3500);
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Bus size={16} className="text-[#ba8728]" />
            <span className="text-xs font-bold uppercase tracking-widest text-[#dfb44f]">
              Servicios Internos, Precios y Planilla por Pasajero
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase text-white tracking-tight">
            Logística Pre/Post &amp; Valores
          </h1>
          <p className="text-white/60 text-xs sm:text-sm mt-0.5">
            Configurá empresas, horarios, valores y marcá en 1 clic quién contrata cada servicio por separado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
          >
            <SlidersHorizontal size={15} />
            {showConfig ? "Ocultar Precios/Empresas" : "Configurar Precios/Empresas"}
          </button>

          <button
            onClick={copyLogisticsExcel}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#ba8728] via-[#c59b3f] to-[#ba8728] hover:opacity-95 text-white font-black text-xs uppercase tracking-wider transition-all shadow-md shadow-[#ba8728]/20 cursor-pointer"
          >
            <Copy size={15} />
            Copiar Planilla Excel
          </button>

          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
          >
            <Printer size={15} />
            Imprimir
          </button>
        </div>
      </div>

      {copiedNotification && (
        <div className="p-3.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-xs font-bold flex items-center gap-2 animate-fade-in-up">
          <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
          <span>{copiedNotification}</span>
        </div>
      )}

      {/* Selector de Salida */}
      <div className="bg-[#1f242c] p-4 rounded-2xl border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <label className="text-xs font-bold uppercase tracking-wider text-[#dfb44f] flex items-center gap-2">
          <Compass size={16} className="text-[#ba8728]" />
          Seleccionar Salida Grupal (Ordenadas por Fecha):
        </label>
        <select
          value={selectedDepId}
          onChange={(e) => handleSelectDeparture(e.target.value)}
          className="bg-[#14181d] border border-white/15 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#ba8728] w-full sm:w-auto"
        >
          {departures.map((d) => (
            <option key={d.id} value={d.id}>
              {d.departureDate} — {d.title}
            </option>
          ))}
        </select>
      </div>

      {/* PANEL 1: CONFIGURACIÓN DE SERVICIOS, EMPRESAS, HORARIOS Y VALORES */}
      {showConfig && activeDep && (
        <div className="bg-[#1f242c] p-5 rounded-2xl border border-white/10 space-y-5 shadow-sm print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div>
              <h2 className="text-sm font-black uppercase text-[#dfb44f] tracking-wider flex items-center gap-2">
                <DollarSign size={16} />
                Detalle de Servicios Internos y Valores — {activeDep.title}
              </h2>
              <p className="text-[11px] text-white/50 mt-0.5">
                Cargá empresa, fecha/hora de salida (San Luis / Villa Mercedes), hotel y tarifas individuales. (Retiro / Hotel se resuelve aparte).
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={configDraft.currency || "ARS"}
                onChange={(e) =>
                  setConfigDraft((prev) => ({ ...prev, currency: e.target.value as "ARS" | "USD" }))
                }
                className="bg-[#14181d] border border-white/15 rounded-xl px-3 py-2 text-xs font-bold text-white"
              >
                <option value="ARS">Pesos (ARS $)</option>
                <option value="USD">Dólares (USD)</option>
              </select>

              <button
                type="button"
                onClick={saveConfig}
                disabled={savingConfig}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#ba8728] hover:bg-[#c59b3f] text-white text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                <Save size={14} />
                {savingConfig ? "Guardando..." : "Guardar Servicios"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Tarjeta Bus Ida / Vuelta */}
            <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3">
              <h3 className="text-xs font-black uppercase text-white flex items-center gap-1.5">
                <Bus size={15} className="text-[#dfb44f]" />
                1. Bus Ida &amp; Vuelta (SL / VM ↔ Bs As)
              </h3>

              <div className="space-y-2 pt-1 border-t border-white/5">
                <p className="text-[10px] font-black uppercase text-[#dfb44f]">Tramo IDA</p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Empresa (ej: Blanca Paloma)"
                    value={configDraft.busInboundCompany || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, busInboundCompany: e.target.value })}
                    className="bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="text"
                    placeholder="Fecha y hora (ej: 23/01 21:00)"
                    value={configDraft.busInboundDateTime || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, busInboundDateTime: e.target.value })}
                    className="bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Detalle / Paradas"
                    value={configDraft.busInboundDetails || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, busInboundDetails: e.target.value })}
                    className="col-span-2 bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    placeholder="Valor $"
                    value={configDraft.busInboundPrice || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, busInboundPrice: Number(e.target.value) || 0 })}
                    className="bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-white/5">
                <p className="text-[10px] font-black uppercase text-[#dfb44f]">Tramo VUELTA</p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Empresa Bus Vuelta"
                    value={configDraft.busOutboundCompany || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, busOutboundCompany: e.target.value })}
                    className="bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="text"
                    placeholder="Fecha y hora regreso"
                    value={configDraft.busOutboundDateTime || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, busOutboundDateTime: e.target.value })}
                    className="bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Detalle / Paradas"
                    value={configDraft.busOutboundDetails || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, busOutboundDetails: e.target.value })}
                    className="col-span-2 bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    placeholder="Valor $"
                    value={configDraft.busOutboundPrice || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, busOutboundPrice: Number(e.target.value) || 0 })}
                    className="bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold"
                  />
                </div>
              </div>
            </div>

            {/* Tarjeta Hotelería Pre / Post */}
            <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3">
              <h3 className="text-xs font-black uppercase text-white flex items-center gap-1.5">
                <BedDouble size={15} className="text-[#dfb44f]" />
                2. Hotel en Buenos Aires (Pre / Post)
              </h3>

              <div className="space-y-2 pt-1 border-t border-white/5">
                <p className="text-[10px] font-black uppercase text-[#dfb44f]">Hotel PRE-Circuito (Día / Noche)</p>
                <input
                  type="text"
                  placeholder="Nombre del Hotel Pre (ej: Sheraton Libertador)"
                  value={configDraft.hotelPreName || ""}
                  onChange={(e) => setConfigDraft({ ...configDraft, hotelPreName: e.target.value })}
                  className="w-full bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Fecha / Modalidad (ej: 23/01 Noche)"
                    value={configDraft.hotelPreDate || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, hotelPreDate: e.target.value })}
                    className="col-span-2 bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    placeholder="Valor $"
                    value={configDraft.hotelPrePrice || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, hotelPrePrice: Number(e.target.value) || 0 })}
                    className="bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-white/5">
                <p className="text-[10px] font-black uppercase text-[#dfb44f]">Hotel POST-Circuito (Día / Noche)</p>
                <input
                  type="text"
                  placeholder="Nombre del Hotel Post"
                  value={configDraft.hotelPostName || ""}
                  onChange={(e) => setConfigDraft({ ...configDraft, hotelPostName: e.target.value })}
                  className="w-full bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Fecha / Modalidad"
                    value={configDraft.hotelPostDate || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, hotelPostDate: e.target.value })}
                    className="col-span-2 bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    placeholder="Valor $"
                    value={configDraft.hotelPostPrice || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, hotelPostPrice: Number(e.target.value) || 0 })}
                    className="bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold"
                  />
                </div>
              </div>
            </div>

            {/* Tarjeta Traslados Hotel <-> Ezeiza */}
            <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3">
              <h3 className="text-xs font-black uppercase text-white flex items-center gap-1.5">
                <PlaneTakeoff size={15} className="text-[#dfb44f]" />
                3. Traslados Hotel ↔ Ezeiza
              </h3>

              <div className="space-y-2 pt-1 border-t border-white/5">
                <p className="text-[10px] font-black uppercase text-[#dfb44f]">Transfer OUT (Hotel → Ezeiza)</p>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Empresa / Horario pickup"
                    value={configDraft.transferOutDetails || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, transferOutDetails: e.target.value })}
                    className="col-span-2 bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    placeholder="Valor $"
                    value={configDraft.transferOutPrice || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, transferOutPrice: Number(e.target.value) || 0 })}
                    className="bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-white/5">
                <p className="text-[10px] font-black uppercase text-[#dfb44f]">Transfer IN (Ezeiza → Hotel)</p>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Empresa / Horario arribo"
                    value={configDraft.transferInDetails || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, transferInDetails: e.target.value })}
                    className="col-span-2 bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    placeholder="Valor $"
                    value={configDraft.transferInPrice || ""}
                    onChange={(e) => setConfigDraft({ ...configDraft, transferInPrice: Number(e.target.value) || 0 })}
                    className="bg-[#1b2027] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold"
                  />
                </div>
              </div>

              <p className="text-[10px] text-white/40 pt-1 leading-snug">
                Nota: El tramo corto Retiro ↔ Hotel se coordina aparte (ej: Uber compartido entre pasajeros).
              </p>
            </div>
          </div>
        </div>
      )}

      {/* PANEL 2: PLANILLA RESUMEN TIPO EXCEL POR PASAJERO (QUIÉN CONTRATA QUÉ) */}
      <div className="bg-[#1f242c] p-5 rounded-2xl border border-white/10 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black uppercase text-white tracking-wide">
              Planilla de Servicios Contratados por Pasajero ({depPax.length} pax)
            </h2>
            <p className="text-xs text-white/50">
              Hacé clic en cada casillero para activar o desactivar servicios individuales por pasajero. Se guarda automáticamente.
            </p>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-[#ba8728]/20 border border-[#ba8728]/40 text-xs font-black text-[#dfb44f]">
            Total Servicios Salida: {formatMoney(grandTotal, currency)}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-white/15">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#14181d] text-white/70 uppercase text-[10px] tracking-wider border-b border-white/10 font-bold">
                <th className="py-3 px-3">#</th>
                <th className="py-3 px-3">Pasajero</th>
                <th className="py-3 px-3">Sube en</th>
                <th className="py-3 px-2.5 text-center">
                  Bus Ida
                  <span className="block text-[9px] text-[#dfb44f] font-normal">
                    {cfg.busInboundPrice ? formatMoney(cfg.busInboundPrice, currency) : cfg.busInboundCompany || "-"}
                  </span>
                </th>
                <th className="py-3 px-2.5 text-center">
                  Bus Vuelta
                  <span className="block text-[9px] text-[#dfb44f] font-normal">
                    {cfg.busOutboundPrice ? formatMoney(cfg.busOutboundPrice, currency) : cfg.busOutboundCompany || "-"}
                  </span>
                </th>
                <th className="py-3 px-2.5 text-center">
                  Hotel Pre
                  <span className="block text-[9px] text-[#dfb44f] font-normal">
                    {cfg.hotelPrePrice ? formatMoney(cfg.hotelPrePrice, currency) : cfg.hotelPreDate || "-"}
                  </span>
                </th>
                <th className="py-3 px-2.5 text-center">
                  Hotel Post
                  <span className="block text-[9px] text-[#dfb44f] font-normal">
                    {cfg.hotelPostPrice ? formatMoney(cfg.hotelPostPrice, currency) : cfg.hotelPostDate || "-"}
                  </span>
                </th>
                <th className="py-3 px-2.5 text-center">
                  Trf Hotel→EZE
                  <span className="block text-[9px] text-[#dfb44f] font-normal">
                    {cfg.transferOutPrice ? formatMoney(cfg.transferOutPrice, currency) : "-"}
                  </span>
                </th>
                <th className="py-3 px-2.5 text-center">
                  Trf EZE→Hotel
                  <span className="block text-[9px] text-[#dfb44f] font-normal">
                    {cfg.transferInPrice ? formatMoney(cfg.transferInPrice, currency) : "-"}
                  </span>
                </th>
                <th className="py-3 px-3 text-right">Total Pax</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {depPax.length > 0 ? (
                depPax.map((p, idx) => {
                  const pBusIn = getServicePrice(p.busInbound, p.busInboundPrice, cfg.busInboundPrice);
                  const pBusOut = getServicePrice(p.busOutbound, p.busOutboundPrice, cfg.busOutboundPrice);
                  const pHotPre = getServicePrice(p.hotelPre, p.hotelPrePrice, cfg.hotelPrePrice);
                  const pHotPost = getServicePrice(p.hotelPost, p.hotelPostPrice, cfg.hotelPostPrice);
                  const pTrfOut = getServicePrice(p.transferAirportOut, p.transferAirportOutPrice, cfg.transferOutPrice);
                  const pTrfIn = getServicePrice(p.transferAirportIn, p.transferAirportInPrice, cfg.transferInPrice);
                  const paxTotal = pBusIn + pBusOut + pHotPre + pHotPost + pTrfOut + pTrfIn;

                  const toggleCell = (
                    active: boolean | undefined,
                    onClick: () => void
                  ) => (
                    <button
                      type="button"
                      disabled={savingPaxId === p.id}
                      onClick={onClick}
                      className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border transition-all cursor-pointer ${
                        active
                          ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                          : "bg-white/5 border-white/10 text-white/40 hover:text-white/80"
                      }`}
                    >
                      {active ? <Check size={11} /> : <X size={11} />}
                      {active ? "SÍ" : "NO"}
                    </button>
                  );

                  return (
                    <tr key={p.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 px-3 text-white/40 font-bold">{idx + 1}</td>
                      <td className="py-2.5 px-3">
                        <p className="font-bold text-white">{p.lastName}, {p.firstName}</p>
                        <p className="text-[10px] text-white/50">{p.phone || p.city}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={p.busBoardingPoint || "San Luis"}
                          onChange={(e) =>
                            updatePaxLogistics(p, {
                              busBoardingPoint: e.target.value,
                              busInboundRoute: `${e.target.value} -> Buenos Aires`,
                              busOutboundRoute: `Buenos Aires -> ${e.target.value}`,
                            })
                          }
                          className="bg-[#14181d] border border-white/15 rounded-lg px-2 py-1 text-[11px] text-white"
                        >
                          <option value="San Luis">San Luis</option>
                          <option value="Villa Mercedes">Villa Mercedes</option>
                          <option value="Córdoba">Córdoba</option>
                          <option value="Por su cuenta">Por su cuenta</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        {toggleCell(p.busInbound, () =>
                          updatePaxLogistics(p, {
                            busInbound: !p.busInbound,
                            busInboundRoute: p.busInboundRoute || `${p.busBoardingPoint || "San Luis"} -> Buenos Aires`,
                          })
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        {toggleCell(p.busOutbound, () =>
                          updatePaxLogistics(p, {
                            busOutbound: !p.busOutbound,
                            busOutboundRoute: p.busOutboundRoute || `Buenos Aires -> ${p.busBoardingPoint || "San Luis"}`,
                          })
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        {toggleCell(p.hotelPre, () =>
                          updatePaxLogistics(p, {
                            hotelPre: !p.hotelPre,
                            hotelPreName: p.hotelPreName || cfg.hotelPreName || "Hotel Bs As (Pre)",
                          })
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        {toggleCell(p.hotelPost, () =>
                          updatePaxLogistics(p, {
                            hotelPost: !p.hotelPost,
                            hotelPostName: p.hotelPostName || cfg.hotelPostName || "Hotel Bs As (Post)",
                          })
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        {toggleCell(p.transferAirportOut, () =>
                          updatePaxLogistics(p, { transferAirportOut: !p.transferAirportOut })
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        {toggleCell(p.transferAirportIn, () =>
                          updatePaxLogistics(p, { transferAirportIn: !p.transferAirportIn })
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-black text-[#dfb44f]">
                        {formatMoney(paxTotal, currency)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-white/40">
                    No hay pasajeros cargados en esta salida.
                  </td>
                </tr>
              )}
            </tbody>
            {depPax.length > 0 && (
              <tfoot>
                <tr className="bg-[#14181d] border-t border-white/15 font-black text-xs">
                  <td colSpan={3} className="py-3 px-3 uppercase text-white/70">
                    Totales por Servicio
                  </td>
                  <td className="py-3 px-2.5 text-center text-[#dfb44f]">
                    {busInboundPax.length} pax
                    <span className="block text-[10px] text-white/60">{formatMoney(totalBusIn, currency)}</span>
                  </td>
                  <td className="py-3 px-2.5 text-center text-[#dfb44f]">
                    {busOutboundPax.length} pax
                    <span className="block text-[10px] text-white/60">{formatMoney(totalBusOut, currency)}</span>
                  </td>
                  <td className="py-3 px-2.5 text-center text-[#dfb44f]">
                    {hotelPrePax.length} pax
                    <span className="block text-[10px] text-white/60">{formatMoney(totalHotelPre, currency)}</span>
                  </td>
                  <td className="py-3 px-2.5 text-center text-[#dfb44f]">
                    {hotelPostPax.length} pax
                    <span className="block text-[10px] text-white/60">{formatMoney(totalHotelPost, currency)}</span>
                  </td>
                  <td className="py-3 px-2.5 text-center text-[#dfb44f]">
                    {transferOutPax.length} pax
                    <span className="block text-[10px] text-white/60">{formatMoney(totalTrfOut, currency)}</span>
                  </td>
                  <td className="py-3 px-2.5 text-center text-[#dfb44f]">
                    {transferInPax.length} pax
                    <span className="block text-[10px] text-white/60">{formatMoney(totalTrfIn, currency)}</span>
                  </td>
                  <td className="py-3 px-3 text-right text-emerald-300">
                    {formatMoney(grandTotal, currency)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}

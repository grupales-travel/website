"use client";

import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import { DESTINATIONS } from "@/data/destinations";
import { Destination } from "@/types";
import DestinationCard from "./DestinationCard";
import AdvancedFilter from "./AdvancedFilter";

// Meses en español → índice (0=enero)
const MONTH_ES: Record<string, number> = {
  ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5,
  jul: 6, ago: 7, sep: 8, oct: 9, nov: 10, dic: 11,
};

function parseDepartureDate(dateStr: string, year: number): Date {
  const match = dateStr.toLowerCase().match(/(\d{1,2})\s+([a-záéíóú]{3})/);
  if (match) {
    const day = parseInt(match[1]);
    const month = MONTH_ES[match[2].substring(0, 3)];
    if (month !== undefined) return new Date(year, month, day);
  }
  return new Date(year, 11, 31);
}

interface RegionFilterProps {
  limit?: number;
  /** pageMode: hero oscuro con título + filtro integrados. Usar en /salidas */
  pageMode?: boolean;
  destinations?: Destination[];
}

export default function RegionFilter({ limit, pageMode = false, destinations }: RegionFilterProps) {
  const [filters, setFilters] = useState({
    search: "",
    region: "",
    month: "",
    year: "",
  });

  const startOfToday = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const allDestinations = useMemo(() => {
    const source = destinations ?? DESTINATIONS;
    return source.filter((d) => {
      if (!d.active) return false;
      // Ocultar automáticamente salidas pasadas (ej. 2026 ya salidas) para priorizar las vigentes (2027+)
      const depDate = parseDepartureDate(d.departureDate, d.year);
      return depDate >= startOfToday || d.year > startOfToday.getFullYear();
    });
  }, [destinations, startOfToday]);

  const regions = useMemo(
    () => Array.from(new Set(allDestinations.map((d) => d.region))).sort(),
    [allDestinations]
  );
  const months = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
  ];
  const years = useMemo(
    () => Array.from(new Set(allDestinations.map((d) => d.year))).sort((a, b) => a - b),
    [allDestinations]
  );

  const filteredDestinations = useMemo(() => {
    let results = allDestinations.filter((d) => {
      const matchSearch = filters.search
        ? d.title.toLowerCase().includes(filters.search.toLowerCase())
        : true;
      const matchRegion = filters.region ? d.region === filters.region : true;
      const matchYear = filters.year ? d.year === parseInt(filters.year) : true;
      const matchMonth = filters.month
        ? d.departureDate.toLowerCase().includes(filters.month.toLowerCase().substring(0, 3))
        : true;
      return matchSearch && matchRegion && matchYear && matchMonth;
    });

    // If on homepage (not pageMode), completely exclude sold-out (agotado) departures.
    if (!pageMode) {
      results = results.filter((d) => d.badge !== "agotado");
    }

    // Sort:
    // 1. Prioritize non-sold-out (badge !== 'agotado') departures, pushing 'agotado' to the bottom.
    // 2. Within each group, sort chronologically by departure date ascending (closest date first).
    results = [...results].sort((a, b) => {
      const isAgotadoA = a.badge === "agotado";
      const isAgotadoB = b.badge === "agotado";

      if (isAgotadoA && !isAgotadoB) return 1;
      if (!isAgotadoA && isAgotadoB) return -1;

      const dateA = parseDepartureDate(a.departureDate, a.year);
      const dateB = parseDepartureDate(b.departureDate, b.year);
      return dateA.getTime() - dateB.getTime();
    });

    return results;
  }, [allDestinations, filters, pageMode]);

  const visibleDestinations = limit ? filteredDestinations.slice(0, limit) : filteredDestinations;

  const filterNode = (
    <AdvancedFilter
      onFilterChange={setFilters}
      regions={regions}
      months={months}
      years={years}
    />
  );

  if (pageMode) {
    return (
      <>
        {/* ── Hero oscuro — mismo header que Contacto ── */}
        <section className="relative pt-24 pb-10 px-6 bg-[#1f242c] overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_50%_100%,rgba(186,135,40,0.15),transparent)]" />
          <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-[#ba8728]/50 to-transparent" />

          <div className="max-w-4xl mx-auto relative z-10 text-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5 }}
              className="flex items-center justify-center gap-3 mb-4"
            >
              <div className="h-px w-10 bg-[#ba8728]" />
              <span className="text-[#ba8728] text-[10px] sm:text-xs font-bold uppercase tracking-[0.2em] sm:tracking-[0.3em]">
                {allDestinations.length} destinos confirmados
              </span>
              <div className="h-px w-10 bg-[#ba8728]" />
            </motion.div>

            <motion.h1
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="text-2xl sm:text-4xl md:text-5xl font-black uppercase leading-tight whitespace-nowrap text-white"
            >
              Salidas Grupales <span className="text-[#ba8728]">Acompañadas</span>
            </motion.h1>
          </div>
        </section>

        {/* Banner flotante — sin fondo */}
        <div className="relative z-10 flex justify-center -mt-3 sm:-mt-[18px] -mb-3 sm:-mb-[18px] px-6">
          <Image
            src="/iconos-beneficios.png"
            alt="Beneficios incluidos"
            width={220}
            height={40}
            className="h-6 sm:h-9 w-auto object-contain block"
            style={{ mixBlendMode: "multiply" }}
          />
        </div>

        {/* ── Filtro + Grid ── */}
        <section className="px-6 bg-white relative">
          <div className="max-w-7xl mx-auto pt-14 pb-16 md:pb-20">

            {/* Filtro — sobre fondo blanco, pills perfectamente visibles */}
            {filterNode}

            {/* Grid */}
            <motion.div
              className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-5 min-h-[300px]"
            >
              <AnimatePresence mode="popLayout">
                {visibleDestinations.length > 0 ? (
                  visibleDestinations.map((dest, i) => (
                    <DestinationCard key={dest.id} destination={dest} index={i} />
                  ))
                ) : (
                  <motion.div
                    key="no-results"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="col-span-full flex flex-col items-center justify-center py-20 opacity-60"
                  >
                    <p className="text-[#72500c] font-bold text-lg">No encontramos viajes con esos filtros.</p>
                    <p className="text-[#db5835] text-sm mt-2">Intenta cambiar los criterios de búsqueda.</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>

            {/* Contador */}
            <motion.p
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              className="text-center text-[#242930]/40 text-sm mt-10"
            >
              {filteredDestinations.length}{" "}
              {filteredDestinations.length === 1 ? "destino encontrado" : "destinos encontrados"}
            </motion.p>

          </div>
        </section>
      </>
    );
  }

  /* ─────────────────────────────────────────────────
     SECTION MODE: sección blanca (homepage)
  ───────────────────────────────────────────────── */
  return (
    <section className="py-12 md:py-16 lg:py-20 px-6 bg-white relative">
      <div className="max-w-7xl mx-auto">

        {/* Header */}
        <div className="text-center mb-6">
          <motion.div
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="flex items-center justify-center gap-3 mb-4"
          >
            <div className="h-px w-6 sm:w-10 bg-[#ba8728]" />
            <span className="text-[#ba8728] text-[10px] sm:text-sm font-bold uppercase tracking-[0.2em] sm:tracking-[0.3em]">
              Explorá por región
            </span>
            <div className="h-px w-6 sm:w-10 bg-[#ba8728]" />
          </motion.div>

          <motion.h2
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="text-3xl sm:text-5xl lg:text-6xl font-black uppercase leading-[0.87] whitespace-nowrap"
          >
            <span className="text-[#ba8728]">Todos nuestros destinos</span>
          </motion.h2>
        </div>

        {/* Filtro */}
        {filterNode}

        {/* Grid */}
        <motion.div
          layout
          className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-5 min-h-[300px]"
        >
          <AnimatePresence mode="popLayout">
            {visibleDestinations.length > 0 ? (
              visibleDestinations.map((dest, i) => (
                <DestinationCard key={dest.id} destination={dest} index={i} />
              ))
            ) : (
              <motion.div
                key="no-results"
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="col-span-full flex flex-col items-center justify-center py-20 opacity-60"
              >
                <p className="text-[#ba8728] font-bold text-lg">No encontramos viajes con esos filtros.</p>
                <p className="text-[#db5835] text-sm mt-2">Intenta cambiar los criterios de búsqueda.</p>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* Ver más */}
        {limit && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            className="flex justify-center mt-12"
          >
            <Link href="/salidas" className="group flex flex-col items-center gap-2">
              <span className="inline-flex items-center gap-3 px-8 py-4 btn-gold text-white rounded-full font-bold uppercase tracking-widest text-sm shadow-lg shadow-[#db5835]/20">
                Ver todas las salidas
              </span>
            </Link>
          </motion.div>
        )}

        {/* Contador (solo sin limit o sin resultados) */}
        {(!limit || filteredDestinations.length === 0) && (
          <motion.p
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            className="text-center text-[#242930]/40 text-sm mt-10"
          >
            {filteredDestinations.length}{" "}
            {filteredDestinations.length === 1 ? "destino encontrado" : "destinos encontrados"}
          </motion.p>
        )}
      </div>
    </section>
  );
}

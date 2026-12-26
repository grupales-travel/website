"use client";

import { useState } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import { ArrowRight, CheckCircle2, Sparkles, Sun, Waves, MapPin } from "lucide-react";
import { COMPANY } from "@/data/company";

export interface BeachDepartureItem {
  id: string;
  title: string;
  country: string;
  year: string;
  dateLabel: string;
  tagline: string;
  regimeBadge: string;
  departureCity: string;
  image: string;
  whatsappText: string;
}

const BEACH_DEPARTURES: BeachDepartureItem[] = [
  {
    id: "beach-maceio-2027",
    title: "MACEIÓ",
    country: "Brasil",
    year: "2027",
    dateLabel: "21 DE OCTUBRE",
    tagline: "10 DÍAS · 08 NOCHES · MEDIA PENSIÓN",
    regimeBadge: "MEDIA PENSIÓN",
    departureCity: "Salida desde Córdoba",
    image: "/beach/maceio-2027.jpg",
    whatsappText: "Hola! Quiero consultar por la salida grupal Grupales Beach a Maceió (21 al 30 Oct 2027).",
  },
  {
    id: "beach-punta-cana-2027",
    title: "PUNTA CANA",
    country: "Rep. Dominicana",
    year: "2027",
    dateLabel: "PRÓXIMAMENTE",
    tagline: "08 DÍAS · 07 NOCHES · CARIBE",
    regimeBadge: "ALL INCLUSIVE",
    departureCity: "Salida Grupal Acompañada",
    image: "/beach/punta-cana-2027.jpg",
    whatsappText: "Hola! Quiero recibir info de la salida grupal Grupales Beach a Punta Cana 2027.",
  },
  {
    id: "beach-bayahibe-2027",
    title: "BAYAHIBE",
    country: "Rep. Dominicana",
    year: "2027",
    dateLabel: "PRÓXIMAMENTE",
    tagline: "08 DÍAS · 07 NOCHES · MAR CARIBE",
    regimeBadge: "ALL INCLUSIVE",
    departureCity: "Salida Grupal Acompañada",
    image: "/beach/bayahibe-2027.jpg",
    whatsappText: "Hola! Quiero recibir info de la salida grupal Grupales Beach a Bayahibe 2027.",
  },
  {
    id: "beach-playa-del-carmen-2027",
    title: "PLAYA DEL CARMEN",
    country: "México",
    year: "2027",
    dateLabel: "PRÓXIMAMENTE",
    tagline: "08 DÍAS · 07 NOCHES · RIVIERA MAYA",
    regimeBadge: "ALL INCLUSIVE",
    departureCity: "Salida Grupal Acompañada",
    image: "/beach/playa-del-carmen-2027.jpg",
    whatsappText: "Hola! Quiero recibir info de la salida grupal Grupales Beach a Playa del Carmen 2027.",
  },
];

export default function GrupalesBeachSection() {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  return (
    <section className="relative py-16 sm:py-24 px-6 bg-gradient-to-b from-[#fdfaf4] via-[#eef9fb] to-[#fdfaf4] overflow-hidden">
      {/* Detalles sutiles de onda marina en el fondo */}
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#ba8728] via-[#0891b2] to-[#ba8728]" />
      <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#06b6d4]/10 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-[#ba8728]/10 blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto relative z-10">
        {/* Encabezado Grupales Beach */}
        <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-14">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#0891b2]/10 border border-[#0891b2]/30 text-[#0e7490] text-[11px] sm:text-xs font-black uppercase tracking-[0.22em] mb-4">
            <Sun size={14} className="text-[#ba8728]" />
            <span>Nueva Línea de Playa</span>
            <Waves size={14} className="text-[#0891b2]" />
          </div>

          <h2 className="text-3xl sm:text-5xl md:text-6xl font-black uppercase tracking-tight leading-none text-[#1a1f26]">
            GRUPALES{" "}
            <span className="bg-gradient-to-r from-[#0891b2] via-[#06b6d4] to-[#ba8728] bg-clip-text text-transparent">
              BEACH
            </span>
          </h2>

          <p className="mt-4 text-sm sm:text-base md:text-lg text-[#4a525d] font-medium max-w-2xl mx-auto leading-relaxed">
            Salidas grupales acompañadas a las mejores playas de Brasil y el Caribe, con la misma calidez, coordinación y habitación doble a compartir garantizada.
          </p>
        </div>

        {/* Grilla de 4 salidas Beach con el mismo formato editorial */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 md:gap-6">
          {BEACH_DEPARTURES.map((item, idx) => {
            const isHovered = hoveredId === item.id;
            const waBase = COMPANY.whatsapp.includes("?")
              ? `${COMPANY.whatsapp}&text=${encodeURIComponent(item.whatsappText)}`
              : `${COMPANY.whatsapp}?text=${encodeURIComponent(item.whatsappText)}`;

            return (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: idx * 0.08 }}
                onMouseEnter={() => setHoveredId(item.id)}
                onMouseLeave={() => setHoveredId(null)}
                className="h-full flex flex-col"
              >
                <a
                  href={waBase}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`group flex flex-col h-full bg-white rounded-2xl overflow-hidden transition-all duration-300 transform ${
                    isHovered
                      ? "border-2 border-[#0891b2] shadow-[0_16px_44px_rgba(8,145,178,0.22)] -translate-y-2"
                      : "border border-[#d8ecef] hover:border-[#0891b2] shadow-md hover:shadow-2xl hover:-translate-y-2"
                  }`}
                >
                  {/* 1. Imagen */}
                  <div className="relative aspect-[1/1] w-full overflow-hidden bg-[#0e7490]/20">
                    <Image
                      src={item.image}
                      alt={item.title}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                      unoptimized
                    />

                    {/* Viñeta superior sutil */}
                    <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/60 via-black/20 to-transparent pointer-events-none" />

                    {/* Badge Fecha */}
                    <div className="absolute top-3.5 left-3.5 z-10 flex flex-col items-start gap-1.5">
                      <span className="text-white font-extrabold text-xs sm:text-sm tracking-widest drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                        {item.year}
                      </span>
                      <span className="px-3 py-1 text-[10px] sm:text-xs font-black tracking-wider uppercase rounded-md shadow-lg text-white bg-gradient-to-r from-[#0891b2] via-[#06b6d4] to-[#0891b2] border border-white/25 whitespace-nowrap">
                        {item.dateLabel}
                      </span>
                    </div>

                    {/* Badge Régimen / País */}
                    <div className="absolute top-3.5 right-3.5 z-10 flex flex-col items-end gap-1">
                      <span className="px-2.5 py-1 text-[9px] sm:text-[10px] font-black uppercase tracking-wider rounded-md shadow-lg bg-white/95 text-[#0e7490] border border-[#0891b2]/30">
                        {item.regimeBadge}
                      </span>
                    </div>
                  </div>

                  {/* 2. Contenido Editorial */}
                  <div className="p-4 sm:p-5 flex flex-col justify-between flex-grow bg-white">
                    <div>
                      <p className="text-[9px] sm:text-[10px] font-black text-[#0891b2] uppercase tracking-[0.14em] mb-1.5 flex items-center gap-1.5 leading-tight">
                        <Sparkles size={13} className="text-[#ba8728] flex-shrink-0" />
                        <span>Habitación Doble a Compartir Garantizada</span>
                      </p>

                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#ba8728] mb-1">
                        <MapPin size={12} />
                        <span>{item.country}</span>
                      </div>

                      <h3
                        className={`text-xl sm:text-2xl font-black leading-tight tracking-tight uppercase mb-2 transition-colors duration-200 ${
                          isHovered ? "text-[#0891b2]" : "text-[#1a1f26] group-hover:text-[#0891b2]"
                        }`}
                      >
                        {item.title}
                      </h3>

                      <p className="text-xs sm:text-sm text-[#4a525d] font-semibold mb-3 tracking-wide">
                        {item.tagline}
                      </p>
                    </div>

                    {/* Fila inferior */}
                    <div className="flex items-center justify-between pt-3 border-t border-[#e6eef2] mt-2">
                      <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-black text-[#242930] uppercase tracking-wider">
                        <CheckCircle2 size={14} className="text-[#0891b2] flex-shrink-0" />
                        <span className="leading-tight">{item.departureCity}</span>
                      </div>

                      <div className="relative h-8 w-24 flex items-center justify-end flex-shrink-0 ml-2">
                        <Image
                          src="/logo-footer.png"
                          alt="Grupales Travel"
                          fill
                          className="object-contain object-right opacity-90 group-hover:opacity-100 transition-all duration-300"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 3. Barra de acción inferior */}
                  <div
                    className={`px-4 sm:px-5 py-3.5 flex items-center justify-between text-xs sm:text-sm font-black uppercase tracking-widest transition-all duration-300 border-t ${
                      isHovered
                        ? "bg-gradient-to-r from-[#0891b2] via-[#06b6d4] to-[#0891b2] text-white border-transparent shadow-md"
                        : "bg-gradient-to-r from-[#1f2937] via-[#2b394a] to-[#1f2937] text-[#f3f4f6] border-white/10"
                    }`}
                  >
                    <span className="leading-none flex items-center gap-2">
                      CONSULTAR SALIDA
                    </span>
                    <ArrowRight
                      size={16}
                      className="transform transition-transform duration-300 group-hover:translate-x-2 text-white"
                    />
                  </div>
                </a>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

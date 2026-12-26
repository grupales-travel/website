import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import GrupalesBeachSection from "@/components/home/GrupalesBeachSection";
import ContactCTA from "@/components/home/ContactCTA";
import { Beaker, ArrowLeft } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Grupales Beach (Maqueta de Prueba) | Grupales Travel",
  description: "Vista previa del apartado Grupales Beach: Maceió, Punta Cana, Bayahibe y Playa del Carmen.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function BeachPreviewPage() {
  return (
    <>
      {/* Banner flotante de maqueta de prueba */}
      <aside className="fixed top-24 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-3xl bg-[#0e7490]/95 backdrop-blur-md border border-cyan-300/40 text-white px-4 py-2.5 rounded-2xl shadow-2xl flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
        <div className="flex items-center gap-2 font-semibold">
          <Beaker size={16} className="text-cyan-200 shrink-0" />
          <span>
            Maqueta de Prueba: <strong>Grupales Beach</strong> (no visible aún en el menú público)
          </span>
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-[#0e7490] font-bold text-xs hover:bg-cyan-50 transition-colors"
        >
          <ArrowLeft size={13} />
          Volver a Home
        </Link>
      </aside>

      <Navbar />
      <main className="pt-20">
        <GrupalesBeachSection />
        <ContactCTA />
      </main>
      <Footer />
    </>
  );
}

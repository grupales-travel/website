"use client";

import { useState, useEffect, useRef } from "react";
import { DepartureGroup, OperatorUser, PassengerPax, RoomType, PaxDocumentCategory, PaxDocumentItem } from "@/types/operations";
import { extractDocumentData, ExtractedDocData } from "@/lib/documentReader";
import {
  X,
  Save,
  AlertTriangle,
  User,
  BedDouble,
  Bus,
  Phone,
  ShieldAlert,
  Check,
  FileText,
  Upload,
  ExternalLink,
  Trash2,
  Loader2,
  CheckCircle2,
  Paperclip,
  Users,
  ScanLine,
  Sparkles,
  Plus,
} from "lucide-react";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSave: (pax: PassengerPax, extraPassengers?: PassengerPax[]) => void;
  passenger: PassengerPax | null;
  departures: DepartureGroup[];
  allPassengers: PassengerPax[];
  currentUser: OperatorUser | null;
}

function createEmptyCompanionDraft(seedOffset = 1, defaultGender: "M" | "F" | "X" = "F"): Partial<PassengerPax> {
  return {
    id: `pax-${Date.now() + seedOffset}`,
    firstName: "",
    lastName: "",
    documentType: "Pasaporte",
    documentNumber: "",
    birthDate: "",
    gender: defaultGender,
    nationality: "Argentina",
    passportNumber: "",
    passportIssueDate: "",
    passportExpiryDate: "",
    phone: "",
    email: "",
    docDniUrl: "",
    docPassportUrl: "",
    documents: [],
  };
}

export default function PassengerModal({
  isOpen,
  onClose,
  onSave,
  passenger,
  departures,
  allPassengers,
  currentUser,
}: Props) {
  const [activeTab, setActiveTab] = useState<"personal" | "documentos" | "rooming" | "logistica" | "contacto">("personal");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [uploadingCategory, setUploadingCategory] = useState<string | null>(null);
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);
  const [ocrSuccessMsg, setOcrSuccessMsg] = useState<string | null>(null);

  // Carga conjunta de acompañantes (Pareja / Triple / Familia / Amigos)
  const [withCompanion, setWithCompanion] = useState(false);
  const [inheritLogistics, setInheritLogistics] = useState(true);
  const [companions, setCompanions] = useState<Partial<PassengerPax>[]>([]);

  // Referencias a inputs de archivos ocultos (Titular)
  const dniInputRef = useRef<HTMLInputElement>(null);
  const passportInputRef = useRef<HTMLInputElement>(null);
  const visaInputRef = useRef<HTMLInputElement>(null);
  const vaccineInputRef = useRef<HTMLInputElement>(null);
  const otherInputRef = useRef<HTMLInputElement>(null);

  // Estado del formulario
  const [formData, setFormData] = useState<Partial<PassengerPax>>({
    departureId: departures[0]?.id || "",
    firstName: "",
    lastName: "",
    documentType: "Pasaporte",
    documentNumber: "",
    birthDate: "",
    gender: "M",
    nationality: "Argentina",
    passportNumber: "",
    passportIssueDate: "",
    passportExpiryDate: "",
    phone: "",
    email: "",
    city: "",
    province: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    emergencyContactRelation: "",
    medicalNotes: "",
    hasUsaVisa: false,
    hasYellowFever: false,
    docsStatus: "incompleto",
    docAttachmentUrl: "",
    docDniUrl: "",
    docPassportUrl: "",
    docVisaUrl: "",
    docVaccineUrl: "",
    documents: [],
    roomType: "doble_compartir",
    roomNumber: "",
    roomPartnerId: "",
    roomSeekingPartner: true,
    busInbound: false,
    busInboundRoute: "San Luis -> Buenos Aires",
    busOutbound: false,
    busOutboundRoute: "Buenos Aires -> San Luis",
    hotelPre: false,
    hotelPreName: "Hotel Sheraton Libertador (Bs As)",
    transferAirportOut: false,
    transferAirportIn: false,
    internalNotes: "",
  });

  useEffect(() => {
    setOcrStatus(null);
    setOcrSuccessMsg(null);
    setWithCompanion(false);
    setError("");
    if (passenger) {
      setFormData({
        ...passenger,
        documents: passenger.documents || [],
      });
    } else {
      const ts = Date.now();
      setFormData({
        id: `pax-${ts}`,
        departureId: departures[0]?.id || "",
        firstName: "",
        lastName: "",
        documentType: "Pasaporte",
        documentNumber: "",
        birthDate: "",
        gender: "M",
        nationality: "Argentina",
        passportNumber: "",
        passportIssueDate: "",
        passportExpiryDate: "",
        phone: "",
        email: "",
        city: "",
        province: "",
        emergencyContactName: "",
        emergencyContactPhone: "",
        emergencyContactRelation: "",
        medicalNotes: "",
        hasUsaVisa: false,
        hasYellowFever: false,
        docsStatus: "incompleto",
        docAttachmentUrl: "",
        docDniUrl: "",
        docPassportUrl: "",
        docVisaUrl: "",
        docVaccineUrl: "",
        documents: [],
        roomType: "doble_compartir",
        roomNumber: "",
        roomPartnerId: "",
        roomSeekingPartner: true,
        busInbound: false,
        busInboundRoute: "San Luis -> Buenos Aires",
        busOutbound: false,
        busOutboundRoute: "Buenos Aires -> San Luis",
        hotelPre: false,
        hotelPreName: "Hotel Sheraton Libertador (Bs As)",
        transferAirportOut: false,
        transferAirportIn: false,
        internalNotes: "",
      });
      setCompanions([createEmptyCompanionDraft(1, "F")]);
    }
  }, [passenger, departures]);

  if (!isOpen) return null;

  // Pasajeros disponibles de la misma salida para emparejar (Doble Matrimonial, Twin, Compartir, Triple)
  const availablePartners = allPassengers.filter(
    (p) =>
      p.departureId === formData.departureId &&
      p.id !== formData.id &&
      (!p.roomPartnerId || p.roomPartnerId === formData.id)
  );

  // Alerta de vigencia de pasaporte (< 6 meses)
  const isPassportExpiringSoon = (expiryDateStr?: string) => {
    const val = expiryDateStr ?? formData.passportExpiryDate;
    if (!val) return false;
    const exp = new Date(val);
    const selectedDep = departures.find((d) => d.id === formData.departureId);
    const depDate = selectedDep?.departureDate ? new Date(selectedDep.departureDate) : new Date();
    depDate.setMonth(depDate.getMonth() + 6);
    return exp < depDate;
  };

  const handleChange = (field: keyof PassengerPax, value: any) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };

      // Si cambia el tipo de habitación
      if (field === "roomType") {
        if (value === "single") {
          next.roomSeekingPartner = false;
          next.roomPartnerId = undefined;
          next.roomPartnerName = undefined;
        } else if (value === "doble_compartir") {
          next.roomSeekingPartner = !next.roomPartnerId && !withCompanion;
        } else {
          // Doble matrimonial, doble twin o triple: conservar compañero si ya estaba elegido
          next.roomSeekingPartner = false;
        }
      }

      // Si selecciona un compañero
      if (field === "roomPartnerId") {
        if (value) {
          const partner = allPassengers.find((p) => p.id === value);
          next.roomPartnerName = partner ? `${partner.lastName}, ${partner.firstName}` : "";
          next.roomSeekingPartner = false;
          if (withCompanion) setWithCompanion(false);
        } else {
          next.roomPartnerName = "";
          next.roomSeekingPartner = next.roomType === "doble_compartir" && !withCompanion;
        }
      }

      return next;
    });

    // Si activa Triple dentro de carga conjunta y solo tenía 1 acompañante, agregar el 3º automáticamente
    if (field === "roomType" && value === "triple" && withCompanion && companions.length < 2) {
      setCompanions((prev) => {
        if (prev.length >= 2) return prev;
        return [...prev, createEmptyCompanionDraft(prev.length + 2, "M")];
      });
    }
  };

  const handleCompanionChange = (index: number, field: keyof PassengerPax, value: any) => {
    setCompanions((prev) =>
      prev.map((comp, idx) => (idx === index ? { ...comp, [field]: value } : comp))
    );
  };

  const handleAddCompanion = () => {
    setCompanions((prev) => [...prev, createEmptyCompanionDraft(prev.length + 2, "M")]);
  };

  const handleRemoveCompanion = (index: number) => {
    setCompanions((prev) => {
      const updated = prev.filter((_, idx) => idx !== index);
      if (updated.length === 0) {
        setWithCompanion(false);
        return [createEmptyCompanionDraft(1, "F")];
      }
      return updated;
    });
  };

  const handleToggleCompanion = (enabled: boolean) => {
    setWithCompanion(enabled);
    if (enabled) {
      const targetRoomType =
        formData.roomType === "single" ? "doble_matrimonial" : formData.roomType || "doble_matrimonial";
      setFormData((prev) => ({
        ...prev,
        roomPartnerId: undefined,
        roomPartnerName: undefined,
        roomSeekingPartner: false,
        roomType: targetRoomType,
      }));
      setCompanions((prev) => {
        if (targetRoomType === "triple" && prev.length < 2) {
          const base = prev.length > 0 ? prev : [createEmptyCompanionDraft(1, "F")];
          return [...base, createEmptyCompanionDraft(base.length + 2, "M")];
        }
        return prev.length > 0 ? prev : [createEmptyCompanionDraft(1, "F")];
      });
    } else {
      setFormData((prev) => ({
        ...prev,
        roomSeekingPartner: prev.roomType === "doble_compartir" && !prev.roomPartnerId,
      }));
    }
  };

  const mergeExtractedIntoFields = (
    prev: Partial<PassengerPax>,
    extracted: ExtractedDocData,
    forceOverwrite: boolean
  ): Partial<PassengerPax> => {
    const pick = (newVal: string | undefined, oldVal: string | undefined) => {
      if (!newVal) return oldVal || "";
      if (forceOverwrite || !oldVal) return newVal;
      return oldVal;
    };

    return {
      ...prev,
      documentType: extracted.documentType || prev.documentType || "Pasaporte",
      lastName: pick(extracted.lastName, prev.lastName),
      firstName: pick(extracted.firstName, prev.firstName),
      documentNumber: extracted.documentNumber
        ? forceOverwrite || !prev.documentNumber
          ? extracted.documentNumber
          : prev.documentNumber
        : prev.documentNumber || "",
      passportNumber: extracted.passportNumber
        ? forceOverwrite || !prev.passportNumber
          ? extracted.passportNumber
          : prev.passportNumber
        : prev.passportNumber || "",
      birthDate: pick(extracted.birthDate, prev.birthDate),
      passportIssueDate: pick(extracted.passportIssueDate, prev.passportIssueDate),
      passportExpiryDate: extracted.passportExpiryDate
        ? forceOverwrite || !prev.passportExpiryDate
          ? extracted.passportExpiryDate
          : prev.passportExpiryDate
        : prev.passportExpiryDate || "",
      gender: extracted.gender || prev.gender || "M",
      nationality: pick(extracted.nationality, prev.nationality),
    };
  };

  // Subida a la nube (R2) + lectura automática (OCR / PDF417 / MRZ / AI Vision) si es DNI o Pasaporte
  const handleUploadFile = async (
    category: PaxDocumentCategory,
    file: File,
    target: "primary" | number = "primary"
  ) => {
    if (!file) return;

    const isComp = typeof target === "number";
    const compIndex = isComp ? target : -1;
    const uploadKey = isComp ? `comp-${compIndex}-${category}` : category;
    const targetPaxId = isComp
      ? companions[compIndex]?.id || `pax-${Date.now() + compIndex + 1}`
      : formData.id || `pax-${Date.now()}`;

    try {
      setUploadingCategory(uploadKey);
      setError("");
      setOcrSuccessMsg(null);

      // Si es pasaporte o DNI, iniciar extracción automática en paralelo con la subida a R2
      const shouldExtract = category === "pasaporte" || category === "dni";
      if (shouldExtract) {
        setOcrStatus(
          isComp
            ? `Leyendo documento del ${compIndex + 2}º pasajero...`
            : "Leyendo datos del documento automáticamente..."
        );
      }

      const fd = new FormData();
      fd.append("file", file);
      fd.append("category", category);
      fd.append("paxId", targetPaxId);
      fd.append("name", file.name);

      const token = typeof window !== "undefined" ? localStorage.getItem("operaciones_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const uploadPromise = fetch("/api/operaciones/upload", {
        method: "POST",
        headers,
        credentials: "include",
        body: fd,
      }).then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Error al subir el archivo.");
        return data;
      });

      const extractPromise = shouldExtract
        ? extractDocumentData(file, category, (msg) => setOcrStatus(msg))
        : Promise.resolve(null);

      const [uploadData, extractRes] = await Promise.all([uploadPromise, extractPromise]);

      const newDoc: PaxDocumentItem = {
        id: `doc-${Date.now()}`,
        name: file.name,
        category,
        url: uploadData.url,
        size: file.size,
        uploadedAt: new Date().toISOString(),
        uploadedBy: currentUser?.name || "Operador",
      };

      const forceOverwrite = !passenger;

      if (isComp) {
        setCompanions((prev) =>
          prev.map((comp, idx) => {
            if (idx !== compIndex) return comp;
            let next: Partial<PassengerPax> = { ...comp };
            if (category === "dni") next.docDniUrl = uploadData.url;
            if (category === "pasaporte") next.docPassportUrl = uploadData.url;
            next.documents = [newDoc, ...(comp.documents || [])];
            next.docAttachmentUrl = next.docPassportUrl || next.docDniUrl || uploadData.url;
            if (extractRes?.ok && extractRes.data) {
              next = mergeExtractedIntoFields(next, extractRes.data, true);
            }
            return next;
          })
        );
      } else {
        setFormData((prev) => {
          let next: Partial<PassengerPax> = { ...prev };
          if (category === "dni") next.docDniUrl = uploadData.url;
          if (category === "pasaporte") next.docPassportUrl = uploadData.url;
          if (category === "visa") {
            next.docVisaUrl = uploadData.url;
            next.hasUsaVisa = true;
          }
          if (category === "vacuna") {
            next.docVaccineUrl = uploadData.url;
            next.hasYellowFever = true;
          }

          const existingDocs = prev.documents || [];
          next.documents = [newDoc, ...existingDocs];
          next.docAttachmentUrl = next.docPassportUrl || next.docDniUrl || uploadData.url;

          if (next.docsStatus === "incompleto" && (next.docPassportUrl || next.docDniUrl)) {
            next.docsStatus = "completo";
          }

          if (extractRes?.ok && extractRes.data) {
            next = mergeExtractedIntoFields(next, extractRes.data, forceOverwrite);
          }

          return next;
        });
      }

      if (shouldExtract) {
        if (extractRes?.ok && extractRes.data) {
          const who = isComp ? `del ${compIndex + 2}º Pasajero` : "del Pasajero Titular";
          setOcrSuccessMsg(
            `✓ Datos ${who} autocompletados mediante ${extractRes.sourceLabel}. Verificá que coincidan exactamente con el documento.`
          );
        } else if (extractRes?.message) {
          setOcrSuccessMsg(extractRes.message);
        }
      }
    } catch (err: any) {
      setError(err?.message || "Error al subir el documento a la nube.");
    } finally {
      setUploadingCategory(null);
      setOcrStatus(null);
    }
  };

  const handleRemoveDocSlot = (category: PaxDocumentCategory) => {
    setFormData((prev) => {
      const next = { ...prev };
      if (category === "dni") next.docDniUrl = "";
      if (category === "pasaporte") next.docPassportUrl = "";
      if (category === "visa") next.docVisaUrl = "";
      if (category === "vacuna") next.docVaccineUrl = "";
      return next;
    });
  };

  const handleRemoveDocumentItem = (docId: string) => {
    setFormData((prev) => ({
      ...prev,
      documents: (prev.documents || []).filter((d) => d.id !== docId),
    }));
  };

  // Contar documentos cargados
  const totalUploadedDocs =
    (formData.documents?.length || 0) +
    ([formData.docDniUrl, formData.docPassportUrl, formData.docVisaUrl, formData.docVaccineUrl].filter(Boolean).length > 0 && !formData.documents?.length ? 1 : 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!formData.firstName || !formData.lastName || !formData.departureId) {
      setError("Por favor completa los nombres, apellidos y la salida grupal.");
      return;
    }

    if (withCompanion) {
      const missingIdx = companions.findIndex((c) => !c.firstName?.trim() || !c.lastName?.trim());
      if (missingIdx >= 0) {
        setError(
          `Activaste la carga conjunta: por favor completá Apellido y Nombre del ${missingIdx + 2}º pasajero (o quitalo con el ícono de tacho).`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const ts = Date.now();
      const primaryId = formData.id || `pax-${ts}`;
      const primLastName = formData.lastName.trim().toUpperCase();
      const primFirstName = formData.firstName.trim().toUpperCase();

      const activeCompanions = withCompanion ? companions : [];
      const totalInGroup = 1 + activeCompanions.length;

      const resolvedRoomType: RoomType = withCompanion
        ? formData.roomType === "single"
          ? activeCompanions.length >= 2
            ? "triple"
            : "doble_matrimonial"
          : (formData.roomType || (activeCompanions.length >= 2 ? "triple" : "doble_matrimonial"))
        : (formData.roomType || "doble_compartir");

      const isMultiGroup = withCompanion && (activeCompanions.length >= 2 || resolvedRoomType === "triple");
      const sharedRoomGroupId = isMultiGroup ? formData.roomGroupId || `room-${ts}` : undefined;
      const sharedRoomNumber =
        formData.roomNumber?.trim() || (isMultiGroup ? `Triple ${primLastName}` : "");

      const compIds = activeCompanions.map((c, idx) => c.id || `pax-${ts + idx + 1}`);
      const firstCompLast = activeCompanions[0]?.lastName?.trim().toUpperCase() || "";
      const firstCompFirst = activeCompanions[0]?.firstName?.trim().toUpperCase() || "";

      const primaryPartnerName = withCompanion
        ? isMultiGroup
          ? `Grupo ${primLastName} (${totalInGroup} pax)`
          : `${firstCompLast}, ${firstCompFirst}`
        : (formData.roomPartnerName || undefined);

      const payload: PassengerPax = {
        id: primaryId,
        departureId: formData.departureId!,
        firstName: primFirstName,
        lastName: primLastName,
        documentType: formData.documentType || "Pasaporte",
        documentNumber: formData.documentNumber?.trim() || "",
        birthDate: formData.birthDate || "",
        gender: formData.gender || "M",
        nationality: formData.nationality || "Argentina",
        passportNumber: formData.passportNumber?.trim().toUpperCase(),
        passportIssueDate: formData.passportIssueDate || "",
        passportExpiryDate: formData.passportExpiryDate || "",
        phone: formData.phone || "",
        email: formData.email || "",
        city: formData.city || "",
        province: formData.province || "",
        emergencyContactName: formData.emergencyContactName || "",
        emergencyContactPhone: formData.emergencyContactPhone || "",
        emergencyContactRelation: formData.emergencyContactRelation || "",
        medicalNotes: formData.medicalNotes || "",
        hasUsaVisa: Boolean(formData.hasUsaVisa),
        usaVisaExpiry: formData.usaVisaExpiry || "",
        hasYellowFever: Boolean(formData.hasYellowFever),
        docsStatus: isPassportExpiringSoon(formData.passportExpiryDate)
          ? "pasaporte_por_vencer"
          : (formData.docPassportUrl || formData.docDniUrl || formData.passportNumber)
          ? "completo"
          : "incompleto",
        docAttachmentUrl: formData.docAttachmentUrl || formData.docPassportUrl || formData.docDniUrl || "",
        docDniUrl: formData.docDniUrl || "",
        docPassportUrl: formData.docPassportUrl || "",
        docVisaUrl: formData.docVisaUrl || "",
        docVaccineUrl: formData.docVaccineUrl || "",
        documents: formData.documents || [],
        roomType: resolvedRoomType,
        roomNumber: sharedRoomNumber,
        roomGroupId: sharedRoomGroupId || formData.roomGroupId,
        roomPartnerId: withCompanion ? compIds[0] : (formData.roomPartnerId || undefined),
        roomPartnerName: primaryPartnerName,
        roomSeekingPartner: withCompanion
          ? false
          : resolvedRoomType === "doble_compartir" && !formData.roomPartnerId,
        busInbound: Boolean(formData.busInbound),
        busInboundRoute: formData.busInboundRoute || "",
        busOutbound: Boolean(formData.busOutbound),
        busOutboundRoute: formData.busOutboundRoute || "",
        hotelPre: Boolean(formData.hotelPre),
        hotelPreName: formData.hotelPreName || "",
        transferAirportOut: Boolean(formData.transferAirportOut),
        transferAirportIn: Boolean(formData.transferAirportIn),
        internalNotes: formData.internalNotes || "",
        createdBy: formData.createdBy || currentUser?.name || "Operaciones",
        createdAt: formData.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const token = typeof window !== "undefined" ? localStorage.getItem("operaciones_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res1 = await fetch("/api/operaciones/pasajeros", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify(payload),
      });

      if (!res1.ok) {
        const errData = await res1.json().catch(() => ({}));
        throw new Error(errData.error || "Error al guardar pasajero");
      }

      const savedPrimary = (await res1.json()) as PassengerPax;
      const savedCompanions: PassengerPax[] = [];

      // Guardar secuencialmente cada acompañante cargado en la reserva
      for (let i = 0; i < activeCompanions.length; i++) {
        const comp = activeCompanions[i];
        const compId = compIds[i];
        const cLast = comp.lastName?.trim().toUpperCase() || "";
        const cFirst = comp.firstName?.trim().toUpperCase() || "";

        const companionPayload: PassengerPax = {
          id: compId,
          departureId: formData.departureId!,
          firstName: cFirst,
          lastName: cLast,
          documentType: comp.documentType || "Pasaporte",
          documentNumber: comp.documentNumber?.trim() || "",
          birthDate: comp.birthDate || "",
          gender: comp.gender || "F",
          nationality: comp.nationality || "Argentina",
          passportNumber: comp.passportNumber?.trim().toUpperCase(),
          passportIssueDate: comp.passportIssueDate || "",
          passportExpiryDate: comp.passportExpiryDate || "",
          phone: comp.phone || (inheritLogistics ? formData.phone || "" : ""),
          email: comp.email || "",
          city: inheritLogistics ? formData.city || "" : "",
          province: inheritLogistics ? formData.province || "" : "",
          emergencyContactName: inheritLogistics ? formData.emergencyContactName || "" : "",
          emergencyContactPhone: inheritLogistics ? formData.emergencyContactPhone || "" : "",
          emergencyContactRelation: inheritLogistics ? formData.emergencyContactRelation || "" : "",
          medicalNotes: "",
          hasUsaVisa: false,
          usaVisaExpiry: "",
          hasYellowFever: false,
          docsStatus: isPassportExpiringSoon(comp.passportExpiryDate)
            ? "pasaporte_por_vencer"
            : (comp.docPassportUrl || comp.docDniUrl || comp.passportNumber)
            ? "completo"
            : "incompleto",
          docAttachmentUrl: comp.docAttachmentUrl || comp.docPassportUrl || comp.docDniUrl || "",
          docDniUrl: comp.docDniUrl || "",
          docPassportUrl: comp.docPassportUrl || "",
          docVisaUrl: "",
          docVaccineUrl: "",
          documents: comp.documents || [],
          roomType: resolvedRoomType,
          roomNumber: sharedRoomNumber,
          roomGroupId: sharedRoomGroupId,
          roomPartnerId: primaryId,
          roomPartnerName: isMultiGroup
            ? `Grupo ${primLastName} (${totalInGroup} pax)`
            : `${primLastName}, ${primFirstName}`,
          roomSeekingPartner: false,
          busInbound: inheritLogistics ? Boolean(formData.busInbound) : false,
          busInboundRoute: inheritLogistics ? formData.busInboundRoute || "" : "",
          busOutbound: inheritLogistics ? Boolean(formData.busOutbound) : false,
          busOutboundRoute: inheritLogistics ? formData.busOutboundRoute || "" : "",
          hotelPre: inheritLogistics ? Boolean(formData.hotelPre) : false,
          hotelPreName: inheritLogistics ? formData.hotelPreName || "" : "",
          transferAirportOut: inheritLogistics ? Boolean(formData.transferAirportOut) : false,
          transferAirportIn: inheritLogistics ? Boolean(formData.transferAirportIn) : false,
          internalNotes: `Reserva conjunta junto a ${primLastName}, ${primFirstName}`,
          createdBy: currentUser?.name || "Operaciones",
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        const resComp = await fetch("/api/operaciones/pasajeros", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify(companionPayload),
        });

        if (!resComp.ok) {
          const errComp = await resComp.json().catch(() => ({}));
          throw new Error(
            errComp.error || `Se guardó el titular, pero falló al guardar el ${i + 2}º pasajero`
          );
        }

        const savedComp = (await resComp.json()) as PassengerPax;
        savedCompanions.push(savedComp);
      }

      onSave(savedPrimary, savedCompanions.length > 0 ? savedCompanions : undefined);
    } catch (err: any) {
      setError(err.message || "Error al conectar con la base de datos");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-[#1b2027] border border-white/15 rounded-3xl shadow-2xl overflow-hidden my-6 flex flex-col max-h-[92vh]">
        
        {/* Cabecera del Modal */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#222832]/80">
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-[#dfb44f]">
              Ficha Operativa de Pasajero
            </span>
            <h2 className="text-lg font-black uppercase text-white tracking-tight">
              {passenger ? `Editar: ${passenger.lastName}, ${passenger.firstName}` : "Cargar Nuevo Pasajero"}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Pestañas de Navegación del Formulario */}
        <div className="flex border-b border-white/10 bg-[#171b21] px-4 gap-2 overflow-x-auto text-xs font-bold uppercase tracking-wider">
          <button
            type="button"
            onClick={() => setActiveTab("personal")}
            className={`py-3 px-3.5 border-b-2 flex items-center gap-2 transition-all ${
              activeTab === "personal"
                ? "border-[#ba8728] text-[#dfb44f]"
                : "border-transparent text-white/50 hover:text-white"
            }`}
          >
            <User size={15} />
            Datos & Pasaporte
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("documentos")}
            className={`py-3 px-3.5 border-b-2 flex items-center gap-2 transition-all ${
              activeTab === "documentos"
                ? "border-[#ba8728] text-[#dfb44f]"
                : "border-transparent text-white/50 hover:text-white"
            }`}
          >
            <FileText size={15} />
            Documentación Nube
            {totalUploadedDocs > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-[#ba8728] text-white">
                {totalUploadedDocs}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("rooming")}
            className={`py-3 px-3.5 border-b-2 flex items-center gap-2 transition-all ${
              activeTab === "rooming"
                ? "border-[#ba8728] text-[#dfb44f]"
                : "border-transparent text-white/50 hover:text-white"
            }`}
          >
            <BedDouble size={15} />
            Rooming & Habitación
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("logistica")}
            className={`py-3 px-3.5 border-b-2 flex items-center gap-2 transition-all ${
              activeTab === "logistica"
                ? "border-[#ba8728] text-[#dfb44f]"
                : "border-transparent text-white/50 hover:text-white"
            }`}
          >
            <Bus size={15} />
            Servicios Pre/Post
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("contacto")}
            className={`py-3 px-3.5 border-b-2 flex items-center gap-2 transition-all ${
              activeTab === "contacto"
                ? "border-[#ba8728] text-[#dfb44f]"
                : "border-transparent text-white/50 hover:text-white"
            }`}
          >
            <Phone size={15} />
            Contacto & Salud
          </button>
        </div>

        {/* Alertas de Error / Lectura OCR */}
        {error && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-red-500/20 border border-red-500/40 text-red-200 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle size={16} className="text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {ocrStatus && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-[#ba8728]/20 border border-[#ba8728]/50 text-[#dfb44f] text-xs font-bold flex items-center gap-2.5">
            <Loader2 size={16} className="animate-spin shrink-0" />
            <span>{ocrStatus}</span>
          </div>
        )}

        {ocrSuccessMsg && !ocrStatus && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-emerald-400 shrink-0" />
              <span>{ocrSuccessMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setOcrSuccessMsg(null)}
              className="text-emerald-300/70 hover:text-white"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Cuerpo del Formulario */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto flex-1 space-y-6">
          {/* Inputs de archivos ocultos montados siempre para poder dispararlos desde cualquier pestaña */}
          <input
            ref={dniInputRef}
            type="file"
            accept=".pdf,image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUploadFile("dni", file, "primary");
              e.target.value = "";
            }}
          />
          <input
            ref={passportInputRef}
            type="file"
            accept=".pdf,image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUploadFile("pasaporte", file, "primary");
              e.target.value = "";
            }}
          />
          <input
            ref={vaccineInputRef}
            type="file"
            accept=".pdf,image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUploadFile("vacuna", file, "primary");
              e.target.value = "";
            }}
          />
          <input
            ref={visaInputRef}
            type="file"
            accept=".pdf,image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUploadFile("visa", file, "primary");
              e.target.value = "";
            }}
          />
          <input
            ref={otherInputRef}
            type="file"
            accept=".pdf,image/*,.doc,.docx"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUploadFile("otro", file, "primary");
              e.target.value = "";
            }}
          />

          {/* ═══════════ PESTAÑA 1: DATOS PERSONALES & PASAPORTE ═══════════ */}
          {activeTab === "personal" && (
            <div className="space-y-5">
              {/* Banner Lectura Automática OCR / Código DNI */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-r from-[#ba8728]/15 via-[#14181d] to-[#14181d] border border-[#ba8728]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#ba8728]/20 text-[#dfb44f] flex items-center justify-center shrink-0 mt-0.5">
                    <ScanLine size={17} />
                  </div>
                  <div>
                    <p className="text-xs font-black uppercase tracking-wider text-[#dfb44f] flex items-center gap-1.5">
                      Autocompletar desde Foto del Pasaporte o DNI
                    </p>
                    <p className="text-[11px] text-white/60 leading-snug">
                      Subí la foto del pasaporte o DNI: lo guardamos en la nube y completamos nombres, documento, nacimiento y vencimiento automáticamente.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => passportInputRef.current?.click()}
                    disabled={!!uploadingCategory}
                    className="px-3 py-2 rounded-xl bg-[#ba8728] hover:bg-[#c59b3f] text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <ScanLine size={13} />
                    Leer Pasaporte
                  </button>
                  <button
                    type="button"
                    onClick={() => dniInputRef.current?.click()}
                    disabled={!!uploadingCategory}
                    className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all border border-white/15 cursor-pointer disabled:opacity-50"
                  >
                    <ScanLine size={13} />
                    Leer DNI
                  </button>
                </div>
              </div>

              {/* Salida Grupal */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#dfb44f] mb-1.5">
                  Salida Grupal Asignada *
                </label>
                <select
                  value={formData.departureId}
                  onChange={(e) => handleChange("departureId", e.target.value)}
                  className="w-full bg-[#14181d] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#ba8728]"
                >
                  {departures.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} ({d.departureDate}) — Coord: {d.coordinator}
                    </option>
                  ))}
                </select>
              </div>

              {/* Selector Rápido de Cantidad de Pasajeros en la Reserva (1, 2, 3 Triple/Familia, 4+ Grupo) */}
              <div className="p-3.5 rounded-2xl bg-[#14181d] border border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#dfb44f] flex items-center gap-1.5">
                    <Users size={14} />
                    {passenger
                      ? "Agregar más integrantes a esta misma habitación / familia"
                      : "¿Cuántos pasajeros cargás juntos en esta reserva?"}
                  </span>
                  {withCompanion && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#ba8728]/25 text-[#dfb44f]">
                      {1 + companions.length} en esta carga
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleCompanion(false)}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      !withCompanion
                        ? "bg-[#ba8728] border-[#ba8728] text-white"
                        : "bg-[#1b2027] border-white/10 text-white/70 hover:border-white/30"
                    }`}
                  >
                    {passenger ? "Solo editar este pax" : "1 Pasajero"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWithCompanion(true);
                      setFormData((prev) => ({
                        ...prev,
                        roomType:
                          prev.roomType === "doble_twin" || prev.roomType === "doble_compartir"
                            ? prev.roomType
                            : "doble_matrimonial",
                        roomSeekingPartner: false,
                      }));
                      setCompanions((prev) =>
                        prev.length === 1 ? prev : [prev[0] || createEmptyCompanionDraft(1, "F")]
                      );
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      withCompanion && companions.length === 1
                        ? "bg-[#ba8728] border-[#ba8728] text-white"
                        : "bg-[#1b2027] border-white/10 text-white/70 hover:border-white/30"
                    }`}
                  >
                    {passenger ? "+1 Acompañante" : "2 Pax (Doble)"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWithCompanion(true);
                      setFormData((prev) => ({
                        ...prev,
                        roomType: "triple",
                        roomSeekingPartner: false,
                      }));
                      setCompanions((prev) => {
                        const c1 = prev[0] || createEmptyCompanionDraft(1, "F");
                        const c2 = prev[1] || createEmptyCompanionDraft(2, "M");
                        return [c1, c2];
                      });
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      withCompanion && companions.length === 2
                        ? "bg-[#ba8728] border-[#ba8728] text-white"
                        : "bg-[#1b2027] border-white/10 text-white/70 hover:border-white/30"
                    }`}
                  >
                    {passenger ? "+2 (Completar Triple)" : "3 Pax (Triple / Familia)"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWithCompanion(true);
                      setFormData((prev) => ({
                        ...prev,
                        roomType: prev.roomType === "single" ? "triple" : prev.roomType || "triple",
                        roomSeekingPartner: false,
                      }));
                      setCompanions((prev) => {
                        const base = prev.length > 0 ? prev : [createEmptyCompanionDraft(1, "F")];
                        return base.length < 3
                          ? [
                              ...base,
                              ...Array.from({ length: 3 - base.length }, (_, k) =>
                                createEmptyCompanionDraft(base.length + k + 2, "M")
                              ),
                            ]
                          : [...base, createEmptyCompanionDraft(base.length + 2, "M")];
                      });
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      withCompanion && companions.length >= 3
                        ? "bg-[#ba8728] border-[#ba8728] text-white"
                        : "bg-[#1b2027] border-white/10 text-white/70 hover:border-white/30"
                    }`}
                  >
                    + 4 o más (Grupo)
                  </button>
                </div>
              </div>

              {/* Nombres y Apellidos */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Apellidos (Exacto según Documento) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="GÓMEZ"
                    value={formData.lastName}
                    onChange={(e) => handleChange("lastName", e.target.value)}
                    className="w-full bg-[#14181d] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white uppercase placeholder:text-white/30 focus:outline-none focus:border-[#ba8728]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Nombres (Exacto según Documento) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="CARLOS ALBERTO"
                    value={formData.firstName}
                    onChange={(e) => handleChange("firstName", e.target.value)}
                    className="w-full bg-[#14181d] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white uppercase placeholder:text-white/30 focus:outline-none focus:border-[#ba8728]"
                  />
                </div>
              </div>

              {/* Documento, Fecha Nacimiento, Género */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Tipo de Doc.
                  </label>
                  <select
                    value={formData.documentType}
                    onChange={(e) => handleChange("documentType", e.target.value)}
                    className="w-full bg-[#14181d] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#ba8728]"
                  >
                    <option value="Pasaporte">Pasaporte</option>
                    <option value="DNI">DNI (Mercosur)</option>
                    <option value="Cedula">Cédula</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-white/70">
                      Nº Documento / DNI
                    </label>
                    {formData.docDniUrl && (
                      <a
                        href={formData.docDniUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[10px] text-emerald-400 hover:underline flex items-center gap-0.5"
                      >
                        <Check size={10} /> Ver DNI
                      </a>
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder="12.345.678"
                    value={formData.documentNumber}
                    onChange={(e) => handleChange("documentNumber", e.target.value)}
                    className="w-full bg-[#14181d] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#ba8728]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    F. Nacimiento (DD/MM/AAAA)
                  </label>
                  <input
                    type="text"
                    placeholder="15/06/1965"
                    value={formData.birthDate}
                    onChange={(e) => handleChange("birthDate", e.target.value)}
                    className="w-full bg-[#14181d] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#ba8728]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Género
                  </label>
                  <select
                    value={formData.gender}
                    onChange={(e) => handleChange("gender", e.target.value)}
                    className="w-full bg-[#14181d] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#ba8728]"
                  >
                    <option value="M">Masculino (M)</option>
                    <option value="F">Femenino (F)</option>
                    <option value="X">Otro (X)</option>
                  </select>
                </div>
              </div>

              {/* Sección Pasaporte con Semáforo y Acceso Rápido a Nube */}
              <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-[#dfb44f]">
                      Datos de Pasaporte para Aéreos
                    </h4>
                    {formData.docPassportUrl ? (
                      <a
                        href={formData.docPassportUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30 flex items-center gap-1 hover:underline"
                      >
                        <Check size={10} /> Pasaporte Escaneado en Nube
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => passportInputRef.current?.click()}
                        className="px-2 py-0.5 rounded-full bg-white/10 text-white/70 text-[10px] font-bold border border-white/20 hover:text-white hover:bg-white/20 flex items-center gap-1 cursor-pointer"
                      >
                        <Upload size={10} /> Subir Escaneo
                      </button>
                    )}
                  </div>

                  {isPassportExpiringSoon() && (
                    <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 text-[10px] font-bold uppercase tracking-wider border border-red-500/40 flex items-center gap-1">
                      <AlertTriangle size={12} />
                      Vence a menos de 6 meses
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-white/60 mb-1">
                      Nº Pasaporte
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: AAB123456"
                      value={formData.passportNumber}
                      onChange={(e) => handleChange("passportNumber", e.target.value)}
                      className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-sm text-white uppercase placeholder:text-white/30 focus:outline-none focus:border-[#ba8728]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-white/60 mb-1">
                      Fecha de Emisión
                    </label>
                    <input
                      type="date"
                      value={formData.passportIssueDate}
                      onChange={(e) => handleChange("passportIssueDate", e.target.value)}
                      className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#ba8728]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-white/60 mb-1">
                      Fecha de Vencimiento
                    </label>
                    <input
                      type="date"
                      value={formData.passportExpiryDate}
                      onChange={(e) => handleChange("passportExpiryDate", e.target.value)}
                      className={`w-full bg-[#1b2027] border rounded-xl px-3 py-2 text-sm text-white focus:outline-none ${
                        isPassportExpiringSoon()
                          ? "border-red-500/80 ring-1 ring-red-500"
                          : "border-white/15 focus:border-[#ba8728]"
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-white/60 mb-1">
                      Nacionalidad
                    </label>
                    <input
                      type="text"
                      placeholder="Argentina"
                      value={formData.nationality}
                      onChange={(e) => handleChange("nationality", e.target.value)}
                      className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#ba8728]"
                    />
                  </div>
                </div>

                {isPassportExpiringSoon() && (
                  <p className="text-xs text-red-300 flex items-center gap-1.5 pt-1">
                    <ShieldAlert size={14} className="shrink-0" />
                    <strong>Alerta de Seguridad:</strong> La aerolínea o migraciones pueden rechazar el embarque si el pasaporte tiene menos de 6 meses de vigencia al momento del viaje.
                  </p>
                )}
              </div>

              {/* SECCIÓN CARGA CONJUNTA: PAREJAS / TRIPLES / FAMILIA / GRUPOS */}
              <div className={`p-4 rounded-2xl border transition-all space-y-4 ${
                withCompanion
                  ? "bg-[#ba8728]/10 border-[#ba8728]"
                  : "bg-[#14181d] border-white/10"
              }`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={withCompanion}
                        onChange={(e) => handleToggleCompanion(e.target.checked)}
                        className="w-4 h-4 rounded text-[#ba8728] focus:ring-[#ba8728]"
                      />
                      <span className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                        <Users size={15} className="text-[#dfb44f]" />
                        ¿Contratan juntos (Pareja / Triple / Familia)? Cargar grupo ahora
                      </span>
                    </label>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white/10 text-white/70">
                      {withCompanion ? `${1 + companions.length} pasajeros en reserva` : "Doble / Triple / Familia"}
                    </span>
                  </div>

                  {withCompanion && (
                    <div className="space-y-4 pt-3 border-t border-white/10">
                      {/* Selector rápido de tipo de habitación compartida */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#dfb44f] mb-1.5">
                            Tipo de Habitación del Grupo *
                          </label>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {[
                              { id: "doble_matrimonial", label: "Matrimonial" },
                              { id: "doble_twin", label: "Doble Twin" },
                              { id: "triple", label: "Triple (3 pax)" },
                              { id: "doble_compartir", label: "Doble Comp." },
                            ].map((rt) => (
                              <button
                                key={rt.id}
                                type="button"
                                onClick={() => handleChange("roomType", rt.id as RoomType)}
                                className={`py-2 px-2 rounded-xl text-[11px] font-black uppercase border transition-all cursor-pointer ${
                                  formData.roomType === rt.id
                                    ? "bg-[#ba8728] border-[#ba8728] text-white"
                                    : "bg-[#1b2027] border-white/10 text-white/70 hover:border-white/30"
                                }`}
                              >
                                {rt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-white/60 mb-1.5">
                            N° / Nombre Habitación (Opcional)
                          </label>
                          <input
                            type="text"
                            placeholder="Ej: Triple López / Hab 101"
                            value={formData.roomNumber}
                            onChange={(e) => handleChange("roomNumber", e.target.value)}
                            className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                          />
                        </div>
                      </div>

                      {/* Lista dinámica de Acompañantes (2º, 3º, 4º...) */}
                      <div className="space-y-4">
                        {companions.map((comp, idx) => (
                          <div
                            key={comp.id || idx}
                            className="p-3.5 rounded-2xl bg-[#161a20] border border-white/15 space-y-3"
                          >
                            {/* Barra superior de cada acompañante + OCR */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-white/10">
                              <span className="text-[11px] font-black uppercase text-[#dfb44f] flex items-center gap-1.5">
                                <Users size={13} />
                                Pasajero #{idx + 2} (Acompañante)
                              </span>

                              <div className="flex flex-wrap items-center gap-2">
                                <label className="px-2.5 py-1 rounded-lg bg-[#ba8728]/30 hover:bg-[#ba8728]/50 border border-[#ba8728]/50 text-[#dfb44f] text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer">
                                  <ScanLine size={11} />
                                  {uploadingCategory === `comp-${idx}-pasaporte`
                                    ? "Leyendo..."
                                    : `Leer Pasaporte #${idx + 2}`}
                                  <input
                                    type="file"
                                    accept=".pdf,image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) handleUploadFile("pasaporte", file, idx);
                                      e.target.value = "";
                                    }}
                                  />
                                </label>

                                <label className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer">
                                  <ScanLine size={11} />
                                  {uploadingCategory === `comp-${idx}-dni`
                                    ? "Leyendo..."
                                    : `Leer DNI #${idx + 2}`}
                                  <input
                                    type="file"
                                    accept=".pdf,image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) handleUploadFile("dni", file, idx);
                                      e.target.value = "";
                                    }}
                                  />
                                </label>

                                <button
                                  type="button"
                                  onClick={() => handleRemoveCompanion(idx)}
                                  className="p-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/30 text-red-300 transition-colors cursor-pointer"
                                  title={`Quitar Pasajero #${idx + 2}`}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>

                            {/* Apellido / Nombre Acompañante */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-bold uppercase text-white/70 mb-1">
                                  Apellidos (Pax #{idx + 2}) *
                                </label>
                                <input
                                  type="text"
                                  required={withCompanion}
                                  placeholder="MARTÍNEZ"
                                  value={comp.lastName || ""}
                                  onChange={(e) => handleCompanionChange(idx, "lastName", e.target.value)}
                                  className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-sm text-white uppercase placeholder:text-white/30"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold uppercase text-white/70 mb-1">
                                  Nombres (Pax #{idx + 2}) *
                                </label>
                                <input
                                  type="text"
                                  required={withCompanion}
                                  placeholder="MARÍA LAURA"
                                  value={comp.firstName || ""}
                                  onChange={(e) => handleCompanionChange(idx, "firstName", e.target.value)}
                                  className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-sm text-white uppercase placeholder:text-white/30"
                                />
                              </div>
                            </div>

                            {/* Documento, Nacimiento, Género del Acompañante */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              <div>
                                <label className="block text-[11px] font-semibold text-white/60 mb-1">Tipo Doc.</label>
                                <select
                                  value={comp.documentType || "Pasaporte"}
                                  onChange={(e) => handleCompanionChange(idx, "documentType", e.target.value)}
                                  className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white"
                                >
                                  <option value="Pasaporte">Pasaporte</option>
                                  <option value="DNI">DNI</option>
                                  <option value="Cedula">Cédula</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-white/60 mb-1">Nº DNI</label>
                                <input
                                  type="text"
                                  placeholder="23456789"
                                  value={comp.documentNumber || ""}
                                  onChange={(e) => handleCompanionChange(idx, "documentNumber", e.target.value)}
                                  className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-white/60 mb-1">Nacimiento</label>
                                <input
                                  type="text"
                                  placeholder="DD/MM/AAAA"
                                  value={comp.birthDate || ""}
                                  onChange={(e) => handleCompanionChange(idx, "birthDate", e.target.value)}
                                  className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-white/60 mb-1">Género</label>
                                <select
                                  value={comp.gender || "F"}
                                  onChange={(e) => handleCompanionChange(idx, "gender", e.target.value)}
                                  className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white"
                                >
                                  <option value="F">Femenino (F)</option>
                                  <option value="M">Masculino (M)</option>
                                  <option value="X">Otro (X)</option>
                                </select>
                              </div>
                            </div>

                            {/* Pasaporte y Teléfono del Acompañante */}
                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                              <div>
                                <label className="block text-[11px] font-semibold text-white/60 mb-1">Nº Pasaporte</label>
                                <input
                                  type="text"
                                  placeholder="AAB987654"
                                  value={comp.passportNumber || ""}
                                  onChange={(e) => handleCompanionChange(idx, "passportNumber", e.target.value)}
                                  className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white uppercase"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-white/60 mb-1">Venc. Pasaporte</label>
                                <input
                                  type="date"
                                  value={comp.passportExpiryDate || ""}
                                  onChange={(e) => handleCompanionChange(idx, "passportExpiryDate", e.target.value)}
                                  className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-white/60 mb-1">Nacionalidad</label>
                                <input
                                  type="text"
                                  placeholder="Argentina"
                                  value={comp.nationality || "Argentina"}
                                  onChange={(e) => handleCompanionChange(idx, "nationality", e.target.value)}
                                  className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-white/60 mb-1">Teléfono</label>
                                <input
                                  type="tel"
                                  placeholder="+54 9 266..."
                                  value={comp.phone || ""}
                                  onChange={(e) => handleCompanionChange(idx, "phone", e.target.value)}
                                  className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                        <button
                          type="button"
                          onClick={handleAddCompanion}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-[#dfb44f] text-xs font-black uppercase tracking-wider transition-all cursor-pointer"
                        >
                          <Plus size={14} />
                          Agregar {companions.length + 2}º Pasajero (Triple / Familia / Grupo)
                        </button>

                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={inheritLogistics}
                            onChange={(e) => setInheritLogistics(e.target.checked)}
                            className="rounded text-[#ba8728] focus:ring-[#ba8728]"
                          />
                          <span className="text-[11px] text-white/80 font-semibold">
                            Compartir ciudad, contacto y logística Pre/Post del Titular
                          </span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
            </div>
          )}

          {/* ═══════════ PESTAÑA 2: DOCUMENTACIÓN EN LA NUBE ═══════════ */}
          {activeTab === "documentos" && (
            <div className="space-y-6">
              <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10">
                <div className="flex items-center gap-2 mb-1">
                  <FileText size={16} className="text-[#dfb44f]" />
                  <h3 className="text-xs font-black uppercase text-white tracking-wider">
                    Almacenamiento Seguro de Documentación (Cloudflare R2)
                  </h3>
                </div>
                <p className="text-xs text-white/60">
                  Subí aquí fotos o archivos PDF de los pasaportes, DNI, vacunas y visas. Quedarán archivados automáticamente en la nube y accesibles para todo el equipo operativo desde cualquier lugar.
                </p>
              </div>

              {/* Grid de 4 Documentos Principales */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                
                {/* 1. DNI */}
                <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                        <FileText size={15} className="text-[#dfb44f]" />
                        1. DNI / Documento de Identidad
                      </span>
                      {formData.docDniUrl ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30">
                          ✓ En Nube
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-white/5 text-white/40 text-[10px] font-bold">
                          Pendiente
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-white/50">
                      Foto frente y dorso o archivo PDF del DNI.
                    </p>
                  </div>

                  {formData.docDniUrl ? (
                    <div className="flex items-center gap-2 pt-2 border-t border-white/5">
                      <a
                        href={formData.docDniUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold transition-all"
                      >
                        <ExternalLink size={13} />
                        Ver / Descargar DNI
                      </a>
                      <button
                        type="button"
                        onClick={() => dniInputRef.current?.click()}
                        disabled={uploadingCategory === "dni"}
                        className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition-all"
                      >
                        {uploadingCategory === "dni" ? "Subiendo..." : "Reemplazar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDocSlot("dni")}
                        className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs transition-all"
                        title="Quitar enlace"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => dniInputRef.current?.click()}
                      disabled={uploadingCategory === "dni"}
                      className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#ba8728]/20 to-[#dfb44f]/20 hover:from-[#ba8728]/30 hover:to-[#dfb44f]/30 border border-[#ba8728]/40 text-[#dfb44f] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      {uploadingCategory === "dni" ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Subiendo a R2...</span>
                        </>
                      ) : (
                        <>
                          <Upload size={14} />
                          <span>Cargar DNI a la Nube</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* 2. PASAPORTE */}
                <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                        <FileText size={15} className="text-[#dfb44f]" />
                        2. Pasaporte (Hoja de Datos)
                      </span>
                      {formData.docPassportUrl ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30">
                          ✓ En Nube
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-white/5 text-white/40 text-[10px] font-bold">
                          Pendiente
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-white/50">
                      Escaneo legible de la hoja con foto, nombres y vigencia.
                    </p>
                  </div>

                  {formData.docPassportUrl ? (
                    <div className="flex items-center gap-2 pt-2 border-t border-white/5">
                      <a
                        href={formData.docPassportUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold transition-all"
                      >
                        <ExternalLink size={13} />
                        Ver / Descargar Pasaporte
                      </a>
                      <button
                        type="button"
                        onClick={() => passportInputRef.current?.click()}
                        disabled={uploadingCategory === "pasaporte"}
                        className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition-all"
                      >
                        {uploadingCategory === "pasaporte" ? "Subiendo..." : "Reemplazar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDocSlot("pasaporte")}
                        className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs transition-all"
                        title="Quitar enlace"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => passportInputRef.current?.click()}
                      disabled={uploadingCategory === "pasaporte"}
                      className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#ba8728]/20 to-[#dfb44f]/20 hover:from-[#ba8728]/30 hover:to-[#dfb44f]/30 border border-[#ba8728]/40 text-[#dfb44f] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      {uploadingCategory === "pasaporte" ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Subiendo a R2...</span>
                        </>
                      ) : (
                        <>
                          <Upload size={14} />
                          <span>Cargar Pasaporte a la Nube</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* 3. CERTIFICADO FIEBRE AMARILLA */}
                <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                        <FileText size={15} className="text-[#dfb44f]" />
                        3. Certificado Fiebre Amarilla
                      </span>
                      {formData.docVaccineUrl ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30">
                          ✓ En Nube
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-white/5 text-white/40 text-[10px] font-bold">
                          Opcional
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-white/50">
                      Carnet internacional de vacunación contra fiebre amarilla.
                    </p>
                  </div>

                  {formData.docVaccineUrl ? (
                    <div className="flex items-center gap-2 pt-2 border-t border-white/5">
                      <a
                        href={formData.docVaccineUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold transition-all"
                      >
                        <ExternalLink size={13} />
                        Ver Certificado
                      </a>
                      <button
                        type="button"
                        onClick={() => vaccineInputRef.current?.click()}
                        disabled={uploadingCategory === "vacuna"}
                        className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition-all"
                      >
                        {uploadingCategory === "vacuna" ? "Subiendo..." : "Reemplazar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDocSlot("vacuna")}
                        className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs transition-all"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => vaccineInputRef.current?.click()}
                      disabled={uploadingCategory === "vacuna"}
                      className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-white/80 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      {uploadingCategory === "vacuna" ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Subiendo...</span>
                        </>
                      ) : (
                        <>
                          <Upload size={14} />
                          <span>Cargar Certificado Vacuna</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* 4. VISA EEUU / ESPECIAL */}
                <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                        <FileText size={15} className="text-[#dfb44f]" />
                        4. Visa de Estados Unidos / Especial
                      </span>
                      {formData.docVisaUrl ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30">
                          ✓ En Nube
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-white/5 text-white/40 text-[10px] font-bold">
                          Opcional
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-white/50">
                      Foto o escaneo del visado B1/B2 o autorización ESTA.
                    </p>
                  </div>

                  {formData.docVisaUrl ? (
                    <div className="flex items-center gap-2 pt-2 border-t border-white/5">
                      <a
                        href={formData.docVisaUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold transition-all"
                      >
                        <ExternalLink size={13} />
                        Ver Visa
                      </a>
                      <button
                        type="button"
                        onClick={() => visaInputRef.current?.click()}
                        disabled={uploadingCategory === "visa"}
                        className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition-all"
                      >
                        {uploadingCategory === "visa" ? "Subiendo..." : "Reemplazar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDocSlot("visa")}
                        className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs transition-all"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => visaInputRef.current?.click()}
                      disabled={uploadingCategory === "visa"}
                      className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-white/80 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      {uploadingCategory === "visa" ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Subiendo...</span>
                        </>
                      ) : (
                        <>
                          <Upload size={14} />
                          <span>Cargar Visa de EEUU</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

              </div>

              {/* Documentos Adicionales Cargados */}
              <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-black uppercase text-white tracking-wider flex items-center gap-1.5">
                      <Paperclip size={14} className="text-[#dfb44f]" />
                      Documentos Adicionales & Comprobantes ({formData.documents?.length || 0})
                    </h4>
                    <p className="text-[11px] text-white/50">
                      Poderes de menores, fichas médicas o comprobantes anexos.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => otherInputRef.current?.click()}
                    disabled={uploadingCategory === "otro"}
                    className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    {uploadingCategory === "otro" ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Upload size={13} />
                    )}
                    <span>Adjuntar Otro Archivo</span>
                  </button>
                </div>

                {formData.documents && formData.documents.length > 0 ? (
                  <div className="space-y-2 pt-2">
                    {formData.documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-[#1b2027] border border-white/5 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText size={16} className="text-[#dfb44f] shrink-0" />
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate max-w-xs sm:max-w-md">
                              {doc.name}
                            </p>
                            <p className="text-[10px] text-white/40">
                              Tipo: {doc.category.toUpperCase()} · Subido por: {doc.uploadedBy || "Operaciones"}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={doc.url}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1"
                          >
                            <ExternalLink size={12} />
                            Ver
                          </a>
                          <button
                            type="button"
                            onClick={() => handleRemoveDocumentItem(doc.id)}
                            className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400"
                            title="Eliminar archivo"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-white/40 italic py-2">
                    No hay documentos adicionales adjuntos para este pasajero.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ═══════════ PESTAÑA 3: ROOMING & HABITACIÓN ═══════════ */}
          {activeTab === "rooming" && (
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#dfb44f] mb-2">
                  Tipo de Habitación Contratada *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {[
                    { id: "doble_compartir", label: "Doble a Compartir", desc: "Viaja solo/a o ya emparejado" },
                    { id: "doble_matrimonial", label: "Doble Matrimonial", desc: "1 cama doble / pareja" },
                    { id: "doble_twin", label: "Doble Twin", desc: "2 camas separadas" },
                    { id: "triple", label: "Triple", desc: "3 camas" },
                    { id: "single", label: "Single", desc: "Habitación individual" },
                  ].map((room) => (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => handleChange("roomType", room.id as RoomType)}
                      className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        formData.roomType === room.id
                          ? "bg-[#ba8728]/20 border-[#ba8728] text-white ring-1 ring-[#ba8728]"
                          : "bg-[#14181d] border-white/10 text-white/70 hover:border-white/30"
                      }`}
                    >
                      <p className="text-xs font-black uppercase">{room.label}</p>
                      <p className="text-[10px] text-white/50 mt-0.5 leading-snug">{room.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Si eligió carga conjunta de múltiples pasajeros, mostrar resumen de vínculo */}
              {withCompanion && (
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-black uppercase text-emerald-300 flex items-center gap-1.5">
                      <Check size={14} />
                      Carga Conjunta Activada ({1 + companions.length} pasajeros · {formData.roomType?.replace("_", " ")})
                    </p>
                    <p className="text-xs text-white/70 mt-0.5">
                      Al guardar, se creará junto a:{" "}
                      <strong className="text-white">
                        {companions
                          .map((c, i) => `${c.lastName || `Pasajero #${i + 2}`} ${c.firstName || ""}`.trim())
                          .join(" + ")}
                      </strong>{" "}
                      y quedarán vinculados automáticamente en el mismo grupo/habitación.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("personal")}
                    className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold shrink-0"
                  >
                    Editar Grupo ({1 + companions.length} pax)
                  </button>
                </div>
              )}

              {/* Emparejamiento para CUALQUIER habitación compartida (Matrimonial, Twin, Doble a Compartir, Triple) */}
              {formData.roomType !== "single" && !withCompanion && (
                <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h4 className="text-xs font-black uppercase text-[#dfb44f] tracking-wider">
                      {formData.roomType === "doble_matrimonial"
                        ? "Pareja / Cónyuge en Doble Matrimonial"
                        : formData.roomType === "doble_twin"
                        ? "Acompañante en Doble Twin"
                        : formData.roomType === "triple"
                        ? "Vincular Acompañante en Habitación Triple"
                        : "Emparejamiento en Doble a Compartir"}
                    </h4>
                    {formData.roomPartnerId ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase tracking-wider border border-emerald-500/40 flex items-center gap-1">
                        <Check size={12} />
                        Habitación Armada
                      </span>
                    ) : formData.roomType === "doble_compartir" ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold uppercase tracking-wider border border-amber-500/40">
                        Buscando Compañero/a
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/60 text-[10px] font-bold uppercase tracking-wider">
                        Sin acompañante vinculado aún
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-white/60 mb-1.5">
                      Emparejar con otro pasajero ya cargado en esta salida:
                    </label>
                    <select
                      value={formData.roomPartnerId || ""}
                      onChange={(e) => handleChange("roomPartnerId", e.target.value)}
                      className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-[#ba8728]"
                    >
                      <option value="">
                        {formData.roomType === "doble_compartir"
                          ? "-- Dejar libre en búsqueda de acompañante --"
                          : "-- Seleccionar acompañante ya cargado (o dejar pendiente) --"}
                      </option>
                      {availablePartners.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.lastName}, {p.firstName} ({p.gender === "M" ? "M" : p.gender === "F" ? "F" : "X"} · {p.roomType.replace("_", " ")}
                          {p.city ? ` · ${p.city}` : ""})
                        </option>
                      ))}
                    </select>
                  </div>

                  <p className="text-[11px] text-white/50 leading-relaxed">
                    {formData.roomType === "doble_compartir"
                      ? "Si lo dejás libre, figurará como \"Buscando acompañante\". Si elegís a alguien, ambos quedarán vinculados automáticamente."
                      : formData.roomType === "triple"
                      ? "Podés vincular dos personas aquí y asignar el mismo N° de Habitación (ej: \"Triple 1\") a los 3 integrantes."
                      : "Al seleccionar un pasajero, ambos quedarán vinculados automáticamente en la misma habitación (" +
                        formData.roomType?.replace("_", " ") +
                        ")."}
                  </p>

                  {!passenger && !formData.roomPartnerId && (
                    <button
                      type="button"
                      onClick={() => {
                        handleToggleCompanion(true);
                        setActiveTab("personal");
                      }}
                      className="text-[11px] font-bold text-[#dfb44f] hover:underline flex items-center gap-1.5 pt-1 cursor-pointer"
                    >
                      <Users size={13} />
                      ¿Todavía no cargaste a su pareja/amigo? Hacé clic acá para cargarlo juntos ahora
                    </button>
                  )}
                </div>
              )}

              {/* Número de Habitación */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                  Número / Nombre de Habitación (Opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej: Habitación 101 / Matrimonial Gómez-Martínez / Triple 1"
                  value={formData.roomNumber}
                  onChange={(e) => handleChange("roomNumber", e.target.value)}
                  className="w-full bg-[#14181d] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#ba8728]"
                />
              </div>
            </div>
          )}

          {/* ═══════════ PESTAÑA 4: SERVICIOS PRE Y POST VIAJE ═══════════ */}
          {activeTab === "logistica" && (
            <div className="space-y-5">
              <p className="text-xs text-white/60">
                Marcá los servicios internos contratados por este pasajero (también podés marcarlos o ver los precios en el módulo Logística Pre/Post).
              </p>

              {/* Punto de subida Bus */}
              <div className="p-3.5 rounded-2xl bg-[#14181d] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs font-bold uppercase text-[#dfb44f]">
                  Punto de Subida en Bus (San Luis / Villa Mercedes):
                </span>
                <select
                  value={formData.busBoardingPoint || "San Luis"}
                  onChange={(e) => {
                    const pt = e.target.value;
                    handleChange("busBoardingPoint", pt);
                    handleChange("busInboundRoute", `${pt} -> Buenos Aires`);
                    handleChange("busOutboundRoute", `Buenos Aires -> ${pt}`);
                  }}
                  className="bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                >
                  <option value="San Luis">San Luis</option>
                  <option value="Villa Mercedes">Villa Mercedes</option>
                  <option value="Córdoba">Córdoba</option>
                  <option value="Por su cuenta">Por su cuenta</option>
                </select>
              </div>

              {/* Tramos de Bus */}
              <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3">
                <h4 className="text-xs font-black uppercase text-[#dfb44f] tracking-wider">
                  Traslados Terrestres (Bus Larga Distancia)
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.busInbound}
                        onChange={(e) => handleChange("busInbound", e.target.checked)}
                        className="rounded text-[#ba8728] focus:ring-[#ba8728]"
                      />
                      <span className="text-xs font-bold text-white">Requiere Bus IDA a Buenos Aires</span>
                    </label>
                    {formData.busInbound && (
                      <input
                        type="text"
                        value={formData.busInboundRoute}
                        onChange={(e) => handleChange("busInboundRoute", e.target.value)}
                        placeholder="Ej: San Luis -> Buenos Aires"
                        className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                      />
                    )}
                  </div>

                  <div className="space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.busOutbound}
                        onChange={(e) => handleChange("busOutbound", e.target.checked)}
                        className="rounded text-[#ba8728] focus:ring-[#ba8728]"
                      />
                      <span className="text-xs font-bold text-white">Requiere Bus REGRESO desde Bs As</span>
                    </label>
                    {formData.busOutbound && (
                      <input
                        type="text"
                        value={formData.busOutboundRoute}
                        onChange={(e) => handleChange("busOutboundRoute", e.target.value)}
                        placeholder="Ej: Buenos Aires -> San Luis"
                        className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Hotelería Pre/Post Circuito */}
              <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3">
                <h4 className="text-xs font-black uppercase text-[#dfb44f] tracking-wider">
                  Hotelería Pre y Post en Buenos Aires / Punto de Partida
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.hotelPre}
                        onChange={(e) => handleChange("hotelPre", e.target.checked)}
                        className="rounded text-[#ba8728] focus:ring-[#ba8728]"
                      />
                      <span className="text-xs font-bold text-white">Noche de Hotel Pre-Circuito</span>
                    </label>
                    {formData.hotelPre && (
                      <input
                        type="text"
                        value={formData.hotelPreName}
                        onChange={(e) => handleChange("hotelPreName", e.target.value)}
                        placeholder="Hotel Sheraton Bs As"
                        className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                      />
                    )}
                  </div>

                  <div className="space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.hotelPost}
                        onChange={(e) => handleChange("hotelPost", e.target.checked)}
                        className="rounded text-[#ba8728] focus:ring-[#ba8728]"
                      />
                      <span className="text-xs font-bold text-white">Noche de Hotel Post-Circuito</span>
                    </label>
                    {formData.hotelPost && (
                      <input
                        type="text"
                        value={formData.hotelPostName}
                        onChange={(e) => handleChange("hotelPostName", e.target.value)}
                        placeholder="Hotel Sheraton Bs As"
                        className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Traslados Aeropuerto */}
              <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-2">
                <h4 className="text-xs font-black uppercase text-[#dfb44f] tracking-wider">
                  Traslados a Ezeiza / Aeroparque
                </h4>
                <div className="flex flex-wrap gap-6 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.transferAirportOut}
                      onChange={(e) => handleChange("transferAirportOut", e.target.checked)}
                      className="rounded text-[#ba8728] focus:ring-[#ba8728]"
                    />
                    <span className="text-xs font-bold text-white">Traslado Terminal/Hotel -&gt; Ezeiza</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.transferAirportIn}
                      onChange={(e) => handleChange("transferAirportIn", e.target.checked)}
                      className="rounded text-[#ba8728] focus:ring-[#ba8728]"
                    />
                    <span className="text-xs font-bold text-white">Traslado Ezeiza -&gt; Terminal/Hotel</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════ PESTAÑA 5: CONTACTO, SALUD Y VISAS ═══════════ */}
          {activeTab === "contacto" && (
            <div className="space-y-5">
              {/* Teléfono, Email y Residencia */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Teléfono / WhatsApp *
                  </label>
                  <input
                    type="tel"
                    placeholder="+54 9 266 123-4567"
                    value={formData.phone}
                    onChange={(e) => handleChange("phone", e.target.value)}
                    className="w-full bg-[#14181d] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#ba8728]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Email
                  </label>
                  <input
                    type="email"
                    placeholder="pasajero@correo.com"
                    value={formData.email}
                    onChange={(e) => handleChange("email", e.target.value)}
                    className="w-full bg-[#14181d] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#ba8728]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Ciudad de Residencia
                  </label>
                  <input
                    type="text"
                    placeholder="San Luis Capital"
                    value={formData.city}
                    onChange={(e) => handleChange("city", e.target.value)}
                    className="w-full bg-[#14181d] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#ba8728]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Provincia
                  </label>
                  <input
                    type="text"
                    placeholder="San Luis / Buenos Aires / Neuquén..."
                    value={formData.province}
                    onChange={(e) => handleChange("province", e.target.value)}
                    className="w-full bg-[#14181d] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#ba8728]"
                  />
                </div>
              </div>

              {/* Contacto de Emergencia */}
              <div className="p-4 rounded-2xl bg-[#14181d] border border-white/10 space-y-3">
                <h4 className="text-xs font-black uppercase text-[#dfb44f] tracking-wider">
                  Contacto de Emergencia en Argentina
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-white/60 mb-1">Nombre</label>
                    <input
                      type="text"
                      placeholder="María Gómez"
                      value={formData.emergencyContactName}
                      onChange={(e) => handleChange("emergencyContactName", e.target.value)}
                      className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-white/60 mb-1">Parentesco</label>
                    <input
                      type="text"
                      placeholder="Hija / Esposo / Hermano"
                      value={formData.emergencyContactRelation}
                      onChange={(e) => handleChange("emergencyContactRelation", e.target.value)}
                      className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-white/60 mb-1">Teléfono</label>
                    <input
                      type="tel"
                      placeholder="+54 9 266 499-8877"
                      value={formData.emergencyContactPhone}
                      onChange={(e) => handleChange("emergencyContactPhone", e.target.value)}
                      className="w-full bg-[#1b2027] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Salud y Requisitos Médicos / Especiales */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Observaciones Médicas / Menú Especial
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Ej: Celíaco, menú vegetariano, hipertensión, requiere asistencia de movilidad..."
                    value={formData.medicalNotes}
                    onChange={(e) => handleChange("medicalNotes", e.target.value)}
                    className="w-full bg-[#14181d] border border-white/15 rounded-xl px-4 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#ba8728] resize-none"
                  />
                </div>

                <div className="space-y-3 pt-2">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.hasYellowFever}
                      onChange={(e) => handleChange("hasYellowFever", e.target.checked)}
                      className="rounded text-[#ba8728] focus:ring-[#ba8728]"
                    />
                    <span className="text-xs font-bold text-white">Vacuna Fiebre Amarilla certificada</span>
                  </label>

                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.hasUsaVisa}
                      onChange={(e) => handleChange("hasUsaVisa", e.target.checked)}
                      className="rounded text-[#ba8728] focus:ring-[#ba8728]"
                    />
                    <span className="text-xs font-bold text-white">Posee Visa de Estados Unidos vigente</span>
                  </label>

                  <div>
                    <label className="block text-[11px] font-semibold text-white/60 mb-1">
                      Notas Internas del Asesor
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: Pagó seña con transferencia, resta enviar pasaporte escaneado..."
                      value={formData.internalNotes}
                      onChange={(e) => handleChange("internalNotes", e.target.value)}
                      className="w-full bg-[#14181d] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Botones de Acción */}
          <div className="pt-4 border-t border-white/10 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs uppercase tracking-wider transition-colors"
            >
              Cancelar
            </button>

            <button
              type="submit"
              disabled={saving || !!ocrStatus}
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#ba8728] to-[#dfb44f] hover:opacity-95 text-white font-black text-xs uppercase tracking-widest transition-all shadow-lg shadow-[#ba8728]/25 disabled:opacity-50 cursor-pointer"
            >
              <Save size={15} />
              {saving
                ? "Guardando en la Nube..."
                : withCompanion
                ? `Guardar ${1 + companions.length} Pasajeros`
                : "Guardar Pasajero"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
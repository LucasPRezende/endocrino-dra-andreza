"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  Cat,
  Dog,
  FileText,
  Home,
  Loader2,
  LogOut,
  MapPin,
  PawPrint,
  Search,
  Settings,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type {
  AuthUserDTO,
  GlobalSearchResponseDTO,
} from "@/lib/api-types";
import { getTutorMissingFields } from "@/lib/documents-domain";
import { BrandMark } from "@/components/BrandMark";
import {
  ApiError,
  SPECIES_LABELS,
  apiFetch,
  formatPhoneDisplay,
  unwrapItem,
} from "@/components/ui-helpers";

interface NavItem {
  href: string;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefix?: string;
}

const ACTIVE_NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Central do Dia",
    mobileLabel: "Início",
    icon: Home,
  },
  {
    href: "/agenda",
    label: "Agenda",
    mobileLabel: "Agenda",
    icon: CalendarDays,
    matchPrefix: "/agenda",
  },
  {
    href: "/clinicas",
    label: "Clínicas Parceiras",
    mobileLabel: "Clínicas",
    icon: Building2,
    matchPrefix: "/clinicas",
  },
  {
    href: "/pacientes",
    label: "Responsáveis & Pets",
    mobileLabel: "Pacientes",
    icon: PawPrint,
    matchPrefix: "/pacientes",
  },
  {
    href: "/financeiro",
    label: "Financeiro",
    mobileLabel: "Financeiro",
    icon: Wallet,
    matchPrefix: "/financeiro",
  },
];

const SECONDARY_NAV_ITEMS: NavItem[] = [
  {
    href: "/modelos",
    label: "Modelos & Mensagens",
    mobileLabel: "Modelos",
    icon: FileText,
    matchPrefix: "/modelos",
  },
  {
    href: "/config",
    label: "Configurações",
    mobileLabel: "Configurações",
    icon: Settings,
    matchPrefix: "/config",
  },
];

function isNavActive(pathname: string, item: NavItem): boolean {
  if (item.href === "/") {
    return pathname === "/";
  }
  if (item.matchPrefix) {
    return pathname === item.href || pathname.startsWith(`${item.matchPrefix}/`);
  }
  return pathname === item.href;
}

function getMobileTitle(pathname: string): string {
  if (pathname === "/") return "Central do Dia";
  if (pathname.startsWith("/agenda")) return "Agenda Regional";
  if (pathname.startsWith("/clinicas")) return "Clínicas Parceiras";
  if (pathname.startsWith("/pacientes/")) return "Prontuário do Paciente";
  if (pathname.startsWith("/pacientes")) return "Responsáveis & Pets";
  if (pathname.startsWith("/financeiro")) return "Financeiro Volante";
  if (pathname.startsWith("/modelos")) return "Modelos & Mensagens";
  if (pathname.startsWith("/config")) return "Configurações";
  return "Endocrino Vet";
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUserDTO | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  // Global search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] =
    useState<GlobalSearchResponseDTO | null>(null);

  const desktopSearchContainerRef = useRef<HTMLDivElement | null>(null);
  const desktopSearchInputRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadSession() {
      try {
        const res = await apiFetch<unknown>("/api/auth/me");
        if (!cancelled) {
          const parsedUser = unwrapItem<AuthUserDTO>(res, ["user"]);
          if (parsedUser && parsedUser.email) {
            setUser(parsedUser);
          }
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiError && err.status === 401) {
          router.replace("/login");
        }
      }
    }

    void loadSession();
    return () => {
      cancelled = true;
    };
  }, [router]);

  // Close search panels on route change
  useEffect(() => {
    setSearchOpen(false);
    setMobileSearchOpen(false);
  }, [pathname]);

  // Global keyboard shortcuts (Ctrl+K / Cmd+K and Escape)
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (window.matchMedia("(min-width: 768px)").matches) {
          setSearchOpen(true);
          desktopSearchInputRef.current?.focus();
          desktopSearchInputRef.current?.select();
        } else {
          setMobileSearchOpen(true);
        }
      } else if (event.key === "Escape") {
        if (mobileSearchOpen) {
          setMobileSearchOpen(false);
        } else if (searchOpen) {
          setSearchOpen(false);
          desktopSearchInputRef.current?.blur();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileSearchOpen, searchOpen]);

  // Auto-focus mobile search input when modal opens
  useEffect(() => {
    if (!mobileSearchOpen) return;
    const timer = window.setTimeout(() => {
      mobileSearchInputRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [mobileSearchOpen]);

  // Click outside desktop search dropdown
  useEffect(() => {
    if (!searchOpen) return;
    function handleMouseDown(event: MouseEvent) {
      if (
        desktopSearchContainerRef.current &&
        !desktopSearchContainerRef.current.contains(event.target as Node)
      ) {
        setSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [searchOpen]);

  // Debounced global search request
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults(null);
      setSearchError(null);
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    setSearchError(null);

    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<GlobalSearchResponseDTO>(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
        );
        if (!cancelled) {
          setSearchResults({
            pets: Array.isArray(res?.pets) ? res.pets : [],
            tutors: Array.isArray(res?.tutors) ? res.tutors : [],
          });
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace("/login");
          return;
        }
        setSearchResults(null);
        setSearchError(
          err instanceof Error
            ? err.message
            : "Não foi possível realizar a busca.",
        );
      } finally {
        if (!cancelled) {
          setSearchLoading(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, router]);

  function handleSelectResult() {
    setSearchOpen(false);
    setMobileSearchOpen(false);
  }

  function renderSearchResultsBody() {
    const trimmed = searchQuery.trim();

    if (trimmed.length < 2) {
      return (
        <div className="px-4 py-6 text-center text-xs text-slate-500">
          Digite pelo menos 2 caracteres para buscar pacientes ou responsáveis
          legais.
        </div>
      );
    }

    if (searchLoading) {
      return (
        <div className="flex items-center justify-center gap-2 px-4 py-8 text-xs font-medium text-[#512462]">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Buscando...</span>
        </div>
      );
    }

    if (searchError) {
      return (
        <div className="px-4 py-5 text-center text-xs text-rose-700">
          {searchError}
        </div>
      );
    }

    const pets = searchResults?.pets ?? [];
    const tutors = searchResults?.tutors ?? [];

    if (pets.length === 0 && tutors.length === 0) {
      return (
        <div className="px-4 py-7 text-center">
          <Search className="mx-auto h-6 w-6 text-slate-300" />
          <p className="mt-2 text-xs font-medium text-slate-600">
            Nenhum resultado encontrado para &ldquo;{trimmed}&rdquo;.
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Tente buscar pelo nome do paciente, raça, CPF ou telefone do
            responsável legal.
          </p>
        </div>
      );
    }

    return (
      <div className="max-h-[65vh] divide-y divide-slate-100 overflow-y-auto md:max-h-[420px]">
        {pets.length > 0 && (
          <div className="p-2">
            <p className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              <PawPrint className="h-3 w-3" />
              Pacientes ({pets.length})
            </p>
            <ul className="mt-0.5 space-y-0.5">
              {pets.map((pet) => {
                const SpeciesIcon = pet.species === "cat" ? Cat : Dog;
                return (
                  <li key={pet.id}>
                    <Link
                      href={`/pacientes/${pet.id}`}
                      onClick={handleSelectResult}
                      className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-[#F3ECF6]"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          pet.deceasedAt
                            ? "bg-slate-100 text-slate-500"
                            : "bg-[#F3ECF6] text-[#512462]"
                        }`}
                      >
                        <SpeciesIcon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-[#1E293B]">
                            {pet.name}
                          </span>
                          {pet.deceasedAt && (
                            <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              Óbito
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-slate-500">
                          {SPECIES_LABELS[pet.species]}
                          {pet.breed ? ` · ${pet.breed}` : ""} · Resp. Legal:{" "}
                          {pet.tutorName}
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {tutors.length > 0 && (
          <div className="p-2">
            <p className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              <Users className="h-3 w-3" />
              Responsáveis Legais ({tutors.length})
            </p>
            <ul className="mt-0.5 space-y-0.5">
              {tutors.map((tutor) => {
                const missing = getTutorMissingFields(tutor);
                return (
                  <li key={tutor.id}>
                    <Link
                      href={`/pacientes?tab=tutors&search=${encodeURIComponent(tutor.name)}`}
                      onClick={handleSelectResult}
                      className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-[#F3ECF6]"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                        <Users className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-[#1E293B]">
                            {tutor.name}
                          </span>
                          {missing.missingPhone && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              Falta WhatsApp
                            </span>
                          )}
                          {missing.missingCpf && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              Falta CPF
                            </span>
                          )}
                        </div>
                        <p className="flex flex-wrap items-center gap-x-2 truncate text-[11px] text-slate-500">
                          <span>
                            {missing.missingPhone
                              ? "WhatsApp pendente"
                              : formatPhoneDisplay(tutor.phone)}
                          </span>
                          {tutor.city && (
                            <span className="inline-flex items-center gap-0.5">
                              <MapPin className="h-2.5 w-2.5" />
                              {tutor.city}
                            </span>
                          )}
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    );
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } catch {
      // Even on network error, clear client navigation to login
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  const displayName = user?.name ?? "M. V. Andreza Moreira";
  const displayCrmv = user?.crmv ?? "CRMV-RJ 17386";
  const mobileTitle = getMobileTitle(pathname);

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#1E293B]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-72 md:flex-col md:border-r md:border-[#512462]/12 md:bg-white">
        {/* Brand Header */}
        <div className="border-b border-[#512462]/10 bg-gradient-to-br from-[#512462] to-[#3B1848] px-5 py-5 text-white">
          <Link href="/" className="flex items-center gap-3">
            <div className="rounded-xl bg-white/10 p-1.5 backdrop-blur-xs">
              <BrandMark className="h-8 w-8" />
            </div>
            <div className="min-w-0">
              <p className="font-heading truncate text-base font-bold tracking-tight text-white">
                Endocrino Vet
              </p>
              <p className="truncate text-xs text-[#F3ECF6]/90">
                Sistema Clínico & Volante
              </p>
            </div>
          </Link>
          <div className="mt-4 rounded-xl border border-white/15 bg-white/10 px-3 py-2">
            <p className="truncate text-xs font-semibold text-white">
              {displayName.startsWith("M. V.") ? displayName : `M. V. ${displayName}`}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#F3ECF6]/90">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              {displayCrmv}
            </p>
          </div>
        </div>

        {/* Navigation Links */}
        <nav
          aria-label="Navegação principal"
          className="flex-1 space-y-6 overflow-y-auto px-3 py-5"
        >
          <div>
            <p className="px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Operação
            </p>
            <ul className="mt-2 space-y-1">
              {ACTIVE_NAV_ITEMS.map((item) => {
                const active = isNavActive(pathname, item);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? "bg-[#F3ECF6] font-semibold text-[#512462] shadow-2xs ring-1 ring-[#512462]/15"
                          : "text-[#1E293B]/80 hover:bg-slate-100 hover:text-[#512462]"
                      }`}
                    >
                      <Icon
                        className={`h-5 w-5 shrink-0 ${
                          active ? "text-[#512462]" : "text-slate-400"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                      {active && (
                        <span className="ml-auto h-2 w-2 rounded-full bg-[#10B981]" />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          <div>
            <p className="px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Preferências & Modelos
            </p>
            <ul className="mt-2 space-y-1">
              {SECONDARY_NAV_ITEMS.map((item) => {
                const active = isNavActive(pathname, item);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? "bg-[#F3ECF6] font-semibold text-[#512462] shadow-2xs ring-1 ring-[#512462]/15"
                          : "text-[#1E293B]/80 hover:bg-slate-100 hover:text-[#512462]"
                      }`}
                    >
                      <Icon
                        className={`h-5 w-5 shrink-0 ${
                          active ? "text-[#512462]" : "text-slate-400"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                      {active && (
                        <span className="ml-auto h-2 w-2 rounded-full bg-[#10B981]" />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>

        {/* Logout Footer */}
        <div className="border-t border-[#512462]/10 p-3">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>{loggingOut ? "Saindo..." : "Sair"}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[#512462]/12 bg-white/95 px-4 py-3 backdrop-blur-md md:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link href="/" className="shrink-0" aria-label="Início">
            <BrandMark className="h-8 w-8" />
          </Link>
          <div className="min-w-0">
            <p className="font-heading truncate text-base font-bold text-[#1E293B]">
              {mobileTitle}
            </p>
            <p className="flex items-center gap-1.5 truncate text-[11px] font-medium text-[#512462]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
              <span className="truncate">
                M. V. Andreza Moreira · {displayCrmv}
              </span>
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMobileSearchOpen(true)}
            aria-label="Buscar pacientes ou responsáveis legais"
            title="Buscar (Ctrl+K)"
            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-[#512462]/15 bg-white text-[#512462] transition-colors hover:bg-[#F3ECF6]"
          >
            <Search className="h-4 w-4 shrink-0" />
          </button>
          {SECONDARY_NAV_ITEMS.map((item) => {
            const active = isNavActive(pathname, item);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.label}
                aria-current={active ? "page" : undefined}
                title={item.label}
                className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#512462]/25 bg-[#512462] text-white"
                    : "border-[#512462]/15 bg-white text-[#512462] hover:bg-[#F3ECF6]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">{item.mobileLabel}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            aria-label="Sair do sistema"
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[#512462]/15 bg-[#F3ECF6] px-2.5 py-1.5 text-xs font-semibold text-[#512462] transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{loggingOut ? "Saindo" : "Sair"}</span>
          </button>
        </div>
      </header>

      {/* Mobile Global Search Modal */}
      {mobileSearchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Busca global"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setMobileSearchOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/45 p-3 pt-4 backdrop-blur-xs md:hidden"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#512462]/15 bg-white shadow-2xl">
            <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5">
              <Search className="h-4 w-4 shrink-0 text-[#512462]" />
              <input
                ref={mobileSearchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar pet, raça ou responsável legal..."
                aria-label="Buscar pacientes ou responsáveis legais"
                className="min-h-[38px] flex-1 bg-transparent text-base text-[#1E293B] placeholder:text-slate-400 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Limpar busca"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileSearchOpen(false)}
                className="rounded-lg bg-[#F3ECF6] px-2.5 py-1.5 text-xs font-semibold text-[#512462]"
              >
                Fechar
              </button>
            </div>
            {renderSearchResultsBody()}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="min-h-screen pb-24 md:pl-72 md:pb-10">
        {/* Desktop Top Search Bar */}
        <div className="hidden md:sticky md:top-0 md:z-20 md:block md:border-b md:border-[#512462]/10 md:bg-white/90 md:backdrop-blur-md">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-2.5 lg:px-8">
            <div ref={desktopSearchContainerRef} className="relative w-full max-w-md">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400" />
                <input
                  ref={desktopSearchInputRef}
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Buscar paciente ou responsável legal..."
                  role="combobox"
                  aria-label="Busca global de pacientes e responsáveis legais"
                  aria-expanded={searchOpen}
                  aria-controls="global-search-results"
                  aria-autocomplete="list"
                  className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] py-1.5 pr-16 pl-9 text-sm text-[#1E293B] placeholder:text-slate-400 transition-colors focus:border-[#512462] focus:bg-white focus:ring-2 focus:ring-[#512462]/15 focus:outline-none"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      desktopSearchInputRef.current?.focus();
                    }}
                    aria-label="Limpar busca"
                    className="absolute right-2.5 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <kbd className="pointer-events-none absolute right-2.5 hidden items-center rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-sans text-[10px] font-semibold text-slate-400 lg:inline-flex">
                    Ctrl+K
                  </kbd>
                )}
              </div>

              {searchOpen && (
                <div
                  id="global-search-results"
                  role="region"
                  aria-label="Resultados da busca global"
                  className="absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-[#512462]/15 bg-white shadow-xl"
                >
                  {renderSearchResultsBody()}
                </div>
              )}
            </div>

            <div className="hidden items-center gap-2 text-xs text-slate-500 lg:flex">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              <span className="font-medium text-[#1E293B]">{mobileTitle}</span>
            </div>
          </div>
        </div>

        <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
          {children}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation */}
      <nav
        aria-label="Navegação rápida mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#512462]/15 bg-white/95 px-2 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-4px_20px_rgba(81,36,98,0.08)] backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
          {ACTIVE_NAV_ITEMS.map((item) => {
            const active = isNavActive(pathname, item);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? "bg-[#F3ECF6] font-semibold text-[#512462]"
                    : "text-slate-500 hover:text-[#512462]"
                }`}
              >
                <Icon
                  className={`h-5 w-5 ${
                    active ? "text-[#512462]" : "text-slate-400"
                  }`}
                />
                <span className="truncate">{item.mobileLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

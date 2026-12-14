import { useState, useEffect, useRef, useMemo, useDeferredValue } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Search, X, Filter, ChevronRight, BookOpen, CornerDownLeft } from "lucide-react";
import { useStudents, LEVELS, LEVEL_COLORS } from "@/hooks/useSupabaseData";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type ReadingLevel = Database["public"]["Enums"]["reading_level"];
type Student = Database["public"]["Tables"]["students"]["Row"];

const KELAS_OPTIONS = [1, 2, 3, 4, 5, 6];

interface GlobalSearchProps {
  open: boolean;
  onClose: () => void;
}

const GlobalSearch = ({ open, onClose }: GlobalSearchProps) => {
  const [query, setQuery] = useState("");
  // useDeferredValue memisahkan prioritas input ketikan dan filter pencarian
  const deferredQuery = useDeferredValue(query);

  const [filterKelas, setFilterKelas] = useState<number | null>(null);
  const [filterLevel, setFilterLevel] = useState<ReadingLevel | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const navigate = useNavigate();

  // Reset & autofocus saat jendela sembulan dibuka
  useEffect(() => {
    if (open) {
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 80);
    } else {
      setQuery("");
      setFilterKelas(null);
      setFilterLevel(null);
      setShowFilters(false);
      setSelectedIndex(0);
    }
  }, [open]);

  const { data: allStudents = [] } = useStudents();
  const { user, profile } = useAuth();

  // Ambil ID siswa binaan atau anak untuk rekomendasi awal
  const { data: linkedStudentIds = [] } = useQuery({
    queryKey: ["linked_students_search", user?.id, profile?.role],
    enabled: open && !!user,
    queryFn: async () => {
      if (!user) return [];

      const { data: parentLinks } = await supabase
        .from("parents")
        .select("student_id")
        .eq("user_id", user.id);

      const { data: teacherLinks } = await supabase
        .from("teacher_students")
        .select("student_id")
        .eq("teacher_id", user.id)
        .eq("status", "approved");

      const ids = new Set([
        ...(parentLinks?.map(d => d.student_id) || []),
        ...(teacherLinks?.map(d => d.student_id) || []),
      ]);
      return Array.from(ids);
    },
  });

  // Pra-indeks target pencarian (nama, NIS, NISN, kelas, rombel)
  const searchIndex = useMemo(() => {
    return allStudents.map(s => ({
      student: s,
      searchTarget: `${s.nama} ${s.nis || ""} ${s.nisn || ""} ${s.kelas}${s.rombel || ""} kelas ${s.kelas}`.toLowerCase(),
    }));
  }, [allStudents]);

  const isSearching = deferredQuery.trim() !== "" || filterKelas !== null || filterLevel !== null;

  // Penyaringan data yang dioptimasi untuk respons instan
  const results = useMemo(() => {
    if (!isSearching) {
      const linkedSet = new Set(linkedStudentIds);
      const linked = allStudents.filter(s => linkedSet.has(s.id));
      if (linked.length > 0) {
        return linked
          .slice()
          .sort((a, b) => b.halaman_terakhir - a.halaman_terakhir)
          .slice(0, 8);
      }
      return allStudents
        .slice()
        .sort((a, b) => b.halaman_terakhir - a.halaman_terakhir)
        .slice(0, 8);
    }

    const cleanQuery = deferredQuery.trim().toLowerCase();
    const matched: Student[] = [];

    for (let i = 0; i < searchIndex.length; i++) {
      const item = searchIndex[i];
      const s = item.student;

      if (filterKelas !== null && s.kelas !== filterKelas) continue;
      if (filterLevel !== null && s.level !== filterLevel) continue;
      if (cleanQuery && !item.searchTarget.includes(cleanQuery)) continue;

      matched.push(s);
      if (matched.length >= 20) break; // Batasi 20 hasil agar rendering super ringan
    }

    return matched;
  }, [allStudents, searchIndex, isSearching, deferredQuery, filterKelas, filterLevel, linkedStudentIds]);

  // Reset index terpilih jika hasil berubah
  useEffect(() => {
    setSelectedIndex(0);
  }, [deferredQuery, filterKelas, filterLevel]);

  const handleSelect = (s: Student) => {
    inputRef.current?.blur();
    (document.activeElement as HTMLElement | null)?.blur?.();
    onClose();
    navigate(`/student/${s.id}`);
  };

  // Navigasi keyboard (Arrow Up, Arrow Down, Enter, Escape) untuk PC & Laptop
  useEffect(() => {
    if (!open) return;

    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex(prev => (results.length > 0 ? (prev + 1) % results.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex(prev => (results.length > 0 ? (prev - 1 + results.length) % results.length : 0));
      } else if (e.key === "Enter") {
        if (results.length > 0 && results[selectedIndex]) {
          e.preventDefault();
          handleSelect(results[selectedIndex]);
        }
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, results, selectedIndex, onClose]);

  // Scroll otomatis ke item yang dipilih saat navigasi panah di PC
  useEffect(() => {
    if (listRef.current) {
      const activeEl = listRef.current.querySelector<HTMLElement>(`[data-index="${selectedIndex}"]`);
      if (activeEl) {
        activeEl.scrollIntoView({ block: "nearest" });
      }
    }
  }, [selectedIndex]);

  const activeFilters = (filterKelas !== null ? 1 : 0) + (filterLevel !== null ? 1 : 0);

  const STATUS_COLORS: Record<string, string> = {
    "Lancar": "text-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300",
    "Cukup": "text-blue-700 bg-blue-50 dark:bg-blue-950/50 dark:text-blue-300",
    "Perlu Latihan": "text-amber-700 bg-amber-50 dark:bg-amber-950/50 dark:text-amber-300",
    "Terbata-bata": "text-rose-700 bg-rose-50 dark:bg-rose-950/50 dark:text-rose-300",
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Latar Belakang Gelap Solid Ringan (Bebas GPU Lag) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 z-50"
          />

          {/* Kartu Modal Utama (Responsif HP, Tablet & PC) */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.15 }}
            className="fixed inset-x-3 sm:inset-x-4 top-[4%] sm:top-[8%] mx-auto max-w-2xl z-50 flex flex-col max-h-[92vh] sm:max-h-[82vh]"
          >
            <div className="bg-card rounded-2xl shadow-2xl border border-border flex flex-col min-h-0 overflow-hidden">
              {/* Kolom Pencarian */}
              <div className="flex items-center gap-3 px-4 py-3.5 border-b border-border bg-card">
                <Search className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Cari nama, NIS, atau rombel..."
                  className="flex-1 bg-transparent text-foreground text-base placeholder:text-muted-foreground focus:outline-none"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFilters(f => !f)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      showFilters || activeFilters > 0
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:bg-secondary"
                    }`}
                  >
                    <Filter className="w-3.5 h-3.5" />
                    <span>Filter</span>
                    {activeFilters > 0 && (
                      <span className="w-4 h-4 rounded-full bg-gold text-white text-[10px] flex items-center justify-center font-bold">
                        {activeFilters}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground"
                    title="Tutup (ESC)"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Panel Filter */}
              <AnimatePresence>
                {showFilters && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="overflow-hidden flex-shrink-0"
                  >
                    <div className="px-4 py-3 bg-muted/40 border-b border-border space-y-3">
                      {/* Filter Kelas */}
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Kelas</p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setFilterKelas(null)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                              filterKelas === null
                                ? "bg-primary text-primary-foreground"
                                : "bg-card border border-border text-muted-foreground hover:border-primary hover:text-primary"
                            }`}
                          >
                            Semua
                          </button>
                          {KELAS_OPTIONS.map(k => (
                            <button
                              type="button"
                              key={k}
                              onClick={() => setFilterKelas(filterKelas === k ? null : k)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                filterKelas === k
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-card border border-border text-muted-foreground hover:border-primary hover:text-primary"
                              }`}
                            >
                              Kelas {k}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Filter Level */}
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Level Bacaan</p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setFilterLevel(null)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                              filterLevel === null
                                ? "bg-primary text-primary-foreground"
                                : "bg-card border border-border text-muted-foreground hover:border-primary hover:text-primary"
                            }`}
                          >
                            Semua
                          </button>
                          {LEVELS.map(l => (
                            <button
                              type="button"
                              key={l}
                              onClick={() => setFilterLevel(filterLevel === l ? null : l)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                                filterLevel === l
                                  ? LEVEL_COLORS[l] + " ring-2 ring-primary/40"
                                  : LEVEL_COLORS[l] + " opacity-60 hover:opacity-100"
                              }`}
                            >
                              {l}
                            </button>
                          ))}
                        </div>
                      </div>

                      {activeFilters > 0 && (
                        <button
                          type="button"
                          onClick={() => { setFilterKelas(null); setFilterLevel(null); }}
                          className="text-xs text-destructive hover:underline font-medium"
                        >
                          Reset semua filter
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Daftar Hasil (Elemen Cepat & Bersih untuk Semua Layar) */}
              <div className="overflow-y-auto scrollbar-thin min-h-0 flex-1">
                <div className="px-4 py-2 bg-muted/30 border-b border-border flex items-center justify-between gap-2 sticky top-0 z-10">
                  <p className="text-xs text-muted-foreground">
                    {isSearching ? (
                      <>Menampilkan <span className="font-semibold text-foreground">{results.length}</span> siswa</>
                    ) : (
                      <>Rekomendasi <span className="font-semibold text-foreground">Siswa Aktif</span></>
                    )}
                    {deferredQuery && <> untuk "<span className="font-semibold text-primary">{deferredQuery}</span>"</>}
                    {filterKelas && <> · Kelas <span className="font-semibold">{filterKelas}</span></>}
                    {filterLevel && <> · Level <span className="font-semibold">{filterLevel}</span></>}
                  </p>
                  {isSearching && results.length === 20 && (
                    <span className="text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded font-medium">Batas 20 data</span>
                  )}
                </div>

                {results.length === 0 ? (
                  <div className="py-14 text-center">
                    <BookOpen className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
                    <p className="text-muted-foreground text-sm font-medium">Tidak ada siswa ditemukan</p>
                    <p className="text-muted-foreground/60 text-xs mt-1">Coba kata kunci atau filter lain</p>
                  </div>
                ) : (
                  <ul ref={listRef} className="divide-y divide-border/40">
                    {results.map((s, index) => {
                      const isSelected = index === selectedIndex;
                      return (
                        <li key={s.id}>
                          <button
                            type="button"
                            data-index={index}
                            onClick={() => handleSelect(s)}
                            className={`w-full flex items-center gap-3.5 px-4 py-3 text-left transition-colors group ${
                              isSelected
                                ? "bg-muted/90 dark:bg-muted/60"
                                : "hover:bg-muted/50 active:bg-muted"
                            }`}
                          >
                            {/* Avatar */}
                            <div className="w-9 h-9 rounded-xl bg-gradient-hero flex items-center justify-center flex-shrink-0 shadow-sm">
                              <span className="text-primary-foreground font-bold text-sm">
                                {s.nama.charAt(0)}
                              </span>
                            </div>

                            {/* Info Siswa */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-semibold text-foreground truncate">
                                  {highlightMatch(s.nama, deferredQuery)}
                                </p>
                                <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full font-medium">
                                  Kelas {s.kelas}{s.rombel || ""}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 mt-1 flex-wrap">
                                <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${LEVEL_COLORS[s.level]}`}>
                                  {s.level}
                                </span>
                                {s.status_bacaan && (
                                  <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[s.status_bacaan] || "text-muted-foreground bg-muted"}`}>
                                    {s.status_bacaan}
                                  </span>
                                )}
                                <span className="text-xs text-muted-foreground">Hal. {s.halaman_terakhir}</span>
                                {s.nis && (
                                  <span className="text-[11px] text-muted-foreground/70">NIS: {s.nis}</span>
                                )}
                              </div>
                            </div>

                            {/* Ikon Aksi & Petunjuk Enter di PC */}
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              {isSelected && (
                                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-muted-foreground bg-background border border-border px-1.5 py-0.5 rounded">
                                  <span>Pilih</span>
                                  <CornerDownLeft className="w-3 h-3" />
                                </span>
                              )}
                              <ChevronRight className="w-4 h-4 text-muted-foreground/40 group-hover:text-primary transition-colors" />
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Bilah Petunjuk Bawah */}
              <div className="px-4 py-2 border-t border-border bg-muted/20 flex items-center justify-between flex-shrink-0 text-xs text-muted-foreground">
                <span className="sm:hidden">Klik siswa untuk buka profil</span>
                <div className="hidden sm:flex items-center gap-3">
                  <span>Navigasi: <kbd className="bg-muted border border-border px-1 py-0.5 rounded text-[11px]">↑</kbd> <kbd className="bg-muted border border-border px-1 py-0.5 rounded text-[11px]">↓</kbd></span>
                  <span>Buka: <kbd className="bg-muted border border-border px-1 py-0.5 rounded text-[11px]">Enter</kbd></span>
                </div>
                <div className="flex items-center gap-1">
                  <span>Tutup:</span>
                  <kbd className="bg-muted border border-border px-1.5 py-0.5 rounded text-[11px]">ESC</kbd>
                </div>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

// Helper sorot kata pencarian
const highlightMatch = (text: string, query: string) => {
  if (!query.trim()) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-gold/30 text-foreground rounded px-0.5">{text.slice(idx, idx + query.length)}</mark>
      {text.slice(idx + query.length)}
    </>
  );
};

export default GlobalSearch;

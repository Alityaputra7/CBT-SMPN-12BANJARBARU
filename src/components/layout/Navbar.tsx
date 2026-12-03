import React from 'react';
import { UserRole, UserAccount, Student } from '../../types/cbt';
import { LogOut, ShieldCheck } from 'lucide-react';

interface NavbarProps {
  currentRole: UserRole | null;
  currentUser: UserAccount | null;
  currentStudent: Student | null;
  activeSection: string;
  onNavigate: (section: string) => void;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentRole,
  currentUser,
  currentStudent,
  activeSection,
  onNavigate,
  onLogout
}) => {
  const roleLabel =
    currentRole === 'operator'
      ? 'Operator CBT'
      : currentRole === 'guru'
        ? 'Guru Mapel'
        : currentRole === 'siswa'
          ? 'Peserta Ujian'
          : null;

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-40 print:hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Official Brand Wordmark */}
        <div
          onClick={() => onNavigate(currentRole ? currentRole : 'login')}
          className="flex items-center gap-2.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <div className="w-8 h-8 rounded-full bg-white p-0.5 border border-slate-200 shadow-xs flex items-center justify-center overflow-hidden">
            <img
              src="/assets/aistudio/IMG-20261025-WA0001_14b3123f.jpg"
              alt="Logo SMPN 12 Banjarbaru"
              className="w-full h-full object-contain rounded-full"
            />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900">
            CBT SMPN 12 Banjarbaru
          </span>
        </div>

        {/* Zone 2: Strictly Role-Gated Navigation (ZERO unauthenticated module shortcuts) */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          {!currentRole && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSection === 'login' ? 'text-blue-600 font-semibold' : ''
                }`}
              >
                Login Portal
              </button>
              <button
                type="button"
                onClick={() => onNavigate('panduan')}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSection === 'panduan' ? 'text-blue-600 font-semibold' : ''
                }`}
              >
                Panduan &amp; SOP
              </button>
            </>
          )}

          {currentRole === 'operator' && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('operator')}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSection === 'operator' ? 'text-blue-600 font-semibold' : ''
                }`}
              >
                Dashboard Operator
              </button>
              <button
                type="button"
                onClick={() => onNavigate('overview')}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSection === 'overview' ? 'text-blue-600 font-semibold' : ''
                }`}
              >
                Arsitektur &amp; ERD
              </button>
              <button
                type="button"
                onClick={() => onNavigate('panduan')}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSection === 'panduan' ? 'text-blue-600 font-semibold' : ''
                }`}
              >
                Panduan &amp; SOP
              </button>
            </>
          )}

          {currentRole === 'guru' && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('guru')}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSection === 'guru' ? 'text-blue-600 font-semibold' : ''
                }`}
              >
                Modul Guru
              </button>
              <button
                type="button"
                onClick={() => onNavigate('panduan')}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSection === 'panduan' ? 'text-blue-600 font-semibold' : ''
                }`}
              >
                Panduan &amp; SOP
              </button>
            </>
          )}

          {currentRole === 'siswa' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1 rounded-lg">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              <span>Ruang Ujian Siswa Aktif</span>
            </span>
          )}
        </nav>

        {/* Zone 3: Authenticated Session Badge & Official Logout */}
        <div className="flex items-center gap-2.5 shrink-0">
          {currentRole ? (
            <div className="flex items-center gap-3">
              <div className="hidden sm:flex flex-col items-end leading-tight">
                <span className="text-xs text-slate-800 font-semibold">
                  {currentRole === 'siswa' && currentStudent
                    ? `${currentStudent.name} (${currentStudent.className})`
                    : currentUser
                      ? currentUser.name
                      : currentRole}
                </span>
                {roleLabel && (
                  <span className="text-[10px] text-slate-500 font-medium">{roleLabel}</span>
                )}
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Masuk Portal
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

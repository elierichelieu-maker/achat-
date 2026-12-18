import React from 'react';
import { Seller } from '../../types';
import { X, ShieldCheck, Crown, UserCheck, LogOut, Mail } from 'lucide-react';

interface UserLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  sellers: Seller[];
  currentUser: Seller | null;
  authEmail?: string | null;
  authDisplayName?: string | null;
  userRole: 'admin' | 'seller';
  onSelectSellerProfile: (user: Seller) => void;
  onSignOut: () => void;
}

/**
 * Modale de session Google & attribution vendeur.
 * L'authentification réelle repose exclusivement sur Google Sign-In (aucun mot de passe local).
 */
export const UserLoginModal: React.FC<UserLoginModalProps> = ({
  isOpen,
  onClose,
  sellers,
  currentUser,
  authEmail,
  authDisplayName,
  userRole,
  onSelectSellerProfile,
  onSignOut,
}) => {
  if (!isOpen) return null;

  const isAdmin = userRole === 'admin';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-600/20 text-amber-400 border border-amber-500/30">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Session Google &amp; Profil</h2>
              <p className="text-xs text-slate-300">Authentification sécurisée active</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900 truncate">
                {authDisplayName || currentUser?.name || 'Utilisateur Google'}
              </span>
              {isAdmin ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold shrink-0">
                  <Crown className="w-3 h-3" />
                  Administrateur
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-xs font-bold shrink-0">
                  Vendeur
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <Mail className="w-3.5 h-3.5 text-slate-400" />
              <span className="truncate">{authEmail || currentUser?.email || '—'}</span>
            </div>
          </div>

          {isAdmin ? (
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Profil commercial actif (attribution des ventes)
              </label>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {sellers.map((seller) => {
                  const active = currentUser?.id === seller.id;
                  return (
                    <button
                      key={seller.id}
                      type="button"
                      onClick={() => {
                        onSelectSellerProfile(seller);
                        onClose();
                      }}
                      className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-xs transition cursor-pointer ${
                        active ? 'bg-amber-50 text-amber-950 font-bold' : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="block truncate">{seller.name}</span>
                        <span className="text-[11px] text-slate-500 block truncate">{seller.role}</span>
                      </div>
                      {active && <UserCheck className="w-4 h-4 text-amber-600 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-600 bg-blue-50/70 border border-blue-200 rounded-xl p-3">
              Votre accès Vendeur est lié à votre compte Google. Contactez un Administrateur pour modifier votre rôle ou vos permissions.
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                onClose();
                onSignOut();
              }}
              className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Se déconnecter</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { ShieldCheck, Lock, AlertTriangle, Loader2, BarChart3, Receipt, ArrowLeftRight } from 'lucide-react';
import { WaterBottleLogo } from '../common/WaterBottleLogo';
import { signInWithGoogleWorkspace } from '../../services/authService';

interface GoogleAuthGateProps {
  companyName?: string;
  initialError?: string | null;
}

/**
 * Écran de connexion Google obligatoire avant d'accéder aux données protégées de l'application.
 */
export const GoogleAuthGate: React.FC<GoogleAuthGateProps> = ({
  companyName = 'OptiVente Pro',
  initialError = null,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const handleSignIn = async () => {
    setIsLoading(true);
    setError(null);
    try {
      await signInWithGoogleWorkspace();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Connexion annulée. Veuillez réessayer pour accéder à l’application.');
      } else if (code === 'auth/popup-blocked') {
        setError('La fenêtre de connexion Google a été bloquée par le navigateur. Autorisez les fenêtres contextuelles puis réessayez.');
      } else {
        const message = err instanceof Error ? err.message : 'Échec de la connexion Google.';
        setError(message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-lg overflow-hidden">
        <div className="bg-slate-900 text-white p-6 sm:p-8 space-y-3">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
              <WaterBottleLogo className="w-6 h-6 text-white" />
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">
                {companyName}
              </h1>
              <p className="text-xs text-slate-300">
                Distribution Boissons, Consignes &amp; Bureau de Change
              </p>
            </div>
          </div>
          <p className="text-sm text-slate-200 leading-relaxed pt-2">
            Connectez-vous avec votre compte Google professionnel pour accéder aux ventes, stocks, factures, bureau de change et rapports Google Drive.
          </p>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-700">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Ventes &amp; Crédits</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Change USD/DOP</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Clôture &amp; Drive</span>
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col items-center gap-3 py-2">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={isLoading}
              className="gsi-material-button w-full sm:w-auto min-w-[260px]"
            >
              <div className="gsi-material-button-state"></div>
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
                  ) : (
                    <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="block w-full h-full">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  )}
                </div>
                <span className="gsi-material-button-contents">
                  {isLoading ? 'Connexion en cours...' : 'Se connecter avec Google'}
                </span>
              </div>
            </button>

            <p className="text-[11px] text-slate-500 text-center max-w-sm">
              Une seule connexion active à la fois vos accès sécurisés aux données et à votre espace Google Drive (jeton conservé en mémoire uniquement).
            </p>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Rôles Administrateur &amp; Vendeur</span>
            </span>
            <span className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>Accès chiffré Firebase</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

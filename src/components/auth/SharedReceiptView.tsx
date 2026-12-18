import React from 'react';
import { Printer, CheckCircle2, Clock, XCircle, ArrowLeft, Phone, Building2 } from 'lucide-react';
import { ShareableReceiptPayload } from '../../utils/shareableReceipt';
import { formatHTG } from '../../utils/formatters';
import { WaterBottleLogo } from '../common/WaterBottleLogo';

interface SharedReceiptViewProps {
  payload: ShareableReceiptPayload;
}

/**
 * Vue publique en lecture seule affichée lorsqu'un client ouvre un lien ?recu=...
 * Ne nécessite aucun compte employé et n'interroge pas Firestore.
 */
export const SharedReceiptView: React.FC<SharedReceiptViewProps> = ({ payload }) => {
  const formattedDate = (() => {
    try {
      return new Date(payload.date).toLocaleString('fr-FR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return payload.date;
    }
  })();

  const handleGoHome = () => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('recu');
      window.location.href = url.toString();
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="no-print flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleGoHome}
            className="px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Accès Espace Équipe</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimer ce reçu</span>
          </button>
        </div>

        <article className="printable-document bg-white border border-slate-200 rounded-2xl shadow-md p-6 sm:p-8 space-y-6">
          <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
                <WaterBottleLogo className="w-5 h-5 text-white" />
              </span>
              <div>
                <h1 className="text-xl font-bold text-slate-900">{payload.companyName}</h1>
                {payload.companyAddress && (
                  <p className="text-xs text-slate-600 mt-0.5">{payload.companyAddress}</p>
                )}
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                  {payload.companyPhone && (
                    <span className="flex items-center gap-1">
                      <Phone className="w-3 h-3" />
                      {payload.companyPhone}
                    </span>
                  )}
                  {payload.companySiret && <span>NIF : {payload.companySiret}</span>}
                </div>
              </div>
            </div>

            <div className="sm:text-right">
              <span className="text-xs uppercase tracking-wider text-slate-500 font-bold block">
                {payload.kind === 'sale' ? 'Facture Client' : 'Reçu Bureau de Change'}
              </span>
              <span className="text-lg font-bold text-amber-700 tabular-nums block">
                {payload.kind === 'sale' ? payload.invoiceNumber : payload.receiptNumber}
              </span>
              <span className="text-xs text-slate-500 block mt-0.5">{formattedDate}</span>
            </div>
          </header>

          {payload.kind === 'sale' ? (
            <>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] uppercase text-slate-500 font-bold block">Facturé à</span>
                  <span className="text-base font-bold text-slate-900 block">{payload.customerName}</span>
                  {payload.customerCompany && (
                    <span className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                      <Building2 className="w-3.5 h-3.5" />
                      {payload.customerCompany}
                    </span>
                  )}
                </div>
                <div className="sm:text-right">
                  {payload.status === 'cancelled' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold">
                      <XCircle className="w-3.5 h-3.5" />
                      Annulée
                    </span>
                  ) : payload.remainingBalance <= 0.01 ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Payée
                    </span>
                  ) : payload.paidAmount > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold">
                      <Clock className="w-3.5 h-3.5" />
                      Paiement partiel
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold">
                      <Clock className="w-3.5 h-3.5" />
                      En attente
                    </span>
                  )}
                  <span className="text-xs text-slate-500 block mt-1">
                    Vendeur : {payload.sellerName}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-white text-xs">
                      <th className="py-2 px-3">Désignation</th>
                      <th className="py-2 px-3 text-center">Qté</th>
                      <th className="py-2 px-3 text-right">P.U.</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {payload.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 px-3 text-slate-900">{it.name}</td>
                        <td className="py-2.5 px-3 text-center tabular-nums">{it.quantity}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatHTG(it.unitPrice)}</td>
                        <td className="py-2.5 px-3 text-right font-bold tabular-nums">{formatHTG(it.totalPrice)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <div className="w-full sm:w-72 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Total HT</span>
                    <span className="tabular-nums font-semibold">{formatHTG(payload.totalHT)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">TVA ({Math.round(payload.taxRate * 100)}%)</span>
                    <span className="tabular-nums">{formatHTG(payload.totalTTC - payload.totalHT)}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-slate-900 border-t border-slate-300 pt-2">
                    <span>Total TTC</span>
                    <span className="tabular-nums">{formatHTG(payload.totalTTC)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 text-xs font-semibold">
                    <span>Déjà encaissé</span>
                    <span className="tabular-nums">{formatHTG(payload.paidAmount)}</span>
                  </div>
                  {payload.remainingBalance > 0.01 && (
                    <div className="flex justify-between text-rose-700 font-bold border-t border-slate-200 pt-1.5">
                      <span>Solde restant dû</span>
                      <span className="tabular-nums">{formatHTG(payload.remainingBalance)}</span>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <span className="text-[11px] uppercase text-slate-500 font-bold block">Client / Bénéficiaire</span>
                <span className="text-base font-bold text-slate-900 block mt-0.5">{payload.clientName}</span>
                {payload.clientPhone && (
                  <span className="text-xs text-slate-600 block mt-0.5">Tél : {payload.clientPhone}</span>
                )}
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 text-sm">
                <div className="p-3.5 flex justify-between">
                  <span className="text-slate-600">Opération</span>
                  <span className="font-bold text-slate-900">{payload.fromCurrency} → {payload.toCurrency}</span>
                </div>
                <div className="p-3.5 flex justify-between">
                  <span className="text-slate-600">Montant remis</span>
                  <span className="font-bold tabular-nums">{payload.amountFrom.toLocaleString('fr-FR')} {payload.fromCurrency}</span>
                </div>
                <div className="p-3.5 flex justify-between">
                  <span className="text-slate-600">Taux appliqué</span>
                  <span className="tabular-nums">1 {payload.fromCurrency} = {payload.rateApplied.toFixed(2)}</span>
                </div>
                <div className="p-3.5 flex justify-between bg-amber-50/60">
                  <span className="font-bold text-slate-900">Contre-valeur</span>
                  <span className="font-bold text-amber-800 text-base tabular-nums">
                    {payload.amountTo.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {payload.toCurrency}
                  </span>
                </div>
                {typeof payload.billAmountHTG === 'number' && payload.billAmountHTG > 0 && (
                  <>
                    <div className="p-3.5 flex justify-between">
                      <span className="text-slate-600">Facture HTG</span>
                      <span className="tabular-nums">{formatHTG(payload.billAmountHTG)}</span>
                    </div>
                    <div className="p-3.5 flex justify-between">
                      <span className="text-slate-600">Monnaie rendue</span>
                      <span className="font-bold text-emerald-700 tabular-nums">{formatHTG(payload.changeReturnedHTG || 0)}</span>
                    </div>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-500">Caissier : {payload.operator}</p>
            </div>
          )}

          <footer className="border-t border-slate-200 pt-4 text-center text-xs text-slate-500">
            Merci de votre confiance. Ce reçu numérique est généré par {payload.companyName}.
          </footer>
        </article>
      </div>
    </div>
  );
};

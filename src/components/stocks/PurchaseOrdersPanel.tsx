import React, { useMemo, useState } from 'react';
import {
  AppSettings,
  Product,
  PurchaseOrder,
  PurchaseOrderItem,
  getEffectiveStockThreshold,
} from '../../types';
import { formatHTG, formatDateFR } from '../../utils/formatters';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Download,
  PackagePlus,
  Plus,
  Printer,
  Send,
  Trash2,
  X,
} from 'lucide-react';

interface PurchaseOrdersPanelProps {
  products: Product[];
  purchaseOrders: PurchaseOrder[];
  settings?: AppSettings;
  onSavePurchaseOrder: (order: Omit<PurchaseOrder, 'id' | 'createdBy'> & { id?: string }) => void;
  onUpdateOrderStatus: (poId: string, status: PurchaseOrder['status']) => void;
  onReceivePurchaseOrder: (poId: string) => void;
}

export const PurchaseOrdersPanel: React.FC<PurchaseOrdersPanelProps> = ({
  products,
  purchaseOrders,
  settings,
  onSavePurchaseOrder,
  onUpdateOrderStatus,
  onReceivePurchaseOrder,
}) => {
  const globalDefault = settings?.defaultStockMinAlert ?? 15;
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [supplierName, setSupplierName] = useState('Brasserie Principale');
  const [expectedDate, setExpectedDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().split('T')[0];
  });
  const [notes, setNotes] = useState('');
  const [draftItems, setDraftItems] = useState<PurchaseOrderItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [poToReceive, setPoToReceive] = useState<PurchaseOrder | null>(null);

  const lowStockProducts = useMemo(() => {
    return products
      .map((p) => {
        const { threshold } = getEffectiveStockThreshold(p, globalDefault);
        const suggestedQty = Math.max(p.reorderQuantity || threshold * 2, threshold - p.stock + 5);
        return { product: p, threshold, suggestedQty };
      })
      .filter(({ product, threshold }) => product.stock <= threshold)
      .sort((a, b) => a.product.stock - b.product.stock);
  }, [products, globalDefault]);

  const openCreateFromLowStock = () => {
    const items: PurchaseOrderItem[] = lowStockProducts.map(({ product, suggestedQty }) => ({
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      quantity: suggestedQty,
      unitCost: product.costPrice,
      totalCost: Math.round(suggestedQty * product.costPrice * 100) / 100,
    }));
    setDraftItems(items);
    setSupplierName('Brasserie Principale');
    setNotes('Réapprovisionnement automatique (articles sous seuil)');
    setIsModalOpen(true);
  };

  const openBlankModal = () => {
    setDraftItems([]);
    setSupplierName('');
    setNotes('');
    setIsModalOpen(true);
  };

  const addProductToDraft = () => {
    const product = products.find((p) => p.id === selectedProductId);
    if (!product) return;
    if (draftItems.some((it) => it.productId === product.id)) return;
    const qty = Math.max(1, product.reorderQuantity || 10);
    setDraftItems((prev) => [
      ...prev,
      {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        quantity: qty,
        unitCost: product.costPrice,
        totalCost: Math.round(qty * product.costPrice * 100) / 100,
      },
    ]);
    setSelectedProductId('');
  };

  const updateDraftItem = (productId: string, quantity: number, unitCost: number) => {
    setDraftItems((prev) =>
      prev.map((it) =>
        it.productId === productId
          ? {
              ...it,
              quantity: Math.max(0, quantity),
              unitCost: Math.max(0, unitCost),
              totalCost: Math.round(Math.max(0, quantity) * Math.max(0, unitCost) * 100) / 100,
            }
          : it
      )
    );
  };

  const draftTotal = draftItems.reduce((sum, it) => sum + it.totalCost, 0);

  const handleSubmitPO = (e: React.FormEvent, status: PurchaseOrder['status'] = 'ordered') => {
    e.preventDefault();
    const validItems = draftItems.filter((it) => it.quantity > 0);
    if (!supplierName.trim() || validItems.length === 0) return;
    const year = new Date().getFullYear();
    const suffix = String(Date.now()).slice(-4);
    onSavePurchaseOrder({
      orderNumber: `BC-${year}-${suffix}`,
      supplierName: supplierName.trim(),
      date: new Date().toISOString(),
      expectedDate: expectedDate || undefined,
      status,
      items: validItems,
      totalCost: validItems.reduce((s, it) => s + it.totalCost, 0),
      notes: notes.trim() || undefined,
    });
    setIsModalOpen(false);
  };

  const handleExportReorderCsv = () => {
    const headers = ['SKU', 'Produit', 'Catégorie', 'Stock Actuel', 'Seuil', 'Qté Suggérée', 'Coût Unitaire (HTG)', 'Total Estimé (HTG)'];
    const rows = lowStockProducts.map(({ product, threshold, suggestedQty }) => [
      product.sku,
      `"${product.name.replace(/"/g, '""')}"`,
      `"${product.category}"`,
      product.stock,
      threshold,
      suggestedQty,
      product.costPrice,
      Math.round(suggestedQty * product.costPrice),
    ]);
    const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `liste_reappro_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Liste automatique de réapprovisionnement */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
              <span>Articles à Réapprovisionner ({lowStockProducts.length})</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Produits en rupture ou sous leur seuil d&apos;alerte avec quantités suggérées.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {lowStockProducts.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportReorderCsv}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Exporter CSV</span>
                </button>
                <button
                  type="button"
                  onClick={openCreateFromLowStock}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>Générer Bon de Commande</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={openBlankModal}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nouveau Bon</span>
            </button>
          </div>
        </div>

        {lowStockProducts.length === 0 ? (
          <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>Tous les stocks sont au-dessus de leurs seuils d&apos;alerte.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-2.5 px-3">Produit</th>
                  <th className="py-2.5 px-3 text-center">Stock Actuel</th>
                  <th className="py-2.5 px-3 text-center">Seuil</th>
                  <th className="py-2.5 px-3 text-center">Qté Suggérée</th>
                  <th className="py-2.5 px-3 text-right">Coût Estimé</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lowStockProducts.map(({ product, threshold, suggestedQty }) => (
                  <tr key={product.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3">
                      <span className="font-bold text-slate-900 block">{product.name}</span>
                      <span className="text-[11px] text-slate-500">{product.sku} · {product.volume}</span>
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold tabular-nums">
                      <span className={product.stock === 0 ? 'text-rose-700' : 'text-amber-700'}>
                        {product.stock}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums text-slate-600">{threshold}</td>
                    <td className="py-2.5 px-3 text-center font-bold tabular-nums text-indigo-700">{suggestedQty}</td>
                    <td className="py-2.5 px-3 text-right font-bold tabular-nums text-slate-900">
                      {formatHTG(suggestedQty * product.costPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Historique des bons de commande fournisseurs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-indigo-600" />
              <span>Bons de Commande Fournisseurs ({purchaseOrders.length})</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Suivez vos commandes de l&apos;émission jusqu&apos;à la réception automatique en stock.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimer</span>
          </button>
        </div>

        {purchaseOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
            Aucun bon de commande fournisseur enregistré pour le moment.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-2.5 px-3">N° BC</th>
                  <th className="py-2.5 px-3">Fournisseur</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3 text-center">Lignes</th>
                  <th className="py-2.5 px-3 text-right">Total HTG</th>
                  <th className="py-2.5 px-3 text-center">Statut</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {purchaseOrders.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3 font-bold text-slate-900 tabular-nums">{po.orderNumber}</td>
                    <td className="py-3 px-3 text-slate-800">{po.supplierName}</td>
                    <td className="py-3 px-3 text-slate-600">{formatDateFR(po.date)}</td>
                    <td className="py-3 px-3 text-center tabular-nums">{po.items.length}</td>
                    <td className="py-3 px-3 text-right font-bold tabular-nums">{formatHTG(po.totalCost)}</td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-semibold border ${
                          po.status === 'received'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : po.status === 'ordered'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : po.status === 'cancelled'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {po.status === 'received'
                          ? 'Réceptionné'
                          : po.status === 'ordered'
                          ? 'Commandé'
                          : po.status === 'cancelled'
                          ? 'Annulé'
                          : 'Brouillon'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {po.status === 'draft' && (
                          <button
                            type="button"
                            onClick={() => onUpdateOrderStatus(po.id, 'ordered')}
                            className="px-2.5 py-1 rounded bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                            <span>Commander</span>
                          </button>
                        )}
                        {(po.status === 'draft' || po.status === 'ordered') && (
                          <button
                            type="button"
                            onClick={() => setPoToReceive(po)}
                            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Réceptionner</span>
                          </button>
                        )}
                        {(po.status === 'draft' || po.status === 'ordered') && (
                          <button
                            type="button"
                            onClick={() => onUpdateOrderStatus(po.id, 'cancelled')}
                            className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-semibold cursor-pointer"
                          >
                            Annuler
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modale Création Bon de Commande */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={(e) => handleSubmitPO(e, 'ordered')}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Nouveau Bon de Commande Fournisseur</h3>
              <button type="button" onClick={() => setIsModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fournisseur *</label>
                <input
                  type="text"
                  required
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Ex: Brana / DistriBoissons Import"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Livraison prévue</label>
                <input
                  type="date"
                  value={expectedDate}
                  onChange={(e) => setExpectedDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              >
                <option value="">Ajouter un article au bon...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Stock: {p.stock})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={addProductToDraft}
                disabled={!selectedProductId}
                className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
              >
                Ajouter
              </button>
            </div>

            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {draftItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">Aucun article sélectionné.</div>
              ) : (
                draftItems.map((it) => (
                  <div key={it.productId} className="p-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-slate-900 block truncate">{it.productName}</span>
                      <span className="text-[11px] text-slate-500">{it.sku}</span>
                    </div>
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) => updateDraftItem(it.productId, Number(e.target.value) || 0, it.unitCost)}
                      className="w-20 px-2 py-1 border border-slate-300 rounded text-center tabular-nums"
                      aria-label="Quantité"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={it.unitCost}
                      onChange={(e) => updateDraftItem(it.productId, it.quantity, Number(e.target.value) || 0)}
                      className="w-24 px-2 py-1 border border-slate-300 rounded text-right tabular-nums"
                      aria-label="Coût unitaire"
                    />
                    <span className="w-24 text-right font-bold tabular-nums">{formatHTG(it.totalCost)}</span>
                    <button
                      type="button"
                      onClick={() => setDraftItems((prev) => prev.filter((x) => x.productId !== it.productId))}
                      className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Instructions de livraison, référence devis..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <span className="text-sm font-bold text-slate-900 tabular-nums">
                Total estimé : {formatHTG(draftTotal)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => handleSubmitPO(e, 'draft')}
                  disabled={draftItems.length === 0 || !supplierName.trim()}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Enregistrer Brouillon
                </button>
                <button
                  type="submit"
                  disabled={draftItems.length === 0 || !supplierName.trim()}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  Valider la Commande
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation de réception en stock */}
      {poToReceive && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Confirmer la réception de {poToReceive.orderNumber} ?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Les quantités des {poToReceive.items.length} lignes seront immédiatement ajoutées au stock et enregistrées dans le journal des mouvements.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPoToReceive(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  onReceivePurchaseOrder(poToReceive.id);
                  setPoToReceive(null);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                Confirmer &amp; Mettre en stock
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

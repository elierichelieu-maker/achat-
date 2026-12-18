export interface Product {
  id: string;
  sku: string;
  name: string;
  category: 'Boissons Gazeuses' | 'Bières & Cidres' | 'Vins & Champagnes' | 'Spiritueux' | 'Eaux & Tonics';
  costPrice: number; // Prix d'achat unitaire (HTG)
  salePrice: number; // Prix de vente HT unitaire (HTG)
  stock: number;
  minStockAlert: number;
  customAlertThreshold?: number; // Seuil d'alerte personnalisé par produit (prioritaire sur le seuil global)
  reorderQuantity: number;
  alcoholDegree: number; // ex: 0.0% pour sodas/eaux, 5.0% pour bières, 12.5% pour vins, 40% pour spiritueux
  volume: string; // ex: "Pack 24×33cl", "Fût 30L", "Carton 6×75cl", "Bouteille 70cl"
  isConsigne?: boolean; // Fûts ou casiers avec consigne
  expirationDate?: string; // Date de péremption / DLUO (YYYY-MM-DD)
  batchNumber?: string; // Numéro de lot fournisseur
  updatedAt: string;
}

export function getEffectiveStockThreshold(
  product: Product,
  globalDefaultThreshold = 15
): { threshold: number; isCustom: boolean } {
  if (
    typeof product.customAlertThreshold === 'number' &&
    !isNaN(product.customAlertThreshold) &&
    product.customAlertThreshold > 0
  ) {
    return { threshold: product.customAlertThreshold, isCustom: true };
  }
  const fallback =
    typeof product.minStockAlert === 'number' && product.minStockAlert > 0
      ? product.minStockAlert
      : globalDefaultThreshold;
  return { threshold: fallback, isCustom: false };
}

export interface Seller {
  id: string;
  name: string;
  role: string;
  email: string;
  avatar: string;
  targetMonthlyRevenue: number;
  commissionRate: number; // ex: 0.05 pour 5%
  phone: string;
  status?: 'Actif' | 'Inactif';
  lastLogin?: string;
  password?: string; // Mot de passe pour connexion espace utilisateur (par email ou téléphone)
  isAdmin?: boolean; // Accès administrateur complet à toutes les fonctionnalités
}

export function isUserAdmin(seller: Seller | null | undefined): boolean {
  if (!seller) return false;
  if (seller.isAdmin === true) return true;
  const roleLower = (seller.role || '').toLowerCase();
  if (
    roleLower.includes('admin') ||
    roleLower.includes('direct') ||
    roleLower.includes('gérant') ||
    roleLower.includes('gerant') ||
    roleLower.includes('fondateur')
  ) {
    return true;
  }
  const emailLower = (seller.email || '').toLowerCase().trim();
  if (
    emailLower === 'elierichelieu@gmail.com' ||
    emailLower === 'admin@optiboissons.fr' ||
    emailLower === 'admin@optivente.com' ||
    emailLower === 'admin@distriboissons.fr'
  ) {
    return true;
  }
  return false;
}

export interface SaleItem {
  productId: string;
  productName: string;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  totalPrice: number;
  totalCost: number;
  profit: number;
  marginPercent: number;
}

export interface PaymentRecord {
  id: string;
  date: string; // ISO string
  amount: number; // HTG
  method: 'carte' | 'virement' | 'especes' | 'traite';
  note?: string;
  operator: string;
}

export interface Sale {
  id: string;
  invoiceNumber: string;
  date: string; // ISO string
  dueDate?: string; // Date d'échéance
  sellerId: string;
  sellerName: string;
  customerName: string;
  customerCompany?: string;
  items: SaleItem[];
  totalHT: number;
  taxRate: number; // e.g. 0.20
  totalTTC: number;
  totalCost: number;
  netProfit: number;
  marginPercent: number;
  status: 'completed' | 'pending' | 'cancelled';
  paymentMethod: 'carte' | 'virement' | 'especes' | 'traite';
  paidAmount?: number;
  payments?: PaymentRecord[];
  notes?: string;
}

export function getSalePaymentSummary(sale: Sale): {
  paidAmount: number;
  remainingBalance: number;
  isPartiallyPaid: boolean;
  isFullyPaid: boolean;
} {
  const total = Math.max(0, sale.totalTTC || 0);
  if (sale.status === 'cancelled') {
    return { paidAmount: 0, remainingBalance: 0, isPartiallyPaid: false, isFullyPaid: false };
  }
  const paymentsSum = Array.isArray(sale.payments)
    ? sale.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    : null;
  let paid = 0;
  if (paymentsSum !== null && paymentsSum > 0) {
    paid = Math.min(total, paymentsSum);
  } else if (typeof sale.paidAmount === 'number' && !Number.isNaN(sale.paidAmount)) {
    paid = Math.min(total, Math.max(0, sale.paidAmount));
  } else if (sale.status === 'completed') {
    paid = total;
  }
  const remaining = Math.max(0, Math.round((total - paid) * 100) / 100);
  const isFullyPaid = sale.status === 'completed' || remaining <= 0.01;
  const isPartiallyPaid = !isFullyPaid && paid > 0.01;
  return {
    paidAmount: Math.round(paid * 100) / 100,
    remainingBalance: remaining,
    isPartiallyPaid,
    isFullyPaid,
  };
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: 'in' | 'out' | 'adjustment';
  quantity: number;
  previousStock: number;
  newStock: number;
  reason: string;
  date: string;
  operator: string;
}

export interface Customer {
  id: string;
  name: string; // Contact direct (ex: Julien Tavernier)
  company: string; // Établissement (ex: Brasserie du Port)
  type: 'Brasserie' | 'Bar / Pub' | 'Restaurant' | 'Hôtel' | 'Caviste' | 'Événementiel' | 'Autre';
  email: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  activeKegsConsigned: number; // Fûts inox consignés en circulation chez le client
  activeCratesConsigned?: number; // Casiers/caisses consignés en circulation chez le client
  totalSpent: number; // Total facturé cumulé (HTG)
  creditLimit: number; // Encours client autorisé (HTG)
  paymentTerms: 'Immédiat' | '30 jours fin de mois' | '45 jours' | 'Comptant à la livraison';
  notes?: string;
  createdAt: string;
}

export interface ConsignmentReturn {
  id: string;
  date: string; // ISO string
  customerId: string;
  customerName: string;
  customerCompany: string;
  kegsReturned: number;
  cratesReturned: number;
  depositUnitKeg: number;
  depositUnitCrate: number;
  refundAmount: number;
  condition: 'bon' | 'endommage';
  notes?: string;
  operator: string;
}

export interface CashCloseout {
  id: string;
  date: string; // YYYY-MM-DD
  closedAt: string; // ISO string
  operator: string;
  salesCount: number;
  salesTotalHTG: number;
  salesCashHTG: number;
  salesCardHTG: number;
  salesTransferHTG: number;
  salesTraiteHTG: number;
  partialPaymentsHTG: number;
  exchangeCount: number;
  exchangeInHTG: number;
  exchangeOutHTG: number;
  exchangeInUSD: number;
  exchangeOutUSD: number;
  exchangeInDOP: number;
  exchangeOutDOP: number;
  expectedCashHTG: number;
  countedCashHTG: number;
  countedCashUSD: number;
  countedCashDOP: number;
  varianceHTG: number;
  notes?: string;
  status: 'closed';
}

export interface PurchaseOrderItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
}

export interface PurchaseOrder {
  id: string;
  orderNumber: string;
  supplierName: string;
  date: string; // ISO string
  expectedDate?: string;
  receivedAt?: string;
  status: 'draft' | 'ordered' | 'received' | 'cancelled';
  items: PurchaseOrderItem[];
  totalCost: number;
  notes?: string;
  createdBy: string;
}

export interface UserRoleRecord {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'seller';
  sellerId?: string;
  photoURL?: string;
  updatedAt: string;
}

export interface AppSettings {
  companyName: string;
  companyAddress: string;
  companySiret: string;
  defaultTaxRate: number; // 0.20
  kegConsignmentDepositPrice: number; // ex: 3000 HTG par fût
  crateConsignmentDepositPrice: number; // ex: 500 HTG par caisse
  defaultStockMinAlert: number;
  currency: string;
  contactEmail: string;
  contactPhone: string;
  autoDeductStockOnSale: boolean;
  defaultInvoiceFormat?: 'ticket' | 'a4'; // 'ticket' = Facture Thermique 80mm (défaut), 'a4' = Facture A4
  companyLogo?: string; // Image base64 ou URL du logo d'entreprise
  showLogoOnTicket?: boolean; // Afficher le logo sur les tickets thermiques 80mm (défaut true)
  autoExportMonthlyReports?: boolean; // Export mensuel auto CSV vers Google Drive
  lastMonthlyDriveExport?: string; // YYYY-MM du dernier export mensuel envoyé vers Drive
  updatedAt?: string;
}

export interface ExchangeRateConfig {
  usdToHtgBuy: number; // Taux d'achat USD (ex: 131.50 HTG)
  usdToHtgSell: number; // Taux de vente USD (ex: 133.00 HTG)
  usdToHtgReference: number; // Taux officiel BRH (ex: 132.00 HTG)
  dopToHtgBuy: number; // Taux d'achat DOP (ex: 2.15 HTG)
  dopToHtgSell: number; // Taux de vente DOP (ex: 2.25 HTG)
  dopToHtgReference: number; // Taux de référence DOP (ex: 2.20 HTG)
  lastUpdated: string;
}

export interface ExchangeTransaction {
  id: string;
  receiptNumber?: string;
  date: string;
  type: 'USD_TO_HTG' | 'HTG_TO_USD' | 'DOP_TO_HTG' | 'HTG_TO_DOP' | 'USD_TO_DOP';
  fromCurrency: 'USD' | 'DOP' | 'HTG';
  toCurrency: 'HTG' | 'USD' | 'DOP';
  amountFrom: number;
  rateApplied: number;
  amountTo: number;
  billAmountHTG?: number;
  changeReturnedHTG?: number;
  clientOrBeneficiary?: string;
  clientPhone?: string;
  operator: string;
  notes?: string;
}

export type TimeRange = '7d' | '30d' | '90d' | 'year' | 'all';

export type ActiveTab =
  | 'dashboard'
  | 'inventory'
  | 'customers'
  | 'sales'
  | 'invoices'
  | 'exchange'
  | 'reports'
  | 'users'
  | 'drive'
  | 'settings'
  | 'stocks'
  | 'sellers'
  | 'profitability';

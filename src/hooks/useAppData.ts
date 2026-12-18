import { useState, useEffect, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  Product,
  Seller,
  Sale,
  StockMovement,
  Customer,
  AppSettings,
  ExchangeRateConfig,
  ExchangeTransaction,
  ConsignmentReturn,
  CashCloseout,
  PurchaseOrder,
  UserRoleRecord,
  PaymentRecord,
  getSalePaymentSummary,
} from '../types';
import {
  INITIAL_PRODUCTS,
  INITIAL_SELLERS,
  generateInitialSales,
  INITIAL_MOVEMENTS,
  INITIAL_CUSTOMERS,
  DEFAULT_SETTINGS,
  DEFAULT_EXCHANGE_RATES,
  INITIAL_EXCHANGE_TRANSACTIONS,
} from '../data/mockData';
import {
  productsService,
  sellersService,
  customersService,
  salesService,
  settingsService,
  purchaseOrdersService,
  cashCloseoutsService,
  cloudService,
} from '../services/dataService';
import {
  subscribeToAppAuth,
  subscribeToAllUserRoles,
  updateUserRoleRecord,
} from '../services/authService';
import { STORAGE_KEYS } from '../constants/navigation';

/**
 * Lit une clé JSON depuis localStorage avec repli sécurisé en cas d'erreur de parsing.
 */
function loadFromStorage<T>(key: string, fallback: T, validator?: (parsed: unknown) => boolean): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (validator && !validator(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

/**
 * Hook centralisé de gestion d'état serveur et de synchronisation temps réel (Firestore + cache local).
 * Les abonnements Firestore démarrent exclusivement après authentification Google vérifiée.
 */
export function useAppData() {
  // État d'authentification Google & rôle RBAC
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<'admin' | 'seller'>('seller');
  const [userRoles, setUserRoles] = useState<UserRoleRecord[]>([]);
  const isAdmin = Boolean(authUser && userRole === 'admin');

  // États principaux hydratés immédiatement depuis le cache local
  const [products, setProducts] = useState<Product[]>(() =>
    loadFromStorage(
      STORAGE_KEYS.PRODUCTS,
      INITIAL_PRODUCTS,
      (p) => Array.isArray(p) && p.length > 0 && Boolean((p[0] as Product).category)
    )
  );
  const [sellers, setSellers] = useState<Seller[]>(() =>
    loadFromStorage(STORAGE_KEYS.SELLERS, INITIAL_SELLERS, (s) => Array.isArray(s) && s.length > 0)
  );
  const [sales, setSales] = useState<Sale[]>(() =>
    loadFromStorage(STORAGE_KEYS.SALES, generateInitialSales(), (s) => Array.isArray(s))
  );
  const [movements, setMovements] = useState<StockMovement[]>(() =>
    loadFromStorage(STORAGE_KEYS.MOVEMENTS, INITIAL_MOVEMENTS, (m) => Array.isArray(m))
  );
  const [customers, setCustomers] = useState<Customer[]>(() =>
    loadFromStorage(STORAGE_KEYS.CUSTOMERS, INITIAL_CUSTOMERS, (c) => Array.isArray(c))
  );
  const [settings, setSettings] = useState<AppSettings>(() =>
    loadFromStorage(
      STORAGE_KEYS.SETTINGS,
      DEFAULT_SETTINGS,
      (s) => Boolean(s && typeof s === 'object' && (s as AppSettings).companyName)
    )
  );
  const [exchangeRates, setExchangeRates] = useState<ExchangeRateConfig>(() =>
    loadFromStorage(STORAGE_KEYS.EXCHANGE_RATES, DEFAULT_EXCHANGE_RATES)
  );
  const [exchangeTransactions, setExchangeTransactions] = useState<ExchangeTransaction[]>(() =>
    loadFromStorage(STORAGE_KEYS.EXCHANGE_TRANSACTIONS, INITIAL_EXCHANGE_TRANSACTIONS)
  );
  const [consignmentReturns, setConsignmentReturns] = useState<ConsignmentReturn[]>([]);
  const [cashCloseouts, setCashCloseouts] = useState<CashCloseout[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);

  // États de chargement, erreur et connectivité Cloud
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [isCloudConnected, setIsCloudConnected] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const clearSyncError = useCallback(() => setSyncError(null), []);
  const clearActionSuccess = useCallback(() => setActionSuccess(null), []);

  const notifySuccess = useCallback((message: string) => {
    setActionSuccess(message);
  }, []);

  // Écoute de la session Google et du rôle RBAC associé
  useEffect(() => {
    const unsub = subscribeToAppAuth((state) => {
      setIsAuthReady(state.authReady);
      setAuthUser(state.user);
      setUserRole(state.role);
      if (!state.user) {
        setIsCloudConnected(false);
        setUserRoles([]);
      }
    });
    return () => unsub();
  }, []);

  // Persistance locale hors-ligne
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(products));
    } catch (e) {
      console.error('Erreur sauvegarde locale produits:', e);
    }
  }, [products]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SELLERS, JSON.stringify(sellers));
    } catch (e) {
      console.error('Erreur sauvegarde locale équipe:', e);
    }
  }, [sellers]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SALES, JSON.stringify(sales));
    } catch (e) {
      console.error('Erreur sauvegarde locale ventes:', e);
    }
  }, [sales]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.MOVEMENTS, JSON.stringify(movements));
    } catch (e) {
      console.error('Erreur sauvegarde locale mouvements:', e);
    }
  }, [movements]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(customers));
    } catch (e) {
      console.error('Erreur sauvegarde locale clients:', e);
    }
  }, [customers]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch (e) {
      console.error('Erreur sauvegarde locale paramètres:', e);
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.EXCHANGE_RATES, JSON.stringify(exchangeRates));
    } catch (e) {
      console.error('Erreur sauvegarde locale taux:', e);
    }
  }, [exchangeRates]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.EXCHANGE_TRANSACTIONS, JSON.stringify(exchangeTransactions));
    } catch (e) {
      console.error('Erreur sauvegarde locale transactions change:', e);
    }
  }, [exchangeTransactions]);

  // Abonnements temps réel Firestore uniquement lorsque l'utilisateur est authentifié via Google
  useEffect(() => {
    if (!isAuthReady || !authUser) {
      setIsInitialLoading(false);
      return;
    }

    let active = true;
    setIsInitialLoading(true);

    const markSynced = (fromServer = true) => {
      if (!active) return;
      setIsInitialLoading(false);
      if (fromServer) {
        setIsCloudConnected(true);
        setSyncError(null);
        setLastSyncTime(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
      }
    };

    const handleSnapshotError = (err: Error) => {
      if (!active) return;
      setIsInitialLoading(false);
      setIsCloudConnected(false);
      const rawMsg = err?.message || '';
      if (rawMsg.includes('permission-denied') || rawMsg.includes('insufficient permissions')) {
        setSyncError(
          'Accès refusé par Firestore. Vérifiez que votre compte Google est vérifié et autorisé.'
        );
      } else {
        setSyncError(
          'Connexion Cloud interrompue : mode hors-ligne actif, vos données seront synchronisées dès le retour du réseau.'
        );
      }
    };

    const loadingFallbackTimer = window.setTimeout(() => {
      if (active) setIsInitialLoading(false);
    }, 1500);

    cloudService.ping().then((pingRes) => {
      if (!active) return;
      if (pingRes.connected) {
        setIsCloudConnected(true);
        setSyncError(null);
        setLastSyncTime(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
      } else if (pingRes.errorCode === 'permission-denied') {
        setIsCloudConnected(false);
        setSyncError(
          'Accès refusé par Firestore sur ce déploiement. Vérifiez vos droits et la base configurée.'
        );
      }
    });

    cloudService.seedIfEmpty().catch((err) => {
      if (active) {
        setIsInitialLoading(false);
        handleSnapshotError(err instanceof Error ? err : new Error(String(err)));
      }
    });

    const unsubProducts = productsService.subscribe((prods, fromServer) => {
      if (!active) return;
      setProducts(prods);
      markSynced(fromServer);
    }, handleSnapshotError);

    const unsubSellers = sellersService.subscribe((sels, fromServer) => {
      if (!active) return;
      setSellers(sels);
      markSynced(fromServer);
    }, handleSnapshotError);

    const unsubCustomers = customersService.subscribe((custs, fromServer) => {
      if (!active) return;
      setCustomers(custs);
      markSynced(fromServer);
    }, handleSnapshotError);

    const unsubSales = salesService.subscribeSales((sls, fromServer) => {
      if (!active) return;
      setSales(sls);
      markSynced(fromServer);
    }, handleSnapshotError);

    const unsubMovements = salesService.subscribeMovements((movs, fromServer) => {
      if (!active) return;
      setMovements(movs);
      markSynced(fromServer);
    }, handleSnapshotError);

    const unsubSettings = settingsService.subscribeSettings((sett, fromServer) => {
      if (!active) return;
      setSettings((prev) => {
        if (prev && prev.updatedAt && sett.updatedAt) {
          const prevTime = new Date(prev.updatedAt).getTime();
          const settTime = new Date(sett.updatedAt).getTime();
          if (prevTime > settTime) {
            settingsService.saveSettings(prev).catch(() => {});
            return prev;
          }
        }
        return sett;
      });
      markSynced(fromServer);
    }, handleSnapshotError);

    const unsubRates = settingsService.subscribeExchangeRates((rates, fromServer) => {
      if (!active) return;
      setExchangeRates(rates);
      markSynced(fromServer);
    }, handleSnapshotError);

    const unsubTxs = settingsService.subscribeExchangeTransactions((txs, fromServer) => {
      if (!active) return;
      setExchangeTransactions(txs);
      markSynced(fromServer);
    }, handleSnapshotError);

    const unsubReturns = customersService.subscribeConsignmentReturns((items, fromServer) => {
      if (!active) return;
      setConsignmentReturns(items);
      markSynced(fromServer);
    }, handleSnapshotError);

    const unsubCloseouts = cashCloseoutsService.subscribe((items, fromServer) => {
      if (!active) return;
      setCashCloseouts(items);
      markSynced(fromServer);
    }, handleSnapshotError);

    const unsubPOs = purchaseOrdersService.subscribe((items, fromServer) => {
      if (!active) return;
      setPurchaseOrders(items);
      markSynced(fromServer);
    }, handleSnapshotError);

    return () => {
      active = false;
      window.clearTimeout(loadingFallbackTimer);
      unsubProducts();
      unsubSellers();
      unsubCustomers();
      unsubSales();
      unsubMovements();
      unsubSettings();
      unsubRates();
      unsubTxs();
      unsubReturns();
      unsubCloseouts();
      unsubPOs();
    };
  }, [isAuthReady, authUser?.uid]);

  // Liste complète des rôles Google (réservée aux administrateurs)
  useEffect(() => {
    if (!isAuthReady || !authUser || userRole !== 'admin') {
      setUserRoles([]);
      return;
    }
    const unsub = subscribeToAllUserRoles(
      (list) => setUserRoles(list),
      () => setUserRoles([])
    );
    return () => unsub();
  }, [isAuthReady, authUser?.uid, userRole]);

  // Exécuteur sécurisé des mutations Cloud
  const runMutation = useCallback(async (operation: Promise<unknown>, errorContext: string) => {
    try {
      await operation;
      setSyncError(null);
      setIsCloudConnected(true);
      setLastSyncTime(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
    } catch (error) {
      console.error(errorContext, error);
      setIsCloudConnected(false);
      setSyncError(
        `${errorContext} : les modifications sont conservées localement et seront resynchronisées dès que la connexion sera rétablie.`
      );
    }
  }, []);

  const retryCloudSync = useCallback(async () => {
    setSyncError(null);
    const result = await cloudService.ping();
    setIsCloudConnected(result.connected);
    if (!result.connected) {
      setSyncError(
        result.errorCode === 'permission-denied'
          ? 'Accès Firestore refusé sur ce déploiement.'
          : 'Impossible de joindre le serveur Cloud. Vérifiez votre connexion Internet.'
      );
    } else {
      setLastSyncTime(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
      notifySuccess('Connexion Cloud rétablie avec succès.');
    }
  }, [notifySuccess]);

  // Enregistrer une nouvelle vente et déduire les stocks
  const handleCompleteSale = useCallback(
    (newSale: Sale) => {
      setSales((prev) => [newSale, ...prev]);
      runMutation(salesService.saveSale(newSale), 'Erreur sauvegarde vente');

      const newMovements: StockMovement[] = [];
      setProducts((prevProds) =>
        prevProds.map((prod) => {
          const itemSold = newSale.items.find((it) => it.productId === prod.id);
          if (!itemSold) return prod;

          const prevStock = prod.stock;
          const nextStock = Math.max(0, prod.stock - itemSold.quantity);
          const mov: StockMovement = {
            id: `mov-${Date.now()}-${prod.id}`,
            productId: prod.id,
            productName: prod.name,
            type: 'out',
            quantity: itemSold.quantity,
            previousStock: prevStock,
            newStock: nextStock,
            reason: `Livraison ${newSale.invoiceNumber} (${newSale.customerName})`,
            date: new Date().toISOString(),
            operator: newSale.sellerName,
          };
          newMovements.push(mov);
          runMutation(salesService.saveMovement(mov), 'Erreur mouvement stock');

          const updatedProd: Product = {
            ...prod,
            stock: nextStock,
            updatedAt: new Date().toISOString(),
          };
          runMutation(productsService.save(updatedProd), 'Erreur mise à jour stock produit');
          return updatedProd;
        })
      );

      if (newMovements.length > 0) {
        setMovements((prev) => [...newMovements, ...prev]);
      }

      setCustomers((prevCusts) =>
        prevCusts.map((c) => {
          const matchCompany =
            newSale.customerCompany &&
            c.company.toLowerCase().trim() === newSale.customerCompany.toLowerCase().trim();
          const matchName = c.name.toLowerCase().trim() === newSale.customerName.toLowerCase().trim();
          if (!matchCompany && !matchName) return c;

          const kegsCount = newSale.items.reduce((sum, it) => {
            const prod = products.find((p) => p.id === it.productId);
            return sum + (prod?.isConsigne ? it.quantity : 0);
          }, 0);

          const updatedCust: Customer = {
            ...c,
            totalSpent: c.totalSpent + newSale.totalHT,
            activeKegsConsigned: c.activeKegsConsigned + kegsCount,
          };
          runMutation(customersService.save(updatedCust), 'Erreur mise à jour client');
          return updatedCust;
        })
      );

      notifySuccess(`Vente ${newSale.invoiceNumber} enregistrée et stocks mis à jour.`);
    },
    [products, runMutation, notifySuccess]
  );

  // Enregistrer un acompte / paiement partiel ou solde sur une facture
  const handleRecordSalePayment = useCallback(
    (saleId: string, amount: number, method: Sale['paymentMethod'], note?: string) => {
      if (!Number.isFinite(amount) || amount <= 0) return;
      const operatorName = authUser?.displayName || authUser?.email || 'Caissier';

      setSales((prev) =>
        prev.map((sale) => {
          if (sale.id !== saleId || sale.status === 'cancelled') return sale;
          const summary = getSalePaymentSummary(sale);
          const applied = Math.min(summary.remainingBalance, Math.round(amount * 100) / 100);
          const payment: PaymentRecord = {
            id: `pay-${Date.now()}`,
            date: new Date().toISOString(),
            amount: applied > 0 ? applied : Math.round(amount * 100) / 100,
            method,
            note: note?.trim() || undefined,
            operator: operatorName,
          };
          const existingPayments = Array.isArray(sale.payments) ? sale.payments : [];
          // Conserve un éventuel montant payé historique sans tableau payments
          const seededPayments =
            existingPayments.length === 0 && summary.paidAmount > 0
              ? [
                  {
                    id: `pay-init-${sale.id}`,
                    date: sale.date,
                    amount: summary.paidAmount,
                    method: sale.paymentMethod,
                    note: 'Règlement initial',
                    operator: sale.sellerName,
                  },
                ]
              : existingPayments;

          const nextPayments = [...seededPayments, payment];
          const nextPaid = Math.min(
            sale.totalTTC,
            Math.round(nextPayments.reduce((s, p) => s + p.amount, 0) * 100) / 100
          );
          const isNowPaid = nextPaid >= sale.totalTTC - 0.01;
          const updatedSale: Sale = {
            ...sale,
            payments: nextPayments,
            paidAmount: nextPaid,
            paymentMethod: method,
            status: isNowPaid ? 'completed' : 'pending',
          };
          runMutation(salesService.saveSale(updatedSale), 'Erreur enregistrement paiement partiel');
          notifySuccess(
            isNowPaid
              ? `Facture ${sale.invoiceNumber} intégralement soldée.`
              : `Acompte de ${Math.round(payment.amount).toLocaleString('fr-FR')} HTG enregistré sur ${sale.invoiceNumber}.`
          );
          return updatedSale;
        })
      );
    },
    [authUser, runMutation, notifySuccess]
  );

  // Réapprovisionnement d'un produit
  const handleRestock = useCallback(
    (productId: string, quantity: number, reason = 'Réapprovisionnement Brasserie/Fournisseur') => {
      let targetProdName = '';
      let prevStock = 0;
      let nextStock = 0;

      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== productId) return p;
          targetProdName = p.name;
          prevStock = p.stock;
          nextStock = p.stock + quantity;
          const updated: Product = {
            ...p,
            stock: nextStock,
            updatedAt: new Date().toISOString(),
          };
          runMutation(productsService.save(updated), 'Erreur réapprovisionnement produit');
          return updated;
        })
      );

      const mov: StockMovement = {
        id: `mov-${Date.now()}-${productId}`,
        productId,
        productName: targetProdName,
        type: 'in',
        quantity,
        previousStock: prevStock,
        newStock: nextStock,
        reason,
        date: new Date().toISOString(),
        operator: authUser?.displayName || 'Gestionnaire Entrepôt',
      };
      setMovements((prev) => [mov, ...prev]);
      runMutation(salesService.saveMovement(mov), 'Erreur journal mouvement stock');
      notifySuccess(`+${quantity} unités ajoutées au stock.`);
    },
    [authUser, runMutation, notifySuccess]
  );

  // Ajout d'un produit
  const handleAddProduct = useCallback(
    (newProd: Omit<Product, 'id' | 'updatedAt'>) => {
      const id = `prod-${Date.now()}`;
      const product: Product = {
        ...newProd,
        id,
        updatedAt: new Date().toISOString(),
      };
      setProducts((prev) => [product, ...prev]);
      runMutation(productsService.save(product), 'Erreur création produit');

      if (newProd.stock > 0) {
        const mov: StockMovement = {
          id: `mov-${Date.now()}`,
          productId: id,
          productName: newProd.name,
          type: 'in',
          quantity: newProd.stock,
          previousStock: 0,
          newStock: newProd.stock,
          reason: 'Réception initiale brasserie/embouteilleur',
          date: new Date().toISOString(),
          operator: authUser?.displayName || 'Direction des Approvisionnements',
        };
        setMovements((prev) => [mov, ...prev]);
        runMutation(salesService.saveMovement(mov), 'Erreur mouvement stock initial');
      }
      notifySuccess(`Produit "${newProd.name}" ajouté à l'inventaire.`);
    },
    [authUser, runMutation, notifySuccess]
  );

  // Mise à jour d'un produit
  const handleUpdateProduct = useCallback(
    (updated: Product) => {
      const prev = products.find((p) => p.id === updated.id);
      if (prev && prev.stock !== updated.stock) {
        const diff = updated.stock - prev.stock;
        const mov: StockMovement = {
          id: `mov-${Date.now()}`,
          productId: updated.id,
          productName: updated.name,
          type: diff > 0 ? 'in' : 'out',
          quantity: Math.abs(diff),
          previousStock: prev.stock,
          newStock: updated.stock,
          reason: 'Ajustement manuel inventaire',
          date: new Date().toISOString(),
          operator: authUser?.displayName || 'Responsable Stock',
        };
        setMovements((prevMovs) => [mov, ...prevMovs]);
        runMutation(salesService.saveMovement(mov), 'Erreur mouvement ajustement stock');
      }
      setProducts((prevList) => prevList.map((p) => (p.id === updated.id ? updated : p)));
      runMutation(productsService.save(updated), 'Erreur mise à jour produit');
      notifySuccess(`Produit "${updated.name}" mis à jour.`);
    },
    [products, authUser, runMutation, notifySuccess]
  );

  const handleDeleteProduct = useCallback(
    (productId: string) => {
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      runMutation(productsService.remove(productId), 'Erreur suppression produit');
      notifySuccess("Produit supprimé de l'inventaire.");
    },
    [runMutation, notifySuccess]
  );

  // Ajout d'un client
  const handleAddCustomer = useCallback(
    (newCust: Omit<Customer, 'id' | 'createdAt' | 'totalSpent'>) => {
      const id = `cust-${Date.now()}`;
      const cust: Customer = {
        ...newCust,
        id,
        totalSpent: 0,
        createdAt: new Date().toISOString(),
      };
      setCustomers((prev) => [cust, ...prev]);
      runMutation(customersService.save(cust), 'Erreur création client');
      notifySuccess(`Client "${newCust.company}" ajouté.`);
    },
    [runMutation, notifySuccess]
  );

  const handleUpdateCustomer = useCallback(
    (updated: Customer) => {
      setCustomers((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      runMutation(customersService.save(updated), 'Erreur mise à jour client');
    },
    [runMutation]
  );

  // Enregistrement d'un retour de consigne (fûts / casiers)
  const handleRecordConsignmentReturn = useCallback(
    (payload: Omit<ConsignmentReturn, 'id' | 'date' | 'operator'>) => {
      const record: ConsignmentReturn = {
        ...payload,
        id: `ret-${Date.now()}`,
        date: new Date().toISOString(),
        operator: authUser?.displayName || authUser?.email || 'Gestionnaire Consignes',
      };
      setConsignmentReturns((prev) => [record, ...prev]);
      runMutation(customersService.saveConsignmentReturn(record), 'Erreur enregistrement retour consigne');

      setCustomers((prev) =>
        prev.map((c) => {
          if (c.id !== payload.customerId) return c;
          const updated: Customer = {
            ...c,
            activeKegsConsigned: Math.max(0, (c.activeKegsConsigned || 0) - payload.kegsReturned),
            activeCratesConsigned: Math.max(0, (c.activeCratesConsigned || 0) - payload.cratesReturned),
          };
          runMutation(customersService.save(updated), 'Erreur mise à jour consignes client');
          return updated;
        })
      );

      notifySuccess(
        `Retour consigne enregistré pour ${payload.customerCompany} (caution : ${Math.round(payload.refundAmount).toLocaleString('fr-FR')} HTG).`
      );
    },
    [authUser, runMutation, notifySuccess]
  );

  // Clôture journalière de caisse (ventes + change)
  const handleSaveCashCloseout = useCallback(
    (closeout: Omit<CashCloseout, 'id' | 'closedAt' | 'operator' | 'status'>) => {
      const record: CashCloseout = {
        ...closeout,
        id: `close-${closeout.date}-${Date.now()}`,
        closedAt: new Date().toISOString(),
        operator: authUser?.displayName || authUser?.email || 'Responsable Caisse',
        status: 'closed',
      };
      setCashCloseouts((prev) => [record, ...prev]);
      runMutation(cashCloseoutsService.save(record), 'Erreur sauvegarde clôture de caisse');
      notifySuccess(`Clôture de caisse du ${closeout.date} enregistrée.`);
      return record;
    },
    [authUser, runMutation, notifySuccess]
  );

  // Bons de commande fournisseurs
  const handleSavePurchaseOrder = useCallback(
    (order: Omit<PurchaseOrder, 'id' | 'createdBy'> & { id?: string }) => {
      const saved: PurchaseOrder = {
        ...order,
        id: order.id || `po-${Date.now()}`,
        createdBy: authUser?.displayName || authUser?.email || 'Approvisionnement',
      };
      setPurchaseOrders((prev) => {
        const exists = prev.some((p) => p.id === saved.id);
        return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev];
      });
      runMutation(purchaseOrdersService.save(saved), 'Erreur sauvegarde bon de commande');
      notifySuccess(`Bon de commande ${saved.orderNumber} enregistré.`);
    },
    [authUser, runMutation, notifySuccess]
  );

  const handleUpdatePurchaseOrderStatus = useCallback(
    (poId: string, status: PurchaseOrder['status']) => {
      setPurchaseOrders((prev) =>
        prev.map((po) => {
          if (po.id !== poId) return po;
          const updated: PurchaseOrder = {
            ...po,
            status,
            ...(status === 'received' ? { receivedAt: new Date().toISOString() } : {}),
          };
          runMutation(purchaseOrdersService.save(updated), 'Erreur mise à jour statut bon de commande');
          return updated;
        })
      );
      notifySuccess(`Statut du bon de commande mis à jour.`);
    },
    [runMutation, notifySuccess]
  );

  const handleReceivePurchaseOrder = useCallback(
    (poId: string) => {
      const po = purchaseOrders.find((p) => p.id === poId);
      if (!po || po.status === 'received') return;

      po.items.forEach((item) => {
        if (item.quantity > 0) {
          handleRestock(item.productId, item.quantity, `Réception BC ${po.orderNumber} (${po.supplierName})`);
        }
      });

      const updated: PurchaseOrder = {
        ...po,
        status: 'received',
        receivedAt: new Date().toISOString(),
      };
      setPurchaseOrders((prev) => prev.map((p) => (p.id === poId ? updated : p)));
      runMutation(purchaseOrdersService.save(updated), 'Erreur réception bon de commande');
      notifySuccess(`Bon de commande ${po.orderNumber} réceptionné et stock mis à jour.`);
    },
    [purchaseOrders, handleRestock, runMutation, notifySuccess]
  );

  // Mise à jour rôle RBAC d'un compte Google (admin uniquement)
  const handleUpdateUserRole = useCallback(
    async (uid: string, role: 'admin' | 'seller', sellerId?: string) => {
      try {
        await updateUserRoleRecord(uid, role, sellerId);
        notifySuccess(`Rôle mis à jour (${role === 'admin' ? 'Administrateur' : 'Vendeur'}).`);
      } catch (err) {
        console.error('Erreur mise à jour rôle:', err);
        setSyncError("Impossible de modifier le rôle utilisateur (droits administrateur requis).");
      }
    },
    [notifySuccess]
  );

  // Équipe / Commerciaux
  const handleAddSeller = useCallback(
    (newSeller: Omit<Seller, 'id'>) => {
      const id = `sel-${Date.now()}`;
      const { password: _ignored, ...safeSeller } = newSeller;
      const seller: Seller = {
        ...safeSeller,
        id,
        status: safeSeller.status || 'Actif',
        lastLogin: new Date().toISOString(),
      };
      setSellers((prev) => [...prev, seller]);
      runMutation(sellersService.save(seller), 'Erreur création utilisateur');
      notifySuccess(`Collaborateur "${newSeller.name}" ajouté.`);
    },
    [runMutation, notifySuccess]
  );

  const handleUpdateSeller = useCallback(
    (updatedSeller: Seller) => {
      const { password: _ignored, ...safeSeller } = updatedSeller;
      setSellers((prev) => prev.map((s) => (s.id === updatedSeller.id ? safeSeller : s)));
      runMutation(sellersService.save(safeSeller), 'Erreur mise à jour utilisateur');
      notifySuccess(`Profil de "${updatedSeller.name}" mis à jour.`);
    },
    [runMutation, notifySuccess]
  );

  const handleDeleteSeller = useCallback(
    (sellerId: string) => {
      setSellers((prev) => prev.filter((s) => s.id !== sellerId));
      runMutation(sellersService.remove(sellerId), 'Erreur suppression utilisateur');
      notifySuccess("Collaborateur retiré de l'équipe.");
    },
    [runMutation, notifySuccess]
  );

  // Taux & Change
  const handleUpdateExchangeRates = useCallback(
    (newRates: ExchangeRateConfig) => {
      setExchangeRates(newRates);
      runMutation(settingsService.saveExchangeRates(newRates), 'Erreur sauvegarde taux de change');
      notifySuccess('Taux de change mis à jour.');
    },
    [runMutation, notifySuccess]
  );

  const handleAddExchangeTransaction = useCallback(
    (newTx: Omit<ExchangeTransaction, 'id'>): ExchangeTransaction => {
      const now = Date.now();
      const id = `exc-${now}`;
      const year = new Date().getFullYear();
      const suffix = String(now).slice(-4);
      const receiptNumber = newTx.receiptNumber || `CHG-${year}-${suffix}`;
      const tx: ExchangeTransaction = { ...newTx, id, receiptNumber };
      setExchangeTransactions((prev) => [tx, ...prev]);
      runMutation(settingsService.saveExchangeTransaction(tx), 'Erreur enregistrement change');
      notifySuccess(`Opération de change ${receiptNumber} enregistrée.`);
      return tx;
    },
    [runMutation, notifySuccess]
  );

  const handleDeleteExchangeTransaction = useCallback(
    (id: string) => {
      setExchangeTransactions((prev) => prev.filter((tx) => tx.id !== id));
      runMutation(settingsService.deleteExchangeTransaction(id), 'Erreur suppression opération change');
      notifySuccess('Opération de change supprimée.');
    },
    [runMutation, notifySuccess]
  );

  // Paramètres
  const handleSaveSettings = useCallback(
    async (newSettings: AppSettings) => {
      const stampedSettings: AppSettings = {
        ...newSettings,
        updatedAt: new Date().toISOString(),
      };
      setSettings(stampedSettings);
      try {
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(stampedSettings));
      } catch (e) {
        console.error(e);
      }
      await runMutation(settingsService.saveSettings(stampedSettings), 'Erreur sauvegarde paramètres');
      notifySuccess('Paramètres enregistrés et synchronisés.');
    },
    [runMutation, notifySuccess]
  );

  // Changement de statut d'une facture / vente
  const handleUpdateSaleStatus = useCallback(
    (
      saleId: string,
      newStatus: 'completed' | 'pending' | 'cancelled',
      paymentMethod?: Sale['paymentMethod']
    ) => {
      setSales((prev) =>
        prev.map((s) => {
          if (s.id !== saleId) return s;
          const updated: Sale = {
            ...s,
            status: newStatus,
            ...(newStatus === 'completed' ? { paidAmount: s.totalTTC } : {}),
            ...(paymentMethod ? { paymentMethod } : {}),
          };
          runMutation(salesService.saveSale(updated), 'Erreur mise à jour statut facture');
          return updated;
        })
      );
      const label =
        newStatus === 'completed'
          ? 'Facture marquée comme payée.'
          : newStatus === 'cancelled'
          ? 'Facture annulée.'
          : 'Facture replacée en attente.';
      notifySuccess(label);
    },
    [runMutation, notifySuccess]
  );

  // Restauration complète depuis une sauvegarde Google Drive
  const handleImportBackupData = useCallback(
    async (backupData: {
      products: Product[];
      sellers: Seller[];
      customers: Customer[];
      sales: Sale[];
      movements: StockMovement[];
      settings: AppSettings;
      exchangeRates: ExchangeRateConfig;
      exchangeTransactions: ExchangeTransaction[];
    }) => {
      setProducts(backupData.products);
      setSellers(backupData.sellers);
      setCustomers(backupData.customers);
      setSales(backupData.sales);
      setMovements(backupData.movements);
      setSettings({ ...backupData.settings, updatedAt: new Date().toISOString() });
      setExchangeRates(backupData.exchangeRates);
      setExchangeTransactions(backupData.exchangeTransactions);
      await runMutation(
        cloudService.forceFullSync({
          ...backupData,
          settings: { ...backupData.settings, updatedAt: new Date().toISOString() },
        }),
        'Erreur restauration sauvegarde vers le Cloud'
      );
      notifySuccess('Sauvegarde restaurée et synchronisée avec succès.');
    },
    [runMutation, notifySuccess]
  );

  const handleResetAllData = useCallback(() => {
    Object.values(STORAGE_KEYS).forEach((key) => {
      if (key !== STORAGE_KEYS.CURRENT_USER) {
        localStorage.removeItem(key);
      }
    });
    setProducts(INITIAL_PRODUCTS);
    setSellers(INITIAL_SELLERS);
    setSales(generateInitialSales());
    setMovements(INITIAL_MOVEMENTS);
    setCustomers(INITIAL_CUSTOMERS);
    setSettings(DEFAULT_SETTINGS);
    setExchangeRates(DEFAULT_EXCHANGE_RATES);
    setExchangeTransactions(INITIAL_EXCHANGE_TRANSACTIONS);
    runMutation(cloudService.resetAllToDefault(), 'Erreur réinitialisation Cloud');
    notifySuccess('Toutes les données ont été réinitialisées.');
  }, [runMutation, notifySuccess]);

  return {
    // Authentification & RBAC
    isAuthReady,
    authUser,
    userRole,
    isAdmin,
    userRoles,
    // Données métier
    products,
    sellers,
    sales,
    movements,
    customers,
    settings,
    exchangeRates,
    exchangeTransactions,
    consignmentReturns,
    cashCloseouts,
    purchaseOrders,
    setSellers,
    // États de synchronisation & chargement
    isInitialLoading,
    isCloudConnected,
    lastSyncTime,
    syncError,
    clearSyncError,
    actionSuccess,
    clearActionSuccess,
    retryCloudSync,
    // Mutations
    handleCompleteSale,
    handleRecordSalePayment,
    handleRestock,
    handleAddProduct,
    handleUpdateProduct,
    handleDeleteProduct,
    handleAddCustomer,
    handleUpdateCustomer,
    handleRecordConsignmentReturn,
    handleSaveCashCloseout,
    handleSavePurchaseOrder,
    handleUpdatePurchaseOrderStatus,
    handleReceivePurchaseOrder,
    handleUpdateUserRole,
    handleAddSeller,
    handleUpdateSeller,
    handleDeleteSeller,
    handleUpdateExchangeRates,
    handleAddExchangeTransaction,
    handleDeleteExchangeTransaction,
    handleSaveSettings,
    handleUpdateSaleStatus,
    handleImportBackupData,
    handleResetAllData,
  };
}

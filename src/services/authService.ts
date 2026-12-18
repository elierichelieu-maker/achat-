import {
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { UserRoleRecord } from '../types';
import { googleDriveSignIn, googleDriveLogout } from './googleDriveAuth';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'elierichelieu@gmail.com';
export const USER_ROLES_COLLECTION = 'user_roles';

export interface AppAuthState {
  authReady: boolean;
  user: User | null;
  role: 'admin' | 'seller';
  roleLoaded: boolean;
}

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
}

/**
 * Initialise ou récupère le rôle d'un utilisateur Google authentifié dans Firestore.
 * Sécurité : un nouvel utilisateur ne peut s'enregistrer qu'avec le rôle 'seller'
 * (seul le compte administrateur initial vérifié possède 'admin' par défaut).
 */
export async function resolveOrCreateUserRole(user: User): Promise<'admin' | 'seller'> {
  const isRootAdmin = Boolean(user.emailVerified && isBootstrappedAdminEmail(user.email));
  const roleRef = doc(db, USER_ROLES_COLLECTION, user.uid);

  try {
    const snap = await getDoc(roleRef);
    if (snap.exists()) {
      const data = snap.data() as Partial<UserRoleRecord>;
      if (isRootAdmin && data.role !== 'admin') {
        await setDoc(
          roleRef,
          {
            uid: user.uid,
            email: (user.email || '').toLowerCase(),
            displayName: user.displayName || user.email || 'Administrateur',
            role: 'admin',
            photoURL: user.photoURL || '',
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        return 'admin';
      }
      return data.role === 'admin' ? 'admin' : 'seller';
    }

    const assignedRole: 'admin' | 'seller' = isRootAdmin ? 'admin' : 'seller';
    const record: UserRoleRecord = {
      uid: user.uid,
      email: (user.email || '').toLowerCase(),
      displayName: user.displayName || user.email || 'Utilisateur',
      role: assignedRole,
      ...(user.photoURL ? { photoURL: user.photoURL } : {}),
      updatedAt: new Date().toISOString(),
    };
    await setDoc(roleRef, record);
    return assignedRole;
  } catch (err) {
    console.warn('Impossible de résoudre le rôle utilisateur Firestore:', err);
    return isRootAdmin ? 'admin' : 'seller';
  }
}

export function subscribeToAppAuth(
  callback: (state: AppAuthState) => void
): () => void {
  let active = true;
  let unsubRoleDoc: (() => void) | null = null;

  const unsubAuth = onAuthStateChanged(auth, async (user) => {
    if (unsubRoleDoc) {
      unsubRoleDoc();
      unsubRoleDoc = null;
    }

    if (!user) {
      if (active) {
        callback({ authReady: true, user: null, role: 'seller', roleLoaded: true });
      }
      return;
    }

    const fallbackRole: 'admin' | 'seller' =
      user.emailVerified && isBootstrappedAdminEmail(user.email) ? 'admin' : 'seller';

    if (active) {
      callback({ authReady: true, user, role: fallbackRole, roleLoaded: false });
    }

    const resolvedRole = await resolveOrCreateUserRole(user);
    if (active) {
      callback({ authReady: true, user, role: resolvedRole, roleLoaded: true });
    }

    const roleRef = doc(db, USER_ROLES_COLLECTION, user.uid);
    unsubRoleDoc = onSnapshot(
      roleRef,
      (snap) => {
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data() as Partial<UserRoleRecord>;
          const effectiveRole: 'admin' | 'seller' =
            (user.emailVerified && isBootstrappedAdminEmail(user.email)) || data.role === 'admin'
              ? 'admin'
              : 'seller';
          callback({ authReady: true, user, role: effectiveRole, roleLoaded: true });
        }
      },
      () => {
        // Ignore silent snapshot errors if permissions are still converging
      }
    );
  });

  return () => {
    active = false;
    unsubAuth();
    if (unsubRoleDoc) unsubRoleDoc();
  };
}

export function subscribeToAllUserRoles(
  callback: (roles: UserRoleRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  return onSnapshot(
    collection(db, USER_ROLES_COLLECTION),
    (snapshot) => {
      const list: UserRoleRecord[] = [];
      snapshot.forEach((d) => {
        list.push(d.data() as UserRoleRecord);
      });
      list.sort((a, b) => a.email.localeCompare(b.email));
      callback(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, USER_ROLES_COLLECTION);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function updateUserRoleRecord(
  uid: string,
  role: 'admin' | 'seller',
  sellerId?: string
): Promise<void> {
  const roleRef = doc(db, USER_ROLES_COLLECTION, uid);
  const payload: Partial<UserRoleRecord> = {
    role,
    updatedAt: new Date().toISOString(),
  };
  if (sellerId !== undefined) {
    payload.sellerId = sellerId;
  }
  await setDoc(roleRef, payload, { merge: true });
}

export async function signInWithGoogleWorkspace(): Promise<User> {
  await googleDriveSignIn();
  if (!auth.currentUser) {
    throw new Error('Connexion Google interrompue. Veuillez réessayer.');
  }
  return auth.currentUser;
}

export async function signOutFromApp(): Promise<void> {
  await googleDriveLogout();
}

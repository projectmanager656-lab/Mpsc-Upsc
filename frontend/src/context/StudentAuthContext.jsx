import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { getBackendCapabilities, studentApi } from '../api/client.js';
import { getStudentFirebaseAuth, isFirebaseClientConfigured } from '../config/firebase.js';

const StudentAuthContext = createContext(null);

function friendlyFirebaseError(error, text) {
  const code = error?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return text.authErrInvalidCreds;
  }
  if (code === 'auth/email-already-in-use') {
    return text.authErrEmailInUse;
  }
  if (code === 'auth/too-many-requests') {
    return text.authErrTooMany;
  }
  if (code === 'auth/network-request-failed') {
    return text.authErrNetwork;
  }
  return error?.response?.data?.error?.message || error?.message || text.authErrGeneric;
}

export function StudentAuthProvider({ children, text }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [backendConfigured, setBackendConfigured] = useState(false);
  const [loading, setLoading] = useState(() => isFirebaseClientConfigured());
  const configured = isFirebaseClientConfigured();

  const syncProfileFromBackend = useCallback(async (firebaseUser) => {
    if (!firebaseUser) {
      setProfile(null);
      return null;
    }
    const caps = await getBackendCapabilities();
    setBackendConfigured(caps.firebaseAdminConfigured);
    const fallback = {
      uid: firebaseUser.uid,
      fullName: firebaseUser.displayName || '',
      email: firebaseUser.email || '',
      mobileNumber: '',
      preparingFor: 'Both MPSC & UPSC',
      preferredLanguage: 'English',
      role: 'student',
      status: 'active',
      emailVerified: Boolean(firebaseUser.emailVerified),
    };
    if (!caps.firebaseAdminConfigured) {
      setProfile(fallback);
      return fallback;
    }
    try {
      const token = await firebaseUser.getIdToken();
      const { data } = await studentApi.getProfile(token);
      setProfile({ ...data.profile, emailVerified: Boolean(firebaseUser.emailVerified || data.profile?.emailVerified) });
      return data.profile;
    } catch {
      setProfile(fallback);
      return fallback;
    }
  }, []);

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return undefined;
    }
    const auth = getStudentFirebaseAuth();
    if (!auth) {
      setLoading(false);
      return undefined;
    }
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      await syncProfileFromBackend(firebaseUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [configured, syncProfileFromBackend]);

  const loginStudent = async ({ email, password }) => {
    const auth = getStudentFirebaseAuth();
    if (!auth) {
      throw new Error(text.authErrNotConfigured);
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      setUser(cred.user);
      await syncProfileFromBackend(cred.user);
      return cred.user;
    } catch (error) {
      throw new Error(friendlyFirebaseError(error, text));
    }
  };

  const registerStudent = async ({ fullName, email, mobileNumber, password, preparingFor, preferredLanguage }) => {
    const auth = getStudentFirebaseAuth();
    if (!auth) {
      throw new Error(text.authErrNotConfigured);
    }
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: fullName.trim() });
      await sendEmailVerification(cred.user).catch(() => {});
      const caps = await getBackendCapabilities();
      setBackendConfigured(caps.firebaseAdminConfigured);
      if (caps.firebaseAdminConfigured) {
        const token = await cred.user.getIdToken(true);
        const { data } = await studentApi.createProfile(
          {
            fullName: fullName.trim(),
            mobileNumber: mobileNumber.replace(/\s+/g, ''),
            preparingFor: preparingFor || 'Both MPSC & UPSC',
            preferredLanguage: preferredLanguage || 'English',
          },
          token,
        );
        setUser(cred.user);
        setProfile(data.profile);
        return data.profile;
      }
      const localProfile = {
        uid: cred.user.uid,
        fullName: fullName.trim(),
        email: email.trim(),
        mobileNumber: mobileNumber.replace(/\s+/g, ''),
        preparingFor: preparingFor || 'Both MPSC & UPSC',
        preferredLanguage: preferredLanguage || 'English',
        role: 'student',
        status: 'active',
        emailVerified: Boolean(cred.user.emailVerified),
      };
      setUser(cred.user);
      setProfile(localProfile);
      return localProfile;
    } catch (error) {
      throw new Error(friendlyFirebaseError(error, text));
    }
  };

  const updateStudentProfile = async (updates) => {
    if (!user) throw new Error(text.authErrNotSignedIn);
    try {
      const token = await user.getIdToken();
      const { data } = await studentApi.updateProfile(updates, token);
      if (updates.fullName && updates.fullName !== user.displayName) {
        await updateProfile(user, { displayName: updates.fullName }).catch(() => {});
      }
      setProfile(data.profile);
      return data.profile;
    } catch (error) {
      throw new Error(friendlyFirebaseError(error, text));
    }
  };

  const resetStudentPassword = async (email) => {
    const auth = getStudentFirebaseAuth();
    if (!auth) {
      throw new Error(text.authErrNotConfigured);
    }
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (error) {
      throw new Error(friendlyFirebaseError(error, text));
    }
  };

  const resendVerificationEmail = async () => {
    if (!user) throw new Error(text.authErrNotSignedIn);
    try {
      await sendEmailVerification(user);
    } catch (error) {
      throw new Error(friendlyFirebaseError(error, text));
    }
  };

  const reloadStudentUser = async () => {
    if (!user) return null;
    await user.reload();
    const auth = getStudentFirebaseAuth();
    const refreshed = auth?.currentUser || user;
    setUser(refreshed);
    await refreshed.getIdToken(true).catch(() => {});
    return syncProfileFromBackend(refreshed);
  };

  const logoutStudent = async () => {
    const auth = getStudentFirebaseAuth();
    if (auth) {
      await signOut(auth);
    }
    setUser(null);
    setProfile(null);
  };

  const refreshProfile = async () => {
    if (!user) return null;
    return syncProfileFromBackend(user);
  };

  return (
    <StudentAuthContext.Provider
      value={{
        configured,
        backendConfigured,
        loading,
        user,
        profile,
        isAuthenticated: Boolean(user),
        emailVerified: Boolean(user?.emailVerified || profile?.emailVerified),
        loginStudent,
        registerStudent,
        updateStudentProfile,
        resetStudentPassword,
        resendVerificationEmail,
        reloadStudentUser,
        logoutStudent,
        refreshProfile,
      }}
    >
      {children}
    </StudentAuthContext.Provider>
  );
}

export function useStudentAuth() {
  const ctx = useContext(StudentAuthContext);
  if (!ctx) throw new Error('useStudentAuth must be used inside StudentAuthProvider');
  return ctx;
}

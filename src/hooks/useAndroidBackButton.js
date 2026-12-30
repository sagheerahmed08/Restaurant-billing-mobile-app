import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { useAuth } from '@/contexts/AuthContext';
import { getDefaultPagePath } from '@/lib/defaultPage';

/**
 * Android's hardware back button, in the order a person expects it to work:
 *
 *   overlay open?      -> close the overlay
 *   keyboard up?       -> put the keyboard away
 *   somewhere to go?   -> go back one page
 *   already at home?   -> ask before leaving the app
 *
 * Only ever registers on native Android. On the web the browser's own back
 * button already does the right thing, and hijacking it would break it.
 */

const isOpenOverlay = () => document.querySelector(
  '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [data-radix-popper-content-wrapper]',
) || document.querySelector('.fixed.inset-0.z-50');

const isTextEntry = (el) => !!el && (
  el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
);

export const useAndroidBackButton = (defaultPage = 'dashboard') => {
  const navigate = useNavigate();
  const location = useLocation();
  const auth = useAuth();
  const [confirmExit, setConfirmExit] = useState(false);

  const authBlocking = Boolean(
    auth && (auth.loading || !auth.session || auth.staffError || !auth.isActiveStaff || auth.mustChangePassword || auth.posLocked),
  );
  const homePath = getDefaultPagePath(defaultPage);

  // The listener is registered once, so it must read the current route rather
  // than close over the one that existed when it was attached.
  const pathRef = useRef(location.pathname);
  const confirmRef = useRef(false);
  const authBlockingRef = useRef(authBlocking);
  const homePathRef = useRef(homePath);
  useEffect(() => {
    pathRef.current = location.pathname;
  }, [location.pathname]);
  useEffect(() => {
    confirmRef.current = confirmExit;
  }, [confirmExit]);
  useEffect(() => {
    authBlockingRef.current = authBlocking;
  }, [authBlocking]);
  useEffect(() => {
    homePathRef.current = homePath;
  }, [homePath]);

  const handleBack = useCallback(() => {
    // 1. The exit prompt itself. A second back press dismisses it rather than
    //    confirming: a blind double-tap should never close the app.
    if (confirmRef.current) {
      setConfirmExit(false);
      return;
    }

    // 2. Dialogs, sheets and dropdowns. Escape is dispatched rather than the
    //    overlay being torn out of the DOM, so each component runs its own
    //    close logic -- focus restoration, unsaved-value handling, the lot.
    if (isOpenOverlay()) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      return;
    }

    // 3. The soft keyboard. Blurring the field is what dismisses it; there is
    //    no Keyboard plugin in this project and this needs none.
    if (isTextEntry(document.activeElement)) {
      document.activeElement.blur();
      return;
    }

    // 4. Ordinary history. Skip navigating behind full-screen auth gates
    //    (Login, PinLockScreen, ResetPassword), where back should confirm exit.
    const atHome = pathRef.current === homePathRef.current || authBlockingRef.current;
    if (!atHome) {
      if (window.history.state?.idx > 0) navigate(-1);
      else navigate(homePathRef.current);            // deep-linked straight into a sub-page
      return;
    }

    // 5. Home, with nothing behind it.
    setConfirmExit(true);
  }, [navigate]);

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android' || !Capacitor.isNativePlatform()) return undefined;

    let remove;
    // addListener resolves to the handle; a fast unmount could otherwise leave
    // a listener attached to a component that no longer exists.
    let cancelled = false;
    CapacitorApp.addListener('backButton', handleBack).then((handle) => {
      if (cancelled) handle.remove();
      else remove = () => handle.remove();
    });
    return () => { cancelled = true; if (remove) remove(); };
  }, [handleBack]);

  const exitApp = useCallback(() => {
    setConfirmExit(false);
    CapacitorApp.exitApp();
  }, []);

  return { confirmExit, setConfirmExit, exitApp };
};

export default useAndroidBackButton;

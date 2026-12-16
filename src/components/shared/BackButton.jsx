import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

/**
 * Back control used by every screen that isn't a bottom-nav destination.
 *
 * Goes back through history when there is somewhere in-app to go back to, so a
 * page reachable from more than one place (Orders and Customers are reachable
 * from both the dashboard and the settings hub) returns where the user actually
 * came from. `fallback` covers a cold start on a deep link, where stepping back
 * would leave the app entirely.
 *
 * react-router records its position in history.state.idx; idx 0 means this is
 * the first entry of the session.
 */
const BackButton = ({ fallback = '/', label = 'Go back', className = '' }) => {
  const navigate = useNavigate();

  const goBack = () => {
    const idx = window.history.state?.idx;
    if (typeof idx === 'number' && idx > 0) navigate(-1);
    else navigate(fallback);
  };

  return (
    <button
      onClick={goBack}
      aria-label={label}
      className={`w-10 h-10 shrink-0 rounded-full bg-card border border-border shadow-sm flex items-center justify-center active:scale-95 transition-transform ${className}`}
    >
      <ArrowLeft className="w-4 h-4" />
    </button>
  );
};

export default BackButton;

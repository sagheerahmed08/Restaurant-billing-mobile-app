import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ROLE_LABELS } from '@/lib/permissions';
import { useAuth } from '@/contexts/AuthContext';

/**
 * Shown instead of a page the signed-in role may not open.
 *
 * It names the role rather than only refusing, so a member of staff who has
 * been given the wrong role can say which one they are and get it corrected,
 * instead of reporting that "the app is broken".
 */
const AccessRestricted = ({ what }) => {
  const navigate = useNavigate();
  const { role } = useAuth();

  return (
    <div className="grow flex flex-col items-center justify-center text-center px-4 py-16">
      <div className="w-16 h-16 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mb-4">
        <Lock className="w-7 h-7" />
      </div>
      <h1 className="text-xl font-bold tracking-tight">Access Restricted</h1>
      <p className="text-sm text-muted-foreground mt-2 max-w-xs">
        {what ? `${what} isn’t available to your role.` : 'You don’t have permission to open this page.'}
        {role && <> You’re signed in as <span className="font-semibold text-foreground">{ROLE_LABELS[role] || role}</span>.</>}
        {' '}Ask the restaurant owner if you need access.
      </p>
      <Button className="mt-6 h-11 px-6 rounded-xl" onClick={() => navigate('/')}>
        Go Back
      </Button>
    </div>
  );
};

export default AccessRestricted;

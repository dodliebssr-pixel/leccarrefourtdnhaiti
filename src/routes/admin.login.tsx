import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, LockKeyhole } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

export const Route = createFileRoute('/admin/login')({
  head: () => ({ meta: [{ title: 'Connexion administrateur · LeCarrefour' }] }),
  component: AdminLogin,
});

function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user.app_metadata.role === 'admin') {
        void navigate({ to: '/admin/dashboard', replace: true });
      }
    });
  }, [navigate]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage('');
    setIsSubmitting(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || data.user?.app_metadata.role !== 'admin') {
      if (!error && data.user) await supabase.auth.signOut();
      setErrorMessage(error ? 'Identifiants incorrects.' : 'Ce compte ne dispose pas des droits administrateur.');
      setIsSubmitting(false);
      return;
    }
    await navigate({ to: '/admin/dashboard', replace: true });
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-charcoal px-5 py-12 text-ivory">
      <div className="pointer-events-none absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(ellipse at 18% 82%, oklch(0.74 0.085 80 / 0.22), transparent 40%), linear-gradient(135deg, transparent 48%, oklch(0.975 0.008 85 / 0.08) 49%, transparent 50%)', backgroundSize: 'auto, 28px 28px' }} />
      <div className="relative w-full max-w-md animate-fade-up">
        <a href="/" className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-ivory/65 transition-colors hover:text-gold">
          <ArrowLeft size={15} aria-hidden="true" /> Retour au site
        </a>
        <div className="mt-12 border-t border-gold/60 pt-8">
          <p className="eyebrow">Espace sécurisé</p>
          <h1 className="mt-4 font-serif text-4xl text-ivory">Administration</h1>
          <p className="mt-3 text-sm text-ivory/60">Connectez-vous avec votre compte administrateur.</p>
        </div>
        <form onSubmit={handleSubmit} className="mt-10 space-y-6">
          <label className="block">
            <span className="text-[0.68rem] uppercase tracking-[0.18em] text-ivory/65">Email</span>
            <span className="mt-2 flex items-center border-b border-ivory/25 transition-colors focus-within:border-gold">
              <KeyRound size={16} className="mr-3 shrink-0 text-gold" aria-hidden="true" />
              <input autoComplete="username" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="w-full bg-transparent py-3 text-sm text-ivory outline-none placeholder:text-ivory/30" placeholder="nom@exemple.com" />
            </span>
          </label>
          <label className="block">
            <span className="text-[0.68rem] uppercase tracking-[0.18em] text-ivory/65">Mot de passe</span>
            <span className="mt-2 flex items-center border-b border-ivory/25 transition-colors focus-within:border-gold">
              <LockKeyhole size={16} className="mr-3 shrink-0 text-gold" aria-hidden="true" />
              <input autoComplete="current-password" type="password" required value={password} onChange={(event) => setPassword(event.target.value)} className="w-full bg-transparent py-3 text-sm text-ivory outline-none placeholder:text-ivory/30" placeholder="Votre mot de passe" />
            </span>
          </label>
          {errorMessage && <p role="alert" className="border-l-2 border-red-400 pl-3 text-sm text-red-200">{errorMessage}</p>}
          <button type="submit" disabled={isSubmitting} className="flex w-full items-center justify-center gap-2 bg-gold px-5 py-4 text-xs uppercase tracking-[0.2em] text-charcoal transition-colors hover:bg-ivory disabled:cursor-wait disabled:opacity-60">
            {isSubmitting ? 'Connexion…' : 'Se connecter'}
          </button>
        </form>
        <p className="mt-8 text-[0.68rem] text-ivory/45">Les accès sont gérés par Supabase Auth.</p>
      </div>
    </div>
  );
}
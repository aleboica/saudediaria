import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Loader2, LogIn } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { BrandLogo } from '@/components/BrandLogo';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function LoginPage() {
  const navigate = useNavigate();
  const { signIn } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Digite o seu email para entrar.');
      return;
    }

    if (password.length < 6) {
      setError('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(trimmedEmail, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível entrar agora. Tente novamente.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen-safe flex flex-col items-center justify-center bg-[#F8FAFC] px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <BrandLogo
            size="lg"
            subtitle="Cuidando da sua saúde todos os dias"
          />
        </div>

        <Card className="border-2 border-slate-200 shadow-md">
          <CardHeader className="space-y-2 pb-4">
            <CardTitle className="text-2xl text-slate-900">
              Entrar na sua conta
            </CardTitle>
            <CardDescription className="text-base text-slate-600">
              Digite seu email e sua senha para ver seus remédios e consultas.
            </CardDescription>
          </CardHeader>

          <form onSubmit={handleSubmit} noValidate>
            <CardContent className="space-y-5">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-xl border-2 border-red-200 bg-red-50 p-4 text-base font-medium text-[#DC2626]"
                >
                  <AlertCircle className="mt-0.5 h-6 w-6 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="login-email">Email</Label>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="exemplo@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="login-password">Senha</Label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[#0F766E] hover:bg-teal-50 cursor-pointer"
                    aria-pressed={showPassword}
                  >
                    {showPassword ? (
                      <>
                        <EyeOff className="h-5 w-5" />
                        <span>Ocultar senha</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-5 w-5" />
                        <span>Mostrar senha</span>
                      </>
                    )}
                  </button>
                </div>
                <Input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Digite sua senha"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-6 w-6 animate-spin" />
                    <span>Entrando...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="h-6 w-6" />
                    <span>Entrar</span>
                  </>
                )}
              </Button>
            </CardContent>

            <CardFooter className="flex flex-col items-center border-t border-slate-100 pt-5">
              <p className="text-center text-base text-slate-700">
                Não tem conta?{' '}
                <Link
                  to="/cadastro"
                  className="font-bold text-[#0F766E] underline underline-offset-4 hover:text-[#115E59]"
                >
                  Cadastre-se
                </Link>
              </p>
            </CardFooter>
          </form>
        </Card>
      </div>
    </main>
  );
}

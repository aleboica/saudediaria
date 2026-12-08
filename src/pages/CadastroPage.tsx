import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Loader2, UserPlus } from 'lucide-react';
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

export function CadastroPage() {
  const navigate = useNavigate();
  const { signUp } = useAuth();

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedNome = nome.trim();
    const trimmedEmail = email.trim();

    if (!trimmedNome) {
      setError('Digite seu nome completo.');
      return;
    }

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Digite um email válido.');
      return;
    }

    if (password.length < 6) {
      setError('A senha precisa ter no mínimo 6 caracteres.');
      return;
    }

    if (password !== confirmPassword) {
      setError('As duas senhas não estão iguais. Confira e tente novamente.');
      return;
    }

    setSubmitting(true);
    try {
      await signUp(trimmedNome, trimmedEmail, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível criar sua conta agora. Tente novamente.'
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
            subtitle="Seu cuidado de saúde simples e organizado"
          />
        </div>

        <Card className="border-2 border-slate-200 shadow-md">
          <CardHeader className="space-y-2 pb-4">
            <CardTitle className="text-2xl text-slate-900">
              Criar sua conta
            </CardTitle>
            <CardDescription className="text-base text-slate-600">
              Preencha seus dados abaixo para começar a usar o Saúde Diária.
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
                <Label htmlFor="cadastro-nome">Nome completo</Label>
                <Input
                  id="cadastro-nome"
                  type="text"
                  autoComplete="name"
                  placeholder="Ex: Maria da Silva"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="cadastro-email">Email</Label>
                <Input
                  id="cadastro-email"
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
                  <Label htmlFor="cadastro-password">Senha</Label>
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
                  id="cadastro-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Mínimo de 6 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  required
                />
                <p className="text-sm text-slate-600">
                  Escolha uma senha com pelo menos 6 letras ou números.
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="cadastro-confirm-password">
                    Confirmar senha
                  </Label>
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[#0F766E] hover:bg-teal-50 cursor-pointer"
                    aria-pressed={showConfirmPassword}
                  >
                    {showConfirmPassword ? (
                      <>
                        <EyeOff className="h-5 w-5" />
                        <span>Ocultar</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-5 w-5" />
                        <span>Mostrar</span>
                      </>
                    )}
                  </button>
                </div>
                <Input
                  id="cadastro-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Digite a mesma senha novamente"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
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
                    <span>Criando conta...</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="h-6 w-6" />
                    <span>Criar conta</span>
                  </>
                )}
              </Button>
            </CardContent>

            <CardFooter className="flex flex-col items-center border-t border-slate-100 pt-5">
              <p className="text-center text-base text-slate-700">
                Já tem conta?{' '}
                <Link
                  to="/login"
                  className="font-bold text-[#0F766E] underline underline-offset-4 hover:text-[#115E59]"
                >
                  Faça login
                </Link>
              </p>
            </CardFooter>
          </form>
        </Card>
      </div>
    </main>
  );
}

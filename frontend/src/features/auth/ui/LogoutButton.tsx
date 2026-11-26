import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSession } from '@/entities/user';
import { Button, useToast } from '@/shared/ui';

export function LogoutButton() {
  const { logout } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [isBusy, setIsBusy] = useState(false);

  const handleLogout = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await logout();
      navigate('/');
      toast.show('Вы вышли из аккаунта', 'info');
    } catch {
      toast.show('Не удалось завершить сессию. Повторите попытку.', 'error');
    } finally { setIsBusy(false); }
  };

  return (
    <Button variant="danger" onClick={handleLogout} isLoading={isBusy} loadingText="Выходим…">
      Выйти из аккаунта
    </Button>
  );
}

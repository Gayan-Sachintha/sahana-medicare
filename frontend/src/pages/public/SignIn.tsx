import { MessageSquareText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PhoneVerify } from '../../components/PhoneVerify';
import { Card } from '../../components/ui';

export default function SignIn() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const next = useSearchParams()[0].get('next') ?? '/my/bookings';
  return (
    <div className="mx-auto flex max-w-md flex-col px-4 py-12">
      <Card className="p-7">
        <div className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
          <MessageSquareText className="size-6" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold">{t('signin.title')}</h1>
        <p className="mt-1 mb-6 text-sm text-subtle">{t('signin.subtitle')}</p>
        <PhoneVerify onDone={() => nav(next)} />
      </Card>
      <Link to="/staff/login" className="mt-6 text-center text-sm text-subtle hover:text-brand-700">
        {t('signin.staffLink')}
      </Link>
    </div>
  );
}

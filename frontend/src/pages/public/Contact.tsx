import { AlertTriangle, Clock, Mail, MapPin, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui';
import { useInfo } from '../../layouts/PublicLayout';

export default function Contact() {
  const { t } = useTranslation();
  const info = useInfo().data;
  const rows = [
    { icon: Phone, k: t('contact.phone'), v: info?.hospitalPhone, href: info ? `tel:${info.hospitalPhone.replace(/\s/g, '')}` : undefined },
    { icon: Mail, k: t('contact.email'), v: info?.hospitalEmail, href: info ? `mailto:${info.hospitalEmail}` : undefined },
    { icon: MapPin, k: t('contact.address'), v: info?.hospitalAddress },
    { icon: Clock, k: t('contact.hours'), v: t('contact.hoursText') },
  ];
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="text-4xl font-extrabold tracking-tight">{t('contact.title')}</h1>
      <p className="mt-3 text-lg text-muted">{t('contact.lead')}</p>
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {rows.map((r) => (
          <Card key={r.k} className="flex gap-4 p-5">
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <r.icon className="size-5" />
            </div>
            <div>
              <div className="text-sm text-subtle">{r.k}</div>
              {r.href ? (
                <a href={r.href} className="font-semibold text-brand-800 hover:underline">
                  {r.v}
                </a>
              ) : (
                <div className="font-semibold">{r.v}</div>
              )}
            </div>
          </Card>
        ))}
      </div>
      <div className="mt-6 flex items-center gap-3 rounded-2xl border-2 border-red-200 bg-red-50 p-5 font-semibold text-red-800">
        <AlertTriangle className="size-6 shrink-0" /> {t('contact.emergency')}
      </div>
      {info && (
        <iframe
          title="map"
          className="mt-6 h-72 w-full rounded-2xl border border-line"
          loading="lazy"
          src={`https://maps.google.com/maps?q=${encodeURIComponent(info.hospitalAddress)}&output=embed`}
        />
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Save, KeyRound } from 'lucide-react';
import { api, errMsg, fieldErrors } from '../api';
import { useAuth } from '../context/AuthContext';
import { Button, Card, Input, Select, Textarea, PageHeader } from '../components/ui';
import { CURRENCIES } from '../utils/format';

function ProfileForm() {
  const { user, updateUser } = useAuth();
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user && !form) {
      setForm({
        name: user.name,
        business: { name: '', address: '', taxId: '', phone: '', ...user.business },
        currency: user.currency || 'INR',
        defaultTaxRate: user.defaultTaxRate ?? 18,
        invoicePrefix: user.invoicePrefix || 'INV',
      });
    }
  }, [user, form]);

  if (!form) return null;
  const setBiz = (k) => (e) => setForm({ ...form, business: { ...form.business, [k]: e.target.value } });

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const { data } = await api.put('/auth/me', { ...form, defaultTaxRate: Number(form.defaultTaxRate) });
      updateUser(data);
      toast.success('Profile saved');
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-6">
      <h2 className="font-semibold text-gray-900">Business profile</h2>
      <p className="text-sm text-gray-500">Shown as the “From” details on every new invoice.</p>
      <form onSubmit={save} className="mt-5 grid gap-4 sm:grid-cols-2">
        <Input label="Your name" required value={form.name} error={errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input label="Business name" value={form.business.name} onChange={setBiz('name')} />
        <Textarea className="sm:col-span-2" label="Address" rows={2} value={form.business.address} onChange={setBiz('address')} />
        <Input label="Tax ID / GSTIN" value={form.business.taxId} onChange={setBiz('taxId')} />
        <Input label="Phone" value={form.business.phone} onChange={setBiz('phone')} />
        <Select label="Currency" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
          {CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        <Input label="Default tax rate (%)" type="number" min={0} max={100} step="0.01" value={form.defaultTaxRate} error={errors.defaultTaxRate} onChange={(e) => setForm({ ...form, defaultTaxRate: e.target.value })} hint="18% GST by default" />
        <Input label="Invoice number prefix" value={form.invoicePrefix} error={errors.invoicePrefix} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })} hint={`Invoices look like ${form.invoicePrefix || 'INV'}-0001`} />
        <div className="flex items-end justify-end sm:col-span-2">
          <Button type="submit" icon={Save} loading={saving}>
            Save profile
          </Button>
        </div>
      </form>
    </Card>
  );
}

function PasswordForm() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      await api.put('/auth/me/password', form);
      toast.success('Password changed');
      setForm({ currentPassword: '', newPassword: '' });
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-6">
      <h2 className="font-semibold text-gray-900">Change password</h2>
      <form onSubmit={save} className="mt-5 space-y-4">
        <Input label="Current password" type="password" autoComplete="current-password" required value={form.currentPassword} error={errors.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} />
        <Input label="New password" type="password" autoComplete="new-password" required minLength={8} value={form.newPassword} error={errors.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} />
        <Button type="submit" variant="secondary" icon={KeyRound} loading={saving}>
          Update password
        </Button>
      </form>
    </Card>
  );
}

export default function Settings() {
  const [params] = useSearchParams();
  return (
    <>
      <PageHeader title="Settings" subtitle="Your business details, invoice defaults and password." />
      {params.get('welcome') && (
        <div className="mb-6 rounded-xl border border-indigo-100 bg-indigo-50 px-5 py-4 text-sm text-indigo-900">
          <strong>Welcome to Tickr!</strong> Add your business details first - they appear on your invoices. Then create a client and a project.
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ProfileForm />
        </div>
        <PasswordForm />
      </div>
    </>
  );
}

import * as React from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  FileUp,
  Hash,
  Home,
  IdCard,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Sprout,
  User,
  Users,
} from 'lucide-react';
import { ROUTES } from '@/constants/routes';
import { AuthCard, AuthField, AuthLogo, AuthShell } from '@/components/auth/AuthShell';
import { StateDistrictSelector } from '@/components/common/StateDistrictSelector';
import { LgdPlaceDatalists } from '@/components/common/LgdPlaceDatalists';
import { isValidDistrictForState } from '@/data/indiaAdministrativeData';
import { citizenService, formatFileSize, ID_PROOF_TYPES, type RegistrationResult } from '@/services/citizen.service';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

/** Mirrors the API's validation so mistakes show before upload; the server re-checks everything. */
const ID_RULES: Record<string, RegExp> = {
  AADHAAR: /^\d{12}$/,
  PAN: /^[A-Z]{5}\d{4}[A-Z]$/,
  VOTER_ID: /^[A-Z]{3}\d{7}$/,
  PASSPORT: /^[A-Z]\d{7}$/,
  DRIVING_LICENCE: /^[A-Z]{2}\d{2}[0-9A-Z]{9,13}$/,
};
const normaliseId = (v: string) => v.replace(/[\s-]/g, '').toUpperCase();

const schema = z
  .object({
    fullName: z.string().trim().min(3, 'Enter your full name as on your identity document').max(120),
    fatherOrSpouseName: z.string().trim().max(120).optional(),
    dateOfBirth: z.string().optional(),
    email: z.string().trim().email('Enter a valid email address'),
    phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
    password: z
      .string()
      .min(10, 'At least 10 characters')
      .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/, 'Use upper and lower case letters, a number and a symbol'),
    confirmPassword: z.string(),
    idProofType: z.enum(['AADHAAR', 'PAN', 'VOTER_ID', 'PASSPORT', 'DRIVING_LICENCE']),
    idProofNumber: z.string().trim().min(1, 'Enter the document number'),
    state: z.string().min(1, 'Select your State / Union Territory'),
    district: z.string().min(1, 'Select your district'),
    tehsil: z.string().trim().max(80).optional(),
    village: z.string().trim().max(80).optional(),
    addressLine: z.string().trim().min(5, 'Enter your address').max(250),
    pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code'),
    declaration: z.literal(true, { errorMap: () => ({ message: 'Please confirm the declaration' }) }),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' })
  .refine((d) => ID_RULES[d.idProofType]?.test(normaliseId(d.idProofNumber)), {
    path: ['idProofNumber'],
    message: 'This number does not match the selected document type',
  })
  .refine((d) => !d.state || !d.district || isValidDistrictForState(d.state, d.district), {
    path: ['district'],
    message: 'Select a district of the chosen State / UT',
  })
  .refine(
    (d) => {
      if (!d.dateOfBirth) return true;
      const age = (Date.now() - new Date(`${d.dateOfBirth}T00:00:00Z`).getTime()) / (365.25 * 86400000);
      return age >= 18 && age <= 120;
    },
    { path: ['dateOfBirth'], message: 'You must be 18 or older' },
  );

type FormValues = z.infer<typeof schema>;

export function CitizenRegisterPage() {
  const [file, setFile] = React.useState<File | null>(null);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<RegistrationResult | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { idProofType: 'AADHAAR', state: '', district: '' },
  });

  const idType = watch('idProofType');
  const idMeta = ID_PROOF_TYPES.find((t) => t.value === idType)!;

  const onFile = (f: File | null) => {
    setFileError(null);
    if (!f) return setFile(null);
    if (!ACCEPTED_TYPES.includes(f.type)) {
      setFile(null);
      return setFileError('Upload a PDF, JPEG or PNG file.');
    }
    if (f.size > MAX_FILE_BYTES) {
      setFile(null);
      return setFileError('The file is larger than 5 MB.');
    }
    setFile(f);
  };

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    if (!file) {
      setFileError('Upload a copy of your identity document.');
      return;
    }
    const form = new FormData();
    const fields: Record<string, string | undefined> = {
      fullName: values.fullName,
      fatherOrSpouseName: values.fatherOrSpouseName || undefined,
      dateOfBirth: values.dateOfBirth || undefined,
      email: values.email,
      phone: values.phone,
      password: values.password,
      idProofType: values.idProofType,
      idProofNumber: normaliseId(values.idProofNumber),
      state: values.state,
      district: values.district,
      tehsil: values.tehsil || undefined,
      village: values.village || undefined,
      addressLine: values.addressLine,
      pincode: values.pincode,
      declaration: 'true',
    };
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) form.append(k, v);
    form.append('idProof', file);
    try {
      setResult(await citizenService.register(form));
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Registration failed. Please try again.');
    }
  };

  return (
    <AuthShell portal="CITIZEN" bandContext="National Land Acquisition & Management System" bandAccess="Citizen Registration">
      <AuthCard className="justify-start">
        <div className="space-y-3">
          <AuthLogo className="from-amber-600 to-[#5a3510] shadow-amber-900/25">
            <Sprout className="h-7 w-7 text-amber-100" />
          </AuthLogo>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#0b3d2c]">Register as a Citizen / Landowner</h1>
            <p className="mt-1 text-xs text-ink-500">
              The revenue office of your district verifies your identity before you can sign in. Your land is linked to your
              account only from official land records, after an officer confirms it.
            </p>
          </div>
        </div>

        {result ? (
          <div role="status" className="tooltip-pop space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <p className="flex items-center gap-2 text-sm font-bold text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" /> Registration submitted
            </p>
            <p className="text-sm text-emerald-900/80">{result.message}</p>
            <Link
              to={ROUTES.loginCitizen}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:underline"
            >
              Go to citizen sign-in <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
            {serverError && (
              <div role="alert" className="tooltip-pop flex items-start gap-2.5 rounded-xl border border-rust-200 bg-rust-50 p-3 text-xs text-rust-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rust-600" />
                <span>{serverError}</span>
              </div>
            )}

            <Section title="Your details">
              <Field error={errors.fullName?.message}>
                <AuthField id="c-name" label="Full name (as on ID)" icon={User} autoComplete="name" {...register('fullName')} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field error={errors.fatherOrSpouseName?.message}>
                  <AuthField id="c-father" label="Father’s / spouse’s name" hint="Optional" icon={Users} {...register('fatherOrSpouseName')} />
                </Field>
                <Field error={errors.dateOfBirth?.message}>
                  <AuthField id="c-dob" label="Date of birth" hint="Optional" icon={Calendar} type="date" {...register('dateOfBirth')} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field error={errors.email?.message}>
                  <AuthField id="c-email" label="Email" icon={Mail} type="email" autoComplete="email" {...register('email')} />
                </Field>
                <Field error={errors.phone?.message}>
                  <AuthField id="c-phone" label="Mobile number" icon={Phone} inputMode="numeric" autoComplete="tel-national" placeholder="9876543210" {...register('phone')} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field error={errors.password?.message}>
                  <AuthField id="c-pass" label="Password" hint="10+ chars" icon={KeyRound} type="password" autoComplete="new-password" {...register('password')} />
                </Field>
                <Field error={errors.confirmPassword?.message}>
                  <AuthField id="c-pass2" label="Confirm password" icon={KeyRound} type="password" autoComplete="new-password" {...register('confirmPassword')} />
                </Field>
              </div>
            </Section>

            <Section title="Identity proof">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="c-idtype" className="text-xs font-semibold text-ink-700">Document type</label>
                  <div className="relative">
                    <IdCard className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-700/70" />
                    <select
                      id="c-idtype"
                      className="auth-input h-12 w-full appearance-none rounded-xl border border-ink-200 bg-[#f6fbf8] pl-10 pr-3 text-sm text-ink-900"
                      {...register('idProofType')}
                    >
                      {ID_PROOF_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <Field error={errors.idProofNumber?.message}>
                  <AuthField id="c-idnum" label="Document number" hint={idMeta.hint} icon={Hash} placeholder={idMeta.placeholder} autoComplete="off" {...register('idProofNumber')} />
                </Field>
              </div>
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-ink-700">Copy of the document</span>
                <label
                  htmlFor="c-idfile"
                  className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-emerald-700/30 bg-[#f6fbf8] p-4 transition hover:border-emerald-700/60"
                >
                  <FileUp className="h-5 w-5 shrink-0 text-emerald-700" />
                  <span className="min-w-0 text-xs text-ink-600">
                    {file ? (
                      <span className="font-semibold text-ink-900">{file.name} · {formatFileSize(file.size)}</span>
                    ) : (
                      <>Choose a PDF, JPEG or PNG (max 5 MB). It is stored privately and seen only by the verifying office.</>
                    )}
                  </span>
                </label>
                <input
                  id="c-idfile"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  className="sr-only"
                  onChange={(e) => onFile(e.target.files?.[0] ?? null)}
                />
                {fileError && <p role="alert" className="text-[11px] font-medium text-rust-700">{fileError}</p>}
              </div>
            </Section>

            <Section title="Residence (decides your verifying office)">
              <StateDistrictSelector
                stateValue={watch('state') || ''}
                onStateChange={(val) => {
                  setValue('state', val, { shouldValidate: true });
                  setValue('district', '', { shouldValidate: false });
                }}
                districtValue={watch('district') || ''}
                onDistrictChange={(val) => setValue('district', val, { shouldValidate: true })}
                stateError={errors.state?.message}
                districtError={errors.district?.message}
                stateId="c-state"
                districtId="c-district"
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field error={errors.tehsil?.message}>
                  <AuthField id="c-tehsil" label="Tehsil / Taluka" hint="Optional" icon={MapPin} list="c-place-tehsils" autoComplete="off" {...register('tehsil')} />
                </Field>
                <Field error={errors.village?.message}>
                  <AuthField id="c-village" label="Village / Town" hint="Optional" icon={MapPin} list="c-place-villages" autoComplete="off" {...register('village')} />
                </Field>
                <LgdPlaceDatalists idPrefix="c-place" state={watch('state') || ''} district={watch('district') || ''} tehsil={watch('tehsil') || ''} village={watch('village') || ''} />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Field error={errors.addressLine?.message}>
                    <AuthField id="c-address" label="Address" icon={Home} autoComplete="street-address" {...register('addressLine')} />
                  </Field>
                </div>
                <Field error={errors.pincode?.message}>
                  <AuthField id="c-pin" label="PIN code" icon={Hash} inputMode="numeric" autoComplete="postal-code" {...register('pincode')} />
                </Field>
              </div>
            </Section>

            <label className="flex items-start gap-2.5 text-xs text-ink-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-ink-300 accent-emerald-700" {...register('declaration')} />
              <span>
                I declare that these details and the uploaded document are my own and correct. I understand that registering
                does not by itself record me as the owner of any land.
              </span>
            </label>
            {errors.declaration && <p role="alert" className="-mt-4 text-[11px] font-medium text-rust-700">{errors.declaration.message}</p>}

            <button
              type="submit"
              disabled={isSubmitting}
              className="group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1f8a5b] to-[#0b3d2c] text-sm font-semibold text-white shadow-lg shadow-emerald-900/25 transition hover:-translate-y-0.5 hover:shadow-xl disabled:translate-y-0 disabled:opacity-70"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Submitting registration...
                </>
              ) : (
                <>
                  Submit for verification <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </>
              )}
            </button>
          </form>
        )}

        <div className="space-y-1 rounded-2xl border border-emerald-900/10 bg-[#f2faf5] p-4 text-center">
          <p className="text-xs text-ink-600">Already registered?</p>
          <Link to={ROUTES.loginCitizen} className="text-xs font-semibold text-emerald-800 hover:text-[#0b3d2c] hover:underline">
            Sign in to the citizen portal
          </Link>
        </div>
        <p className="flex items-center justify-center gap-1.5 text-[10px] text-ink-400">
          <Lock className="h-3 w-3" /> Only the last 4 digits of your ID number are kept · access is logged in the national audit trail
        </p>
      </AuthCard>
    </AuthShell>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-3 text-[11px] font-bold uppercase tracking-wider text-emerald-800">{title}</legend>
      {children}
    </fieldset>
  );
}

function Field({ error, children }: { error?: string; children: React.ReactNode }) {
  return (
    <div>
      {children}
      {error && <p role="alert" className="mt-1 text-[11px] font-medium text-rust-700">{error}</p>}
    </div>
  );
}

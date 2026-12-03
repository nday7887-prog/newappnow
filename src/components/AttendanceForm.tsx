import React, { useRef, useState } from 'react';
import { Briefcase, CheckCircle2, Phone, User, UserPlus } from 'lucide-react';
import type { Gender } from '../types/attendance';
import { BLUEPRINT_LIMITS, validateAttendanceInput } from '../utils/attendanceLogic';
import { SignaturePad, type SignaturePadHandle } from './SignaturePad';

interface AttendanceFormProps {
  isParticipantMode: boolean;
  isCloudConnected: boolean;
  onSubmitEntry: (data: {
    fullName: string;
    gender: Gender;
    role: string;
    phone: string;
    signature: string;
  }) => Promise<boolean>;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export function AttendanceForm({
  isParticipantMode,
  isCloudConnected,
  onSubmitEntry,
  onNotify,
}: AttendanceFormProps) {
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<Gender>('ប្រុស');
  const [role, setRole] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedSummary, setSubmittedSummary] = useState<string | null>(null);
  const sigPadRef = useRef<SignaturePadHandle>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const signature = sigPadRef.current?.getDataUrl() || '';

    const check = validateAttendanceInput({
      fullName,
      gender,
      role,
      phone,
      signature,
    });

    if (!check.valid) {
      onNotify(check.error || 'សូមពិនិត្យទិន្នន័យឡើងវិញ!', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await onSubmitEntry({
        fullName: fullName.trim(),
        gender,
        role: role.trim(),
        phone: phone.trim(),
        signature,
      });

      if (ok) {
        const summary = `ឈ្មោះ៖ ${fullName.trim()} (${gender}) — ${role.trim()}`;
        setFullName('');
        setGender('ប្រុស');
        setRole('');
        setPhone('');
        sigPadRef.current?.clear();
        onNotify('បានរក្សាទុកវត្តមានដោយជោគជ័យ!', 'success');

        if (isParticipantMode) {
          setSubmittedSummary(summary);
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (isParticipantMode && submittedSummary) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-lg font-semibold text-slate-900">ចុះវត្តមានបានជោគជ័យ!</h3>
          <p className="text-sm font-medium text-indigo-700">{submittedSummary}</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            ចម្លើយ និងហត្ថលេខារបស់អ្នកត្រូវបានកត់ត្រាចូលក្នុងតារាងវត្តមានរួមរួចរាល់ហើយ។
          </p>
        </div>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setSubmittedSummary(null)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>ផ្ញើចម្លើយថ្មីសម្រាប់អ្នកផ្សេងទៀត</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <UserPlus className="w-5 h-5 text-indigo-600 shrink-0" />
          <h2 className="text-base font-semibold text-slate-900">ទម្រង់ចុះឈ្មោះវត្តមាន</h2>
        </div>
        <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
          {isParticipantMode
            ? isCloudConnected
              ? 'ភ្ជាប់ Cloud · មិនបាច់ចូលគណនី'
              : 'រក្សាទុកក្នុងឧបករណ៍ · មិនបាច់ចូលគណនី'
            : isCloudConnected
              ? 'សមកាលកម្ម Cloud'
              : 'រក្សាទុកក្នុងឧបករណ៍'}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-3" noValidate>
        <div>
          <label htmlFor="fullName" className="block text-sm font-medium text-slate-700 mb-1">
            ឈ្មោះពេញ <span className="text-rose-600">*</span>
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
              <User className="w-4 h-4" />
            </span>
            <input
              id="fullName"
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.NAME_MAX}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="ឧទាហរណ៍៖ សុខ សំណាង"
              className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
            />
          </div>
        </div>

        <div>
          <span className="block text-sm font-medium text-slate-700 mb-1">
            ភេទ <span className="text-rose-600">*</span>
          </span>
          <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="ភេទ">
            <button
              type="button"
              role="radio"
              aria-checked={gender === 'ប្រុស'}
              onClick={() => setGender('ប្រុស')}
              className={`py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                gender === 'ប្រុស'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              ប្រុស
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={gender === 'ស្រី'}
              onClick={() => setGender('ស្រី')}
              className={`py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                gender === 'ស្រី'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              ស្រី
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="participantRole" className="block text-sm font-medium text-slate-700 mb-1">
            តួនាទី ឬមុខរបរ <span className="text-rose-600">*</span>
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
              <Briefcase className="w-4 h-4" />
            </span>
            <input
              id="participantRole"
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.ROLE_MAX}
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="ឧទាហរណ៍៖ ប្រធានផ្នែក / គ្រូបង្រៀន"
              className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
            />
          </div>
        </div>

        <div>
          <label htmlFor="participantPhone" className="block text-sm font-medium text-slate-700 mb-1">
            លេខទូរស័ព្ទ <span className="text-rose-600">*</span>
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
              <Phone className="w-4 h-4" />
            </span>
            <input
              id="participantPhone"
              type="tel"
              required
              maxLength={BLUEPRINT_LIMITS.PHONE_MAX}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="ឧទាហរណ៍៖ 012 345 678"
              className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
            />
          </div>
        </div>

        <SignaturePad
          ref={sigPadRef}
          label="ហត្ថលេខាឌីជីថល"
          required
          heightClass="h-32"
          testId="participant-signature-canvas"
        />

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-medium text-sm rounded-lg flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{submitting ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកវត្តមាន'}</span>
        </button>
      </form>
    </section>
  );
}

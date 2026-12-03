import React, { useRef } from 'react';
import { Camera, FileImage, ImagePlus, Stamp, Trash2 } from 'lucide-react';
import type { AppendixPhoto, SessionMeta } from '../types/attendance';
import { BLUEPRINT_LIMITS, generateRecordId } from '../utils/attendanceLogic';
import { SignaturePad, type SignaturePadHandle } from './SignaturePad';

interface OrganizerAndReportSectionProps {
  meta: SessionMeta;
  photos: readonly AppendixPhoto[];
  onMetaChange: (patch: Partial<SessionMeta>, commitCloud?: boolean) => void;
  onAddPhoto: (photo: AppendixPhoto) => Promise<void>;
  onUpdatePhotoCaption: (photoId: string, caption: string) => void;
  onRemovePhoto: (photoId: string) => Promise<void>;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export function OrganizerAndReportSection({
  meta,
  photos,
  onMetaChange,
  onAddPhoto,
  onUpdatePhotoCaption,
  onRemovePhoto,
  onNotify,
}: OrganizerAndReportSectionProps) {
  const orgSigRef = useRef<SignaturePadHandle>(null);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    files.forEach((file, fileIdx) => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const result = ev.target?.result;
        if (typeof result !== 'string') return;
        const img = new Image();
        img.onload = () => {
          const maxWidth = 760;
          let width = img.width;
          let height = img.height;
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
          const tempCanvas = document.createElement('canvas');
          tempCanvas.width = width;
          tempCanvas.height = height;
          const tCtx = tempCanvas.getContext('2d');
          if (!tCtx) return;
          tCtx.drawImage(img, 0, 0, width, height);
          const compressed = tempCanvas.toDataURL('image/jpeg', 0.82);

          if (compressed.length > BLUEPRINT_LIMITS.PHOTO_DATA_MAX) {
            onNotify('រូបភាពមានទំហំធំពេក សូមជ្រើសរើសរូបភាពតូចជាងនេះ!', 'error');
            return;
          }

          void onAddPhoto({
            id: generateRecordId('photo'),
            sessionId: meta.id,
            ownerId: meta.ownerId,
            dataUrl: compressed,
            caption: `រូបភាពសកម្មភាពទី ${photos.length + fileIdx + 1}`,
            createdAtMs: Date.now(),
          });
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    });

    e.target.value = '';
    onNotify('បានបញ្ចូលរូបភាពឧបសម្ព័ន្ធរួចរាល់!', 'success');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-start">
      {/* Organizer Signature Card */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Stamp className="w-5 h-5 text-indigo-600 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900">អ្នករៀបចំបញ្ជីវត្តមាន</h2>
          </div>
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap">ហត្ថលេខាផ្លូវការ</span>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label htmlFor="organizerName" className="block text-sm font-medium text-slate-700 mb-1.5">
              ឈ្មោះអ្នករៀបចំបញ្ជី
            </label>
            <input
              id="organizerName"
              type="text"
              maxLength={BLUEPRINT_LIMITS.NAME_MAX}
              value={meta.organizerName}
              onChange={(e) => onMetaChange({ organizerName: e.target.value }, false)}
              onBlur={() => onMetaChange({}, true)}
              placeholder="បញ្ចូលឈ្មោះអ្នករៀបចំបញ្ជី..."
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <label htmlFor="organizerRole" className="block text-sm font-medium text-slate-700 mb-1.5">
              តួនាទីអ្នករៀបចំ (ស្រេចចិត្ត)
            </label>
            <input
              id="organizerRole"
              type="text"
              maxLength={BLUEPRINT_LIMITS.ROLE_MAX}
              value={meta.organizerRole}
              onChange={(e) => onMetaChange({ organizerRole: e.target.value }, false)}
              onBlur={() => onMetaChange({}, true)}
              placeholder="ឧទាហរណ៍៖ លេខាធិការ / មន្ត្រីរដ្ឋបាល"
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <SignaturePad
            ref={orgSigRef}
            label="ហត្ថលេខាអ្នករៀបចំបញ្ជី"
            placeholder="គូសហត្ថលេខាអ្នករៀបចំបញ្ជីនៅទីនេះ"
            heightClass="h-36"
            initialValue={meta.organizerSignature}
            testId="organizer-signature-canvas"
            onCommit={(dataUrl) => onMetaChange({ organizerSignature: dataUrl }, true)}
          />
        </div>
      </section>

      {/* Meeting Report & Photo Appendix */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FileImage className="w-5 h-5 text-indigo-600 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900">
              របាយការណ៍សង្ខេប និងរូបភាពឧបសម្ព័ន្ធដំណើរប្រជុំ
            </h2>
          </div>
          <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
            {photos.length} រូបភាព
          </span>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label htmlFor="meetingReport" className="block text-sm font-medium text-slate-700 mb-1.5">
              ខ្លឹមសាររបាយការណ៍សង្ខេបនៃដំណើរការប្រជុំ
            </label>
            <textarea
              id="meetingReport"
              rows={4}
              maxLength={BLUEPRINT_LIMITS.REPORT_MAX}
              value={meta.meetingReport}
              onChange={(e) => onMetaChange({ meetingReport: e.target.value }, false)}
              onBlur={() => onMetaChange({}, true)}
              placeholder="សរសេរខ្លឹមសារសង្ខេប របៀបវារៈ លទ្ធផលនៃកិច្ចប្រជុំ ឬកំណត់សម្គាល់ផ្សេងៗ..."
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-sm font-medium text-slate-700">
                រូបភាពឧបសម្ព័ន្ធ (សកម្មភាពកិច្ចប្រជុំ)
              </span>
              <label
                htmlFor="appendixPhotoInput"
                className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <ImagePlus className="w-4 h-4" />
                <span>បញ្ចូលរូបភាព</span>
              </label>
              <input
                id="appendixPhotoInput"
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handlePhotoUpload}
              />
            </div>

            {photos.length === 0 ? (
              <label
                htmlFor="appendixPhotoInput"
                className="cursor-pointer flex flex-col items-center justify-center py-6 px-4 border border-dashed border-slate-300 hover:border-indigo-500 rounded-lg bg-slate-50/60 hover:bg-indigo-50/30 transition-colors text-center"
              >
                <Camera className="w-7 h-7 text-slate-400 mb-1.5" />
                <span className="text-xs font-medium text-slate-700">
                  ចុចទីនេះដើម្បីជ្រើសរើសរូបភាពសកម្មភាពប្រជុំ
                </span>
                <span className="text-xs text-slate-400 mt-0.5">
                  អាចជ្រើសរើសបានច្រើនសន្លឹក (JPG, PNG)
                </span>
              </label>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {photos.map((photo, idx) => (
                  <div
                    key={photo.id}
                    className="bg-slate-50 border border-slate-200 rounded-lg overflow-hidden flex flex-col"
                  >
                    <div className="relative h-36 bg-slate-200 overflow-hidden">
                      <img
                        src={photo.dataUrl}
                        alt={photo.caption || `រូបភាពទី ${idx + 1}`}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <button
                        type="button"
                        onClick={() => void onRemovePhoto(photo.id)}
                        aria-label={`លុបរូបភាពទី ${idx + 1}`}
                        className="absolute top-2 right-2 p-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="p-2.5">
                      <label htmlFor={`caption_${photo.id}`} className="sr-only">
                        ចំណងជើងរូបភាពទី {idx + 1}
                      </label>
                      <input
                        id={`caption_${photo.id}`}
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.CAPTION_MAX}
                        value={photo.caption}
                        onChange={(e) => onUpdatePhotoCaption(photo.id, e.target.value)}
                        placeholder={`រូបភាពទី ${idx + 1}`}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
